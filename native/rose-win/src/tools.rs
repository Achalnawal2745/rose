//! Native Windows utilities for Rose:
//! - Per-app audio mixer (`--audio list|mute|unmute|volume [app] [percent]`)
//! - Native Win32 PowerCreateRequest keep-awake (`--keep-awake [display_sleep]`)
//! - Zero-polling crash-only process watchdog (`--watch <pid> <exe>`)

use std::collections::{HashMap, HashSet};
use std::io::{self, BufRead};
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::time::{Duration, Instant};

use serde::Serialize;
use windows::core::{w, Interface, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HANDLE};
use windows::Win32::Media::Audio::{
    eConsole, eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
    ISimpleAudioVolume, MMDeviceEnumerator,
};
use windows::Win32::System::Com::{CLSCTX_ALL, CoCreateInstance};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Power::{
    PowerClearRequest, PowerCreateRequest, PowerRequestDisplayRequired,
    PowerRequestExecutionRequired, PowerRequestSystemRequired, PowerSetRequest,
    POWER_REQUEST_TYPE,
};
use windows::Win32::System::Threading::{
    GetExitCodeProcess, OpenProcess, WaitForSingleObject, INFINITE,
    POWER_REQUEST_CONTEXT_SIMPLE_STRING, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE,
    REASON_CONTEXT, REASON_CONTEXT_0,
};

use crate::win::process_name;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Serialize)]
pub struct AudioSessionInfo {
    pub app: String,
    pub pid: u32,
    pub volume: u8,
    pub muted: bool,
}

fn process_parents() -> HashMap<u32, (u32, String)> {
    let mut map = HashMap::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return map;
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        if Process32FirstW(snap, &mut entry).is_ok() {
            loop {
                let len = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let exe = String::from_utf16_lossy(&entry.szExeFile[..len]);
                map.insert(entry.th32ProcessID, (entry.th32ParentProcessID, exe));
                if Process32NextW(snap, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);
    }
    map
}

fn resolve_app_names(pid: u32, parents: &HashMap<u32, (u32, String)>) -> Vec<String> {
    let mut names = Vec::new();
    let mut seen = HashSet::new();
    let mut cur = pid;
    for _ in 0..5 {
        if cur == 0 || !seen.insert(cur) {
            break;
        }
        if let Some((parent, exe)) = parents.get(&cur) {
            let stem = exe
                .strip_suffix(".exe")
                .or_else(|| exe.strip_suffix(".EXE"))
                .unwrap_or(exe)
                .to_lowercase();
            if !stem.is_empty() && !names.contains(&stem) {
                names.push(stem);
            }
            cur = *parent;
        } else if let Some(exe) = process_name(cur) {
            let low = exe.to_lowercase();
            let stem = low.strip_suffix(".exe").unwrap_or(&low).to_string();
            if !stem.is_empty() && !names.contains(&stem) {
                names.push(stem);
            }
            break;
        } else {
            break;
        }
    }
    names
}

fn canonical_audio_target(target: &str) -> String {
    match target.trim().to_lowercase().as_str() {
        "google chrome" => "chrome".into(),
        "microsoft edge" => "msedge".into(),
        "edge" => "msedge".into(),
        "vscode" | "vs code" | "visual studio code" => "code".into(),
        "word" | "microsoft word" => "winword".into(),
        "notepad" => "notepad".into(),
        other => other.strip_suffix(".exe").unwrap_or(other).to_string(),
    }
}

pub fn run_audio_command(op: &str, target: Option<&str>, percent: Option<u8>) -> Result<(), String> {
    unsafe {
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .map_err(|e| format!("audio enumerator failed: {e}"))?;
        let device = enumerator
            .GetDefaultAudioEndpoint(eRender, eConsole)
            .map_err(|e| format!("default audio device unavailable: {e}"))?;
        let mgr: IAudioSessionManager2 = device
            .Activate(CLSCTX_ALL, None)
            .map_err(|e| format!("audio session manager unavailable: {e}"))?;
        let list = mgr
            .GetSessionEnumerator()
            .map_err(|e| format!("session enumeration failed: {e}"))?;
        let count = list.GetCount().map_err(|e| e.to_string())?;
        let parents = process_parents();

        if op == "list" {
            let mut out = Vec::new();
            for i in 0..count {
                let Ok(ctrl) = list.GetSession(i) else { continue };
                let Ok(ctrl2): Result<IAudioSessionControl2, _> = ctrl.cast() else {
                    continue;
                };
                let Ok(pid) = ctrl2.GetProcessId() else { continue };
                if pid == 0 {
                    continue;
                }
                let Ok(vol): Result<ISimpleAudioVolume, _> = ctrl.cast() else {
                    continue;
                };
                let level = vol.GetMasterVolume().unwrap_or(1.0);
                let muted = vol.GetMute().map(|b| b.as_bool()).unwrap_or(false);
                let names = resolve_app_names(pid, &parents);
                if let Some(app) = names.first() {
                    out.push(AudioSessionInfo {
                        app: app.clone(),
                        pid,
                        volume: (level * 100.0).round().clamp(0.0, 100.0) as u8,
                        muted,
                    });
                }
            }
            println!("{}", serde_json::to_string(&out).unwrap_or_else(|_| "[]".into()));
            return Ok(());
        }

        let want = target
            .map(canonical_audio_target)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "missing app name".to_string())?;
        let mut matched = 0usize;
        let mut final_vol = 0u8;
        let mut final_mute = false;

        for i in 0..count {
            let Ok(ctrl) = list.GetSession(i) else { continue };
            let Ok(ctrl2): Result<IAudioSessionControl2, _> = ctrl.cast() else {
                continue;
            };
            let Ok(pid) = ctrl2.GetProcessId() else { continue };
            if pid == 0 {
                continue;
            }
            let names = resolve_app_names(pid, &parents);
            if !names.iter().any(|n| n == &want) {
                continue;
            }
            let Ok(vol): Result<ISimpleAudioVolume, _> = ctrl.cast() else {
                continue;
            };
            match op {
                "mute" => {
                    vol.SetMute(true, std::ptr::null())
                        .map_err(|e| format!("failed to mute {want}: {e}"))?;
                    final_mute = true;
                    final_vol = (vol.GetMasterVolume().unwrap_or(1.0) * 100.0).round() as u8;
                    matched += 1;
                }
                "unmute" => {
                    vol.SetMute(false, std::ptr::null())
                        .map_err(|e| format!("failed to unmute {want}: {e}"))?;
                    final_mute = false;
                    final_vol = (vol.GetMasterVolume().unwrap_or(1.0) * 100.0).round() as u8;
                    matched += 1;
                }
                "volume" => {
                    let pct = percent.unwrap_or(50).min(100);
                    vol.SetMasterVolume(pct as f32 / 100.0, std::ptr::null())
                        .map_err(|e| format!("failed to set volume for {want}: {e}"))?;
                    if pct > 0 {
                        let _ = vol.SetMute(false, std::ptr::null());
                    }
                    final_vol = pct;
                    final_mute = pct == 0;
                    matched += 1;
                }
                _ => return Err("unsupported audio action".into()),
            }
        }
        if matched == 0 {
            return Err(format!("No active audio found for {want}."));
        }
        println!(
            "{}",
            serde_json::json!({
                "ok": true,
                "app": want,
                "matched": matched,
                "volume": final_vol,
                "muted": final_mute,
            })
        );
        Ok(())
    }
}

struct PowerGuard {
    handle: HANDLE,
    kinds: Vec<POWER_REQUEST_TYPE>,
}

impl Drop for PowerGuard {
    fn drop(&mut self) {
        unsafe {
            for &k in &self.kinds {
                let _ = PowerClearRequest(self.handle, k);
            }
            let _ = CloseHandle(self.handle);
        }
    }
}

pub fn run_keep_awake(display_may_sleep: bool) -> Result<(), String> {
    let _guard = unsafe {
        let ctx = REASON_CONTEXT {
            Version: 0,
            Flags: POWER_REQUEST_CONTEXT_SIMPLE_STRING,
            Reason: REASON_CONTEXT_0 {
                SimpleReasonString: PWSTR(w!("Rose keep awake").as_ptr() as *mut u16),
            },
        };
        let handle = PowerCreateRequest(&ctx).map_err(|e| e.message())?;
        let mut guard = PowerGuard {
            handle,
            kinds: Vec::new(),
        };
        let mut want = vec![PowerRequestSystemRequired, PowerRequestExecutionRequired];
        if !display_may_sleep {
            want.push(PowerRequestDisplayRequired);
        }
        for kind in want {
            PowerSetRequest(guard.handle, kind).map_err(|e| e.message())?;
            guard.kinds.push(kind);
        }
        guard
    };
    println!("READY");
    let stdin = io::stdin();
    for line in stdin.lock().lines() {
        let Ok(l) = line else { break };
        if l.trim().eq_ignore_ascii_case("stop") {
            break;
        }
    }
    Ok(())
}

pub fn run_watchdog(mut pid: u32, exe_path: &str) {
    let mut rapid = 0u32;
    loop {
        let started = Instant::now();
        let Some(code) = wait_exit_code(pid) else {
            return;
        };
        let crashed = code == 101 || code >= 0xC000_0000;
        if !crashed {
            return;
        }
        rapid = if started.elapsed() < Duration::from_secs(60) {
            rapid + 1
        } else {
            1
        };
        if rapid >= 5 {
            return;
        }
        let Ok(child) = Command::new(exe_path)
            .arg("--restarted")
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
        else {
            return;
        };
        pid = child.id();
    }
}

fn wait_exit_code(pid: u32) -> Option<u32> {
    unsafe {
        let handle = OpenProcess(
            PROCESS_SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION,
            false,
            pid,
        )
        .ok()?;
        WaitForSingleObject(handle, INFINITE);
        let mut code = 0u32;
        let ok = GetExitCodeProcess(handle, &mut code).is_ok();
        let _ = CloseHandle(handle);
        ok.then_some(code)
    }
}
