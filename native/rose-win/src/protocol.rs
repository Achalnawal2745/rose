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

#[derive(Debug, Deserialize)]
pub struct Request {
    #[serde(rename = "self")]
    pub self_pid: u32,
    pub window: Option<String>,
    pub x: Option<i32>,
    pub y: Option<i32>,
    #[serde(default)]
    pub press: bool,
    #[serde(default)]
    pub capture: bool,
    #[serde(default)]
    pub bg_click: bool,
    pub set_value: Option<String>,
    pub bg_text: Option<String>,
    pub private_app: Option<String>,
    #[serde(default)]
    pub exclude_apps: Vec<String>,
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
    pub image: String,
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
pub fn sha256_hex(input: &str) -> String {
    let digest = Sha256::digest(input.as_bytes());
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
    sha256_hex(&seed)
}

pub fn filetime_ticks(low: u32, high: u32) -> u64 {
    ((high as u64) << 32) | (low as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha256_produces_lowercase_64_hex() {
        let h = sha256_hex("rose");
        assert_eq!(h.len(), 64);
        assert!(h.chars().all(|c| c.is_ascii_hexdigit() && !c.is_uppercase()));
    }

    #[test]
    fn parses_snapshot_capture_and_field_requests() {
        let snap: Request = serde_json::from_str(r#"{"self":1234}"#).unwrap();
        assert_eq!(snap.self_pid, 1234);
        assert!(!snap.capture);
        assert!(snap.set_value.is_none());

        let cap: Request =
            serde_json::from_str(r#"{"self":1234,"capture":true,"private_app":"chrome.exe"}"#)
                .unwrap();
        assert!(cap.capture);
        assert_eq!(cap.private_app.as_deref(), Some("chrome.exe"));

        let val: Request =
            serde_json::from_str(r#"{"self":1234,"set_value":"hello","bg_click":true}"#).unwrap();
        assert_eq!(val.set_value.as_deref(), Some("hello"));
        assert!(val.bg_click);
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
