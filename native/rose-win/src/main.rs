#[cfg(windows)]
mod apps;
#[cfg(windows)]
mod capture;
#[cfg(windows)]
mod input;
mod protocol;
#[cfg(windows)]
mod speech;
#[cfg(windows)]
mod tools;
#[cfg(windows)]
mod win;

use std::io::{self, BufRead, Write};

fn main() {
    #[cfg(not(windows))]
    {
        let _ = io::stdin().lock().lines().next();
        std::process::exit(1);
    }

    #[cfg(windows)]
    {
        win::init_thread_com_and_dpi();
        let args: Vec<String> = std::env::args().collect();
        if args.get(1).map(String::as_str) == Some("--guards") {
            let reason = speech::guard_reason();
            println!("{}", serde_json::json!({ "paused": reason.is_some(), "reason": reason }));
            return;
        }
        if matches!(
            args.get(1).map(String::as_str),
            Some("--listen-whistle" | "--dictate-whistle")
        ) {
            let dictate_once = args[1] == "--dictate-whistle";
            let Some(dir) = args.get(2).filter(|s| !s.is_empty()) else {
                std::process::exit(2);
            };
            let keywords: Vec<String> = args.iter().skip(3).cloned().collect();
            speech::run_whistle(std::path::Path::new(dir), &keywords, dictate_once);
            return;
        }
        if matches!(
            args.get(1).map(String::as_str),
            Some("--listen-winrt" | "--dictate-winrt")
        ) {
            speech::run_winrt(args[1] == "--dictate-winrt");
            return;
        }
        if args.get(1).map(String::as_str) == Some("--list-apps") {
            let list = apps::discover_apps();
            println!("{}", serde_json::to_string(&list).unwrap_or_else(|_| "[]".into()));
            return;
        }
        if args.get(1).map(String::as_str) == Some("--audio") {
            let op = args.get(2).map(String::as_str).unwrap_or("list");
            let target = args.get(3).map(String::as_str);
            let pct = args.get(4).and_then(|s| s.parse::<u8>().ok());
            if let Err(err) = tools::run_audio_command(op, target, pct) {
                println!("{}", serde_json::json!({ "ok": false, "error": err }));
                std::process::exit(1);
            }
            return;
        }
        if args.get(1).map(String::as_str) == Some("--keep-awake") {
            let display_may_sleep = args.get(2).map(String::as_str) == Some("display-sleep");
            if let Err(err) = tools::run_keep_awake(display_may_sleep) {
                eprintln!("{err}");
                std::process::exit(1);
            }
            return;
        }
        if args.get(1).map(String::as_str) == Some("--watch") {
            if let (Some(pid_s), Some(exe)) = (args.get(2), args.get(3)) {
                if let Ok(pid) = pid_s.parse::<u32>() {
                    tools::run_watchdog(pid, exe);
                }
            }
            return;
        }

        let stdin = io::stdin();
        let mut lines = stdin.lock().lines();
        let mut engine: Option<capture::CaptureEngine> = None;
        let mut held = input::HeldKeys::default();

        while let Some(Ok(line)) = lines.next() {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let Ok(req) = serde_json::from_str::<protocol::Request>(trimmed) else {
                std::process::exit(1);
            };
            let req_id = req.id;

            let mut stdout = io::stdout().lock();

            macro_rules! reply_err {
                ($msg:expr) => {{
                    if let Some(id) = req_id {
                        let env = protocol::DaemonReply::<serde_json::Value> {
                            id,
                            ok: false,
                            data: None,
                            error: Some($msg.to_string()),
                        };
                        if let Ok(json) = serde_json::to_string(&env) {
                            let _ = writeln!(stdout, "{json}");
                            let _ = stdout.flush();
                        }
                        continue;
                    } else {
                        std::process::exit(1);
                    }
                }};
            }

            macro_rules! reply_ok {
                ($val:expr) => {{
                    if let Some(id) = req_id {
                        let env = protocol::DaemonReply {
                            id,
                            ok: true,
                            data: Some($val),
                            error: None,
                        };
                        let Ok(json) = serde_json::to_string(&env) else {
                            continue;
                        };
                        if writeln!(stdout, "{json}").is_err() || stdout.flush().is_err() {
                            break;
                        }
                    } else {
                        let Ok(json) = serde_json::to_string(&$val) else {
                            std::process::exit(1);
                        };
                        if writeln!(stdout, "{json}").is_err() || stdout.flush().is_err() {
                            std::process::exit(1);
                        }
                    }
                }};
            }

            if req.stop_capture {
                if let Some(eng) = engine.as_mut() {
                    eng.stop_streams();
                }
                reply_ok!(true);
                continue;
            }

            if req.release_keys || req.key_guard {
                let released = if req.release_keys {
                    held.release_all()
                } else {
                    false
                };
                let holding_modifier = if req.key_guard {
                    held.human_holding_modifier()
                } else {
                    false
                };
                let osk_active = if req.key_guard {
                    apps::is_onscreen_keyboard_active()
                } else {
                    false
                };
                reply_ok!(protocol::GuardResponse {
                    holding_modifier,
                    released,
                    osk_active,
                });
                continue;
            }

            if req.capture {
                let private_hwnd =
                    match win::resolve_private_hwnd(req.private_app.as_deref(), req.self_pid) {
                        Ok(h) => h,
                        Err(e) => reply_err!(e),
                    };
                if engine.is_none() {
                    match capture::CaptureEngine::new() {
                        Ok(e) => engine = Some(e),
                        Err(e) => reply_err!(e),
                    }
                }
                let Some(eng) = engine.as_mut() else {
                    reply_err!("capture engine unavailable");
                };
                match eng.capture_frame(
                    private_hwnd,
                    req.display,
                    req.display_rect,
                    req.last_hash.as_deref(),
                ) {
                    Ok(resp) => {
                        reply_ok!(resp);
                        continue;
                    }
                    Err(e) => {
                        // Drop D3D11 engine on failure so next request recovers cleanly.
                        engine = None;
                        reply_err!(e);
                    }
                }
            }

            if req.follow && req.self_pid == 0 {
                reply_ok!(Option::<protocol::FocusResponse>::None);
                continue;
            }

            let anchor = req.at.map(|p| (p.x, p.y));
            let mut view = match win::ActiveView::init(
                req.self_pid,
                req.private_app.as_deref(),
                &req.exclude_apps,
                anchor,
            ) {
                Ok(v) => v,
                Err(e) => reply_err!(e),
            };

            if req.focus {
                reply_ok!(view.focus_info());
                continue;
            }

            if let Some(value) = req.set_value.as_deref() {
                if held.human_holding_modifier() {
                    reply_ok!(false);
                } else {
                    reply_ok!(view.set_focused_value(value));
                }
                continue;
            }

            if let Some(text) = req.bg_text.as_deref() {
                reply_ok!(view.bg_text(text));
                continue;
            }

            if req.bg_click {
                if let (Some(x), Some(y)) = (req.x, req.y) {
                    reply_ok!(view.bg_click(x, y));
                    continue;
                }
                reply_err!("missing coordinates for bg_click");
            }

            let response = match (&req.window, req.x, req.y) {
                (Some(win_token), Some(x), Some(y)) => {
                    if win_token != &view.window_token {
                        reply_err!("stale window token");
                    }
                    view.probe(x, y, req.press)
                }
                (None, _, _) => view.walk(),
                _ => reply_err!("invalid request"),
            };
            if !view.is_active() {
                reply_err!("window became inactive");
            }

            reply_ok!(response);

            if req.press {
                if let Some(Ok(ack)) = lines.next()
                    && ack.trim() == "invoke"
                {
                    let ok = if held.human_holding_modifier() {
                        false
                    } else {
                        view.press()
                    };
                    reply_ok!(ok);
                } else if req_id.is_none() {
                    break;
                }
            }
        }
    }
}
