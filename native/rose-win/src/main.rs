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
        let Ok(mut view) = win::ActiveView::init(req.self_pid) else {
            std::process::exit(1);
        };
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
        let mut stdout = io::stdout().lock();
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
