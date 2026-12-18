#[cfg(windows)]
mod capture;
mod protocol;
#[cfg(windows)]
mod win;

use std::io::{self, BufRead, Write};

fn main() {
    let stdin = io::stdin();
    let mut lines = stdin.lock().lines();
    let Some(Ok(line)) = lines.next() else {
        return;
    };
    let Ok(req) = serde_json::from_str::<protocol::Request>(&line) else {
        std::process::exit(1);
    };

    #[cfg(not(windows))]
    {
        let _ = req;
        std::process::exit(1);
    }

    #[cfg(windows)]
    {
        use base64::Engine;

        if req.capture {
            win::init_thread_com_and_dpi();
            let private_hwnd =
                match win::resolve_private_hwnd(req.private_app.as_deref(), req.self_pid) {
                    Ok(h) => h,
                    Err(_) => std::process::exit(1),
                };
            let Ok(jpeg) = capture::capture_jpeg(private_hwnd) else {
                std::process::exit(1);
            };
            let data_url = format!(
                "data:image/jpeg;base64,{}",
                base64::engine::general_purpose::STANDARD.encode(jpeg)
            );
            let Ok(json) = serde_json::to_string(&protocol::CaptureResponse { image: data_url }) else {
                std::process::exit(1);
            };
            let mut stdout = io::stdout().lock();
            if writeln!(stdout, "{json}").is_err() || stdout.flush().is_err() {
                std::process::exit(1);
            }
            return;
        }

        let Ok(mut view) = win::ActiveView::init(
            req.self_pid,
            req.private_app.as_deref(),
            &req.exclude_apps,
        ) else {
            std::process::exit(1);
        };

        let mut stdout = io::stdout().lock();

        if let Some(value) = req.set_value.as_deref() {
            let ok = view.set_focused_value(value);
            let _ = writeln!(stdout, "{ok}");
            let _ = stdout.flush();
            return;
        }

        if let Some(text) = req.bg_text.as_deref() {
            let ok = view.bg_text(text);
            let _ = writeln!(stdout, "{ok}");
            let _ = stdout.flush();
            return;
        }

        if req.bg_click {
            if let (Some(x), Some(y)) = (req.x, req.y) {
                let ok = view.bg_click(x, y);
                let _ = writeln!(stdout, "{ok}");
                let _ = stdout.flush();
                return;
            }
            std::process::exit(1);
        }

        let response = match (&req.window, req.x, req.y) {
            (Some(win_token), Some(x), Some(y)) => {
                if win_token != &view.window_token {
                    std::process::exit(1);
                }
                view.probe(x, y, req.press)
            }
            (None, _, _) => view.walk(),
            _ => std::process::exit(1),
        };
        if !view.is_active() {
            std::process::exit(1);
        }
        let Ok(json) = serde_json::to_string(&response) else {
            std::process::exit(1);
        };
        if writeln!(stdout, "{json}").is_err() || stdout.flush().is_err() {
            std::process::exit(1);
        }
        if req.press {
            if let Some(Ok(ack)) = lines.next()
                && ack.trim() == "invoke"
            {
                let ok = view.press();
                let _ = writeln!(stdout, "{ok}");
                let _ = stdout.flush();
            }
        }
    }
}
