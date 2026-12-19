use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// UIA_*ControlTypeId constants matched by Rose's Windows UIA reader.
pub mod control_type {
    pub const BUTTON: i32 = 50000;
    pub const CHECK_BOX: i32 = 50002;
    pub const COMBO_BOX: i32 = 50003;
    pub const EDIT: i32 = 50004;
    pub const HYPERLINK: i32 = 50005;
    pub const MENU_ITEM: i32 = 50011;
    pub const RADIO_BUTTON: i32 = 50013;
    pub const TAB_ITEM: i32 = 50019;
    pub const SPLIT_BUTTON: i32 = 50031;
}

#[derive(Debug, Clone, Copy, Deserialize)]
pub struct PointArg {
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Deserialize)]
pub struct Request {
    /// When present, rose-win runs in persistent NDJSON daemon mode and echoes `id`.
    pub id: Option<u64>,
    #[serde(default, rename = "self")]
    pub self_pid: u32,
    pub window: Option<String>,
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub at: Option<PointArg>,
    #[serde(default)]
    pub press: bool,
    #[serde(default)]
    pub focus: bool,
    #[serde(default)]
    pub follow: bool,
    #[serde(default)]
    pub capture: bool,
    #[serde(default)]
    pub stop_capture: bool,
    pub display: Option<u32>,
    pub display_rect: Option<[i32; 4]>,
    pub last_hash: Option<String>,
    #[serde(default)]
    pub bg_click: bool,
    pub set_value: Option<String>,
    pub bg_text: Option<String>,
    pub private_app: Option<String>,
    #[serde(default)]
    pub exclude_apps: Vec<String>,
    #[serde(default)]
    pub key_guard: bool,
    #[serde(default)]
    pub release_keys: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ControlInfo {
    pub id: String,
    pub role: String,
    pub name: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Serialize)]
pub struct Response {
    pub window: String,
    pub controls: Vec<ControlInfo>,
}

#[derive(Debug, Serialize)]
pub struct CaptureResponse {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image: Option<String>,
    pub hash: String,
    pub unchanged: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub displays: Option<usize>,
}

#[derive(Debug, Serialize)]
pub struct GuardResponse {
    pub holding_modifier: bool,
    pub released: bool,
    pub osk_active: bool,
}

#[derive(Debug, Serialize)]
pub struct PlaceInfo {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Serialize)]
pub struct FocusResponse {
    pub window: String,
    pub frame: Option<PlaceInfo>,
    pub field: Option<PlaceInfo>,
}

#[derive(Debug, Serialize)]
pub struct DaemonReply<T: Serialize> {
    pub id: u64,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<T>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Filter out cloaked DWM windows (other virtual desktops, suspended UWP) and tool windows.
pub fn is_window_eligible(visible: bool, iconic: bool, cloaked: u32, ex_style: isize, ws_ex_tool: isize, ws_ex_app: isize) -> bool {
    if !visible || iconic || cloaked != 0 {
        return false;
    }
    if (ex_style & ws_ex_tool) != 0 && (ex_style & ws_ex_app) == 0 {
        return false;
    }
    true
}

/// Normalize executable or display names ("chrome.exe" -> "chrome").
pub fn normalize_app_key(name: &str) -> String {
    let trimmed = name.trim().to_ascii_lowercase();
    trimmed
        .strip_suffix(".exe")
        .or_else(|| trimmed.strip_suffix(".app"))
        .unwrap_or(&trimmed)
        .trim()
        .to_string()
}

pub fn app_matches(process_name: &str, filter: &str) -> bool {
    let a = normalize_app_key(process_name);
    let b = normalize_app_key(filter);
    !a.is_empty() && !b.is_empty() && a == b
}

pub fn is_excluded(process_name: &str, excluded: &[String]) -> bool {
    excluded.iter().any(|entry| app_matches(process_name, entry))
}

/// Lowercase 64-character hex SHA-256 digest matching Rose's JS validation.
pub fn sha256_hex(input: &[u8]) -> String {
    let digest = Sha256::digest(input);
    let mut out = String::with_capacity(digest.len() * 2);
    for b in digest {
        use std::fmt::Write;
        let _ = write!(&mut out, "{b:02x}");
    }
    out
}

pub fn role_name(ctype: i32, has_toggle: bool) -> Option<&'static str> {
    use control_type::*;
    match ctype {
        EDIT | COMBO_BOX => Some("field"),
        BUTTON | SPLIT_BUTTON => Some(if has_toggle { "switch" } else { "button" }),
        HYPERLINK => Some("link"),
        CHECK_BOX => Some("checkbox"),
        TAB_ITEM => Some("tab"),
        RADIO_BUTTON => Some("radio"),
        MENU_ITEM => Some("menuitem"),
        _ => None,
    }
}

pub fn is_field(ctype: i32) -> bool {
    matches!(ctype, control_type::EDIT | control_type::COMBO_BOX)
}

pub fn should_activate(role: &str) -> bool {
    matches!(
        role,
        "button" | "switch" | "checkbox" | "tab" | "radio" | "menuitem" | "link"
    )
}

pub fn control_identity(
    pid: u32,
    ctype: i32,
    role: &str,
    automation_id: &str,
    name: &str,
    rect: [i64; 4],
) -> String {
    let seed = format!(
        "{pid}:{ctype}:{role}:{automation_id}:{}:{}:{}:{}:{name}",
        rect[0], rect[1], rect[2], rect[3]
    );
    sha256_hex(seed.as_bytes())
}

pub fn filetime_ticks(low: u32, high: u32) -> u64 {
    ((high as u64) << 32) | (low as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha256_produces_lowercase_64_hex() {
        let h = sha256_hex(b"rose");
        assert_eq!(h.len(), 64);
        assert!(h.chars().all(|c| c.is_ascii_hexdigit() && !c.is_uppercase()));
    }

    #[test]
    fn parses_daemon_capture_and_guard_requests() {
        let req: Request = serde_json::from_str(
            r#"{"id":7,"self":1234,"capture":true,"display":2,"last_hash":"abc","key_guard":true,"release_keys":true}"#,
        )
        .unwrap();
        assert_eq!(req.id, Some(7));
        assert!(req.capture);
        assert_eq!(req.display, Some(2));
        assert_eq!(req.last_hash.as_deref(), Some("abc"));
        assert!(req.key_guard);
        assert!(req.release_keys);
    }

    #[test]
    fn filters_cloaked_and_tool_windows() {
        const TOOL: isize = 0x80;
        const APP: isize = 0x40000;
        assert!(is_window_eligible(true, false, 0, APP, TOOL, APP));
        assert!(!is_window_eligible(true, false, 1, APP, TOOL, APP));
        assert!(!is_window_eligible(true, true, 0, APP, TOOL, APP));
        assert!(!is_window_eligible(true, false, 0, TOOL, TOOL, APP));
        assert!(is_window_eligible(true, false, 0, TOOL | APP, TOOL, APP));
    }

    #[test]
    fn normalizes_private_and_excluded_apps() {
        assert!(app_matches("chrome.exe", "Chrome"));
        assert!(!app_matches("notepad.exe", "chrome"));
        assert!(is_excluded("Slack.exe", &["slack".into()]));
    }

    #[test]
    fn maps_roles_and_activation_safely() {
        assert_eq!(role_name(control_type::BUTTON, false), Some("button"));
        assert_eq!(role_name(control_type::BUTTON, true), Some("switch"));
        assert_eq!(role_name(control_type::EDIT, false), Some("field"));
        assert_eq!(role_name(99999, false), None);

        assert!(should_activate("button"));
        assert!(should_activate("switch"));
        assert!(should_activate("checkbox"));
        assert!(should_activate("tab"));
        assert!(should_activate("link"));
        assert!(!should_activate("field"));
    }

    #[test]
    fn control_identity_changes_on_rect_or_name_shift() {
        let a = control_identity(42, control_type::BUTTON, "button", "", "Save", [10, 20, 80, 30]);
        let b = control_identity(42, control_type::BUTTON, "button", "", "Save", [12, 20, 80, 30]);
        assert_ne!(a, b);
    }
}
