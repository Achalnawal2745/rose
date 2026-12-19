//! Native Windows speech & wake listening for `rose-win`.
//!
//! Provides two fast backends without spawning PowerShell:
//! 1. Offline 19 MB Whistle (`whistle.cact` + `needle.exe`) fed by shared-mode
//!    16 kHz WASAPI microphone capture and an adaptive Energy VAD.
//! 2. Native WinRT `Windows.Media.SpeechRecognition.SpeechRecognizer` with
//!    upfront `0x80045509` privacy-policy detection.
//!
//! Both backends honor Windows mute, lock-screen, and fullscreen guards.

use std::collections::VecDeque;
use std::io::{self, Read, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use serde::Serialize;
use windows::core::HSTRING;
use windows::Globalization::Language;
use windows::Media::SpeechRecognition::{
    SpeechRecognitionConfidence, SpeechRecognitionResultStatus, SpeechRecognizer,
};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONULL};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{
    eCapture, eConsole, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator, MMDeviceEnumerator,
    AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM,
    AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, WAVEFORMATEX,
};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
use windows::Win32::UI::Shell::{
    SHQueryUserNotificationState, QUNS_BUSY, QUNS_NOT_PRESENT, QUNS_PRESENTATION_MODE,
    QUNS_RUNNING_D3D_FULL_SCREEN,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetClassNameW, GetForegroundWindow, GetWindowRect, IsIconic, IsWindowVisible,
};

const SAMPLE_RATE: usize = 16_000;
const CHUNK_MS: u64 = 30;
const CALIBRATION_SECS: f32 = 0.65;
const NOISE_FLOOR_MIN: f32 = 1e-5;
const VOICED_MULT: f32 = 3.5;
const START_MULT: f32 = 4.2;
const QUIET_MULT: f32 = 2.0;
const LEVEL_SMOOTH_TAU: f32 = 0.045;
const MIN_VOICED_SECS: f32 = 0.16;
const WAKE_END_SECS: f32 = 0.55;
const DICTATE_END_SECS: f32 = 0.95;
const MAX_CLIP_SECS: f32 = 15.0;
const PRE_ROLL_SAMPLES: usize = SAMPLE_RATE / 4;
const ENGINE_TIMEOUT: Duration = Duration::from_secs(20);
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VadEvent {
    Idle,
    Start,
    End { forced: bool },
}

/// Adaptive RMS-power voice activity detector with ambient floor calibration.
pub struct Vad {
    rate: f32,
    end_secs: f32,
    noise: f32,
    power: f32,
    smooth: f32,
    calibrated: f32,
    quiet: f32,
    age: f32,
    voiced_secs: f32,
    active: bool,
    sum: f64,
    frames: u32,
    recent: VecDeque<(u64, f32)>,
    clock: u64,
}

impl Vad {
    pub fn new(rate: u32, waiting: bool) -> Self {
        Self {
            rate: rate.max(1) as f32,
            end_secs: if waiting { WAKE_END_SECS } else { DICTATE_END_SECS },
            noise: NOISE_FLOOR_MIN,
            power: 0.0,
            smooth: 0.0,
            calibrated: 0.0,
            quiet: 0.0,
            age: 0.0,
            voiced_secs: 0.0,
            active: false,
            sum: 0.0,
            frames: 0,
            recent: VecDeque::new(),
            clock: 0,
        }
    }

    pub fn feed(&mut self, samples: &[f32]) -> VadEvent {
        if samples.is_empty() {
            return VadEvent::Idle;
        }
        let dt = samples.len() as f32 / self.rate;
        self.power = samples.iter().map(|s| s * s).sum::<f32>() / samples.len() as f32;
        let alpha = 1.0 - (-dt / LEVEL_SMOOTH_TAU).exp();
        self.smooth += (self.power - self.smooth) * alpha;
        self.clock += samples.len() as u64;
        // Ignore exact digital silence (muted device / silent flag) when adapting floor.
        if self.power > 0.0 {
            self.recent.push_back((self.clock, self.power));
        }
        let max_hist = (1.5 * self.rate) as u64;
        while self.recent.front().is_some_and(|(at, _)| at + max_hist <= self.clock) {
            self.recent.pop_front();
        }
        if self.calibrated < CALIBRATION_SECS {
            self.calibrated += dt;
            self.adapt(0.85, dt);
            return VadEvent::Idle;
        }
        if !self.active {
            self.adapt(0.35, dt);
            if self.power > self.noise * START_MULT {
                self.active = true;
                self.quiet = 0.0;
                self.age = dt;
                self.voiced_secs = dt;
                self.sum = self.power as f64;
                self.frames = 1;
                return VadEvent::Start;
            }
            return VadEvent::Idle;
        }
        self.age += dt;
        if self.power > self.noise * VOICED_MULT {
            self.voiced_secs += dt;
        }
        self.sum += self.power as f64;
        self.frames += 1;
        if self.age >= MAX_CLIP_SECS {
            self.noise = ((self.sum / self.frames as f64) as f32).max(NOISE_FLOOR_MIN);
            self.active = false;
            return VadEvent::End { forced: true };
        }
        if self.power < self.noise * QUIET_MULT {
            self.quiet += dt;
            self.adapt(0.20, dt);
            if self.quiet >= self.end_secs {
                self.active = false;
                return VadEvent::End { forced: false };
            }
        } else {
            self.quiet = 0.0;
        }
        VadEvent::Idle
    }

    pub fn is_meaningful_clip(&self) -> bool {
        self.voiced_secs >= MIN_VOICED_SECS
    }

    fn adapt(&mut self, rate: f32, dt: f32) {
        if self.power > 0.0 {
            let k = 1.0 - (1.0 - rate).powf(dt);
            self.noise = (self.noise + (self.power - self.noise) * k).max(NOISE_FLOOR_MIN);
        }
    }
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum WakeEvent<'a> {
    Ready { engine: &'a str },
    Pause { reason: &'a str },
    Resume,
    Heard { text: &'a str, confidence: &'a str },
    Unsure { text: &'a str },
    Error { code: &'a str, message: &'a str },
}

fn emit(ev: WakeEvent<'_>) {
    if let Ok(line) = serde_json::to_string(&ev) {
        let mut out = io::stdout().lock();
        let _ = writeln!(out, "{line}");
        let _ = out.flush();
    }
}

fn is_mic_muted() -> bool {
    unsafe {
        let Ok(enumerator): Result<IMMDeviceEnumerator, _> =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
        else {
            return false;
        };
        let Ok(dev) = enumerator.GetDefaultAudioEndpoint(eCapture, eConsole) else {
            return false;
        };
        let Ok(vol): Result<IAudioEndpointVolume, _> = dev.Activate(CLSCTX_ALL, None) else {
            return false;
        };
        vol.GetMute().map(|b| b.as_bool()).unwrap_or(false)
    }
}

fn is_fullscreen_foreground() -> bool {
    unsafe {
        let fg = GetForegroundWindow();
        if fg.0.is_null() || !IsWindowVisible(fg).as_bool() || IsIconic(fg).as_bool() {
            return false;
        }
        let mut cls = [0u16; 64];
        let n = GetClassNameW(fg, &mut cls);
        if n > 0 {
            let name = String::from_utf16_lossy(&cls[..n as usize]);
            if matches!(
                name.as_str(),
                "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
            ) {
                return false;
            }
        }
        let mut wr = Default::default();
        if GetWindowRect(fg, &mut wr).is_err() {
            return false;
        }
        let mon = MonitorFromWindow(fg, MONITOR_DEFAULTTONULL);
        if mon.0.is_null() {
            return false;
        }
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !GetMonitorInfoW(mon, &mut mi).as_bool() {
            return false;
        }
        let mr = mi.rcMonitor;
        wr.left <= mr.left && wr.top <= mr.top && wr.right >= mr.right && wr.bottom >= mr.bottom
    }
}

/// Returns a pause reason when wake listening should step back automatically.
pub fn guard_reason() -> Option<&'static str> {
    unsafe {
        if let Ok(state) = SHQueryUserNotificationState() {
            if state == QUNS_NOT_PRESENT {
                return Some("locked");
            }
            if state == QUNS_BUSY
                || state == QUNS_RUNNING_D3D_FULL_SCREEN
                || state == QUNS_PRESENTATION_MODE
            {
                return Some("fullscreen");
            }
        }
    }
    if is_fullscreen_foreground() {
        return Some("fullscreen");
    }
    if is_mic_muted() {
        return Some("muted");
    }
    None
}

pub fn encode_wav_16k_mono(pcm: &[f32]) -> Vec<u8> {
    let data_bytes = (pcm.len() * 2) as u32;
    let mut out = Vec::with_capacity(44 + data_bytes as usize);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data_bytes).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&(SAMPLE_RATE as u32).to_le_bytes());
    out.extend_from_slice(&((SAMPLE_RATE * 2) as u32).to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_bytes.to_le_bytes());
    for &s in pcm {
        let sample = (s.clamp(-1.0, 1.0) * 32767.0) as i16;
        out.extend_from_slice(&sample.to_le_bytes());
    }
    out
}

struct TempPath(PathBuf);
impl Drop for TempPath {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn transcribe_whistle(dir: &Path, pcm: &[f32], keywords: &[String]) -> Result<String, String> {
    static SEQ: AtomicU32 = AtomicU32::new(0);
    let n = SEQ.fetch_add(1, Ordering::Relaxed);
    let stem = format!("rose-wake-{}-{n}", std::process::id());
    let wav_path = TempPath(std::env::temp_dir().join(format!("{stem}.wav")));
    std::fs::write(&wav_path.0, encode_wav_16k_mono(pcm)).map_err(|e| e.to_string())?;

    let mut cmd = Command::new(dir.join("needle.exe"));
    cmd.arg("--model")
        .arg(dir.join("whistle.cact"))
        .arg("--audio")
        .arg(&wav_path.0)
        .arg("--audio-language")
        .arg("en");

    let kw_path = TempPath(std::env::temp_dir().join(format!("{stem}.txt")));
    if !keywords.is_empty() {
        std::fs::write(&kw_path.0, keywords.join("\n") + "\n").map_err(|e| e.to_string())?;
        cmd.arg("--audio-keywords").arg(&kw_path.0);
    }

    let mut child = cmd
        .env("NEEDLE_TELEMETRY", "0")
        .env("DO_NOT_TRACK", "1")
        .current_dir(dir)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("failed to launch needle.exe: {e}"))?;

    let mut stdout_pipe = child.stdout.take();
    let reader = std::thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(p) = stdout_pipe.as_mut() {
            let _ = p.read_to_end(&mut buf);
        }
        buf
    });

    let deadline = Instant::now() + ENGINE_TIMEOUT;
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(20));
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                let _ = reader.join();
                return Err("whistle timed out".to_string());
            }
        }
    }

    let bytes = reader.join().unwrap_or_default();
    let text = String::from_utf8_lossy(&bytes);
    let parsed = text
        .lines()
        .rev()
        .find_map(|line| {
            serde_json::from_str::<serde_json::Value>(line.trim())
                .ok()
                .and_then(|v| v.get("text").and_then(|t| t.as_str()).map(str::to_owned))
        })
        .unwrap_or_default();
    Ok(parsed.trim().to_string())
}

fn spawn_stdin_watch(stop: &std::sync::Arc<AtomicBool>) {
    let flag = stop.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 64];
        let mut stdin = io::stdin();
        loop {
            match stdin.read(&mut buf) {
                Ok(0) | Err(_) => {
                    flag.store(true, Ordering::SeqCst);
                    break;
                }
                Ok(_) => {}
            }
        }
    });
}

fn open_wasapi_capture() -> windows::core::Result<(IAudioClient, IAudioCaptureClient)> {
    unsafe {
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device = enumerator.GetDefaultAudioEndpoint(eCapture, eConsole)?;
        let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
        let fmt = WAVEFORMATEX {
            wFormatTag: 3, // WAVE_FORMAT_IEEE_FLOAT
            nChannels: 1,
            nSamplesPerSec: SAMPLE_RATE as u32,
            nAvgBytesPerSec: (SAMPLE_RATE * 4) as u32,
            nBlockAlign: 4,
            wBitsPerSample: 32,
            cbSize: 0,
        };
        client.Initialize(
            AUDCLNT_SHAREMODE_SHARED,
            AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY,
            50_000_000,
            0,
            &fmt,
            None,
        )?;
        let capture: IAudioCaptureClient = client.GetService()?;
        client.Start()?;
        Ok((client, capture))
    }
}

/// Runs persistent WASAPI + Energy VAD + Whistle offline speech listener.
pub fn run_whistle(dir: &Path, keywords: &[String], dictate_once: bool) {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    if !dir.join("needle.exe").is_file() || !dir.join("whistle.cact").is_file() {
        emit(WakeEvent::Error {
            code: "MISSING_WHISTLE",
            message: "Offline speech files are missing.",
        });
        return;
    }

    let stop = std::sync::Arc::new(AtomicBool::new(false));
    spawn_stdin_watch(&stop);

    let (tx, rx) = mpsc::sync_channel::<Vec<f32>>(4);
    let dir_owned = dir.to_path_buf();
    let kw_owned = keywords.to_vec();
    let stop_worker = stop.clone();
    let worker = std::thread::spawn(move || {
        for clip in rx {
            if stop_worker.load(Ordering::SeqCst) {
                break;
            }
            match transcribe_whistle(&dir_owned, &clip, &kw_owned) {
                Ok(text) if !text.is_empty() => {
                    emit(WakeEvent::Heard {
                        text: &text,
                        confidence: "High",
                    });
                    if dictate_once {
                        stop_worker.store(true, Ordering::SeqCst);
                        break;
                    }
                }
                Ok(_) => {}
                Err(msg) => {
                    emit(WakeEvent::Error {
                        code: "ENGINE",
                        message: &msg,
                    });
                }
            }
        }
    });

    let mut ready_sent = false;
    let mut paused_reason: Option<&'static str> = None;

    while !stop.load(Ordering::SeqCst) {
        if let Some(reason) = guard_reason() {
            if paused_reason != Some(reason) {
                paused_reason = Some(reason);
                emit(WakeEvent::Pause { reason });
            }
            std::thread::sleep(Duration::from_millis(250));
            continue;
        }
        if paused_reason.take().is_some() {
            emit(WakeEvent::Resume);
        }

        let (client, capture) = match open_wasapi_capture() {
            Ok(pair) => pair,
            Err(e) => {
                emit(WakeEvent::Error {
                    code: "MIC",
                    message: &e.to_string(),
                });
                break;
            }
        };

        if !ready_sent {
            ready_sent = true;
            emit(WakeEvent::Ready { engine: "whistle" });
        }

        let mut vad = Vad::new(SAMPLE_RATE as u32, !dictate_once);
        let mut preroll: VecDeque<f32> = VecDeque::with_capacity(PRE_ROLL_SAMPLES);
        let mut clip: Vec<f32> = Vec::new();
        let mut recording = false;
        let mut last_guard_check = Instant::now();

        while !stop.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(CHUNK_MS));
            if last_guard_check.elapsed() >= Duration::from_millis(200) {
                last_guard_check = Instant::now();
                if let Some(reason) = guard_reason() {
                    paused_reason = Some(reason);
                    emit(WakeEvent::Pause { reason });
                    break;
                }
            }

            unsafe {
                loop {
                    let Ok(packet_len) = capture.GetNextPacketSize() else {
                        break;
                    };
                    if packet_len == 0 {
                        break;
                    }
                    let (mut ptr, mut frames, mut flags) = (std::ptr::null_mut(), 0u32, 0u32);
                    if capture
                        .GetBuffer(&mut ptr, &mut frames, &mut flags, None, None)
                        .is_err()
                    {
                        break;
                    }
                    let samples = if (flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32) != 0
                        || ptr.is_null()
                    {
                        vec![0.0f32; frames as usize]
                    } else {
                        std::slice::from_raw_parts(ptr as *const f32, frames as usize).to_vec()
                    };
                    let _ = capture.ReleaseBuffer(frames);

                    match vad.feed(&samples) {
                        VadEvent::Start => {
                            recording = true;
                            clip.clear();
                            clip.extend(preroll.iter().copied());
                            clip.extend_from_slice(&samples);
                        }
                        VadEvent::End { .. } => {
                            if recording {
                                clip.extend_from_slice(&samples);
                                recording = false;
                                if vad.is_meaningful_clip() {
                                    let _ = tx.try_send(std::mem::take(&mut clip));
                                } else {
                                    clip.clear();
                                }
                            }
                        }
                        VadEvent::Idle => {
                            if recording {
                                clip.extend_from_slice(&samples);
                            } else {
                                for &s in &samples {
                                    if preroll.len() >= PRE_ROLL_SAMPLES {
                                        preroll.pop_front();
                                    }
                                    preroll.push_back(s);
                                }
                            }
                        }
                    }
                }
            }
        }
        unsafe {
            let _ = client.Stop();
        }
    }

    drop(tx);
    let _ = worker.join();
}

/// Runs native WinRT `SpeechRecognizer` in Rust without spawning PowerShell.
pub fn run_winrt(dictate_once: bool) {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let recognizer = (|| -> windows::core::Result<SpeechRecognizer> {
        if let Ok(langs) = SpeechRecognizer::SupportedTopicLanguages() {
            let count = langs.Size().unwrap_or(0);
            for want in ["en-US", "en-IN", "en-GB"] {
                for i in 0..count {
                    if let Ok(lang) = langs.GetAt(i) {
                        if lang.LanguageTag().ok().is_some_and(|t| t == want) {
                            if let Ok(r) = SpeechRecognizer::Create(&lang) {
                                return Ok(r);
                            }
                        }
                    }
                }
            }
        }
        SpeechRecognizer::new()
    })();

    let recognizer = match recognizer {
        Ok(r) => r,
        Err(e) => {
            emit(WakeEvent::Error {
                code: "NO_RECOGNIZER",
                message: &e.to_string(),
            });
            return;
        }
    };

    if let Err(e) = recognizer.CompileConstraintsAsync().and_then(|op| op.join()) {
        emit(WakeEvent::Error {
            code: "NO_RECOGNIZER",
            message: &e.to_string(),
        });
        return;
    }

    // Trigger Windows privacy policy check upfront (`0x80045509`) before reporting ready.
    if let Ok(session) = recognizer.ContinuousRecognitionSession() {
        if let Err(e) = session.StartAsync().and_then(|op| op.join()) {
            let code_u32 = e.code().0 as u32;
            let code = if code_u32 == 0x8004_5509 {
                "PRIVACY_POLICY"
            } else {
                "MIC"
            };
            emit(WakeEvent::Error {
                code,
                message: &e.to_string(),
            });
            return;
        }
        let _ = session.StopAsync().and_then(|op| op.join());
    }

    let stop = std::sync::Arc::new(AtomicBool::new(false));
    spawn_stdin_watch(&stop);
    emit(WakeEvent::Ready { engine: "winrt" });

    let mut paused_reason: Option<&'static str> = None;
    while !stop.load(Ordering::SeqCst) {
        if let Some(reason) = guard_reason() {
            if paused_reason != Some(reason) {
                paused_reason = Some(reason);
                emit(WakeEvent::Pause { reason });
            }
            std::thread::sleep(Duration::from_millis(250));
            continue;
        }
        if paused_reason.take().is_some() {
            emit(WakeEvent::Resume);
        }

        let res = match recognizer.RecognizeAsync().and_then(|op| op.join()) {
            Ok(r) => r,
            Err(e) => {
                let code_u32 = e.code().0 as u32;
                let code = if code_u32 == 0x8004_5509 {
                    "PRIVACY_POLICY"
                } else {
                    "MIC"
                };
                emit(WakeEvent::Error {
                    code,
                    message: &e.to_string(),
                });
                break;
            }
        };

        let Ok(status) = res.Status() else {
            continue;
        };
        if status == SpeechRecognitionResultStatus::MicrophoneUnavailable {
            emit(WakeEvent::Error {
                code: "MIC",
                message: "Microphone unavailable.",
            });
            break;
        }
        if status == SpeechRecognitionResultStatus::TopicLanguageNotSupported {
            emit(WakeEvent::Error {
                code: "NO_RECOGNIZER",
                message: "Windows Speech topic language not installed.",
            });
            break;
        }
        if status != SpeechRecognitionResultStatus::Success {
            continue;
        }
        let text = res.Text().map(|s| s.to_string()).unwrap_or_default();
        let trimmed = text.trim();
        if trimmed.is_empty() {
            continue;
        }
        let conf = res.Confidence().unwrap_or(SpeechRecognitionConfidence::Low);
        if conf == SpeechRecognitionConfidence::High || dictate_once {
            emit(WakeEvent::Heard {
                text: trimmed,
                confidence: "High",
            });
            if dictate_once {
                break;
            }
        } else if conf == SpeechRecognitionConfidence::Medium {
            emit(WakeEvent::Unsure { text: trimmed });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vad_calibrates_ignores_silence_and_detects_speech_segment() {
        let mut vad = Vad::new(SAMPLE_RATE as u32, true);
        let chunk = SAMPLE_RATE * 30 / 1000; // 30ms = 480 samples
        let quiet = vec![0.005f32; chunk];
        let zero = vec![0.0f32; chunk];
        let loud = vec![0.12f32; chunk];

        // Calibration (~750ms) + digital silence packets must not drop floor or trigger.
        for _ in 0..25 {
            assert_eq!(vad.feed(&quiet), VadEvent::Idle);
        }
        for _ in 0..10 {
            assert_eq!(vad.feed(&zero), VadEvent::Idle);
        }
        assert!(vad.noise >= NOISE_FLOOR_MIN);

        // Speech (~300ms) starts a segment and counts as meaningful.
        assert_eq!(vad.feed(&loud), VadEvent::Start);
        for _ in 0..9 {
            assert_eq!(vad.feed(&loud), VadEvent::Idle);
        }
        assert!(vad.is_meaningful_clip());

        // ~600ms of quiet ends the wake segment cleanly.
        let mut ended = false;
        for _ in 0..25 {
            if matches!(vad.feed(&quiet), VadEvent::End { forced: false }) {
                ended = true;
                break;
            }
        }
        assert!(ended);
    }

    #[test]
    fn wav_header_writes_valid_16khz_mono_pcm() {
        let wav = encode_wav_16k_mono(&[0.0, 0.5, -0.5]);
        assert_eq!(&wav[0..4], b"RIFF");
        assert_eq!(&wav[8..12], b"WAVE");
        assert_eq!(wav.len(), 44 + 6);
    }
}
