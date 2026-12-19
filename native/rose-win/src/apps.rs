//! Windows app discovery (`FOLDERID_AppsFolder`) and on-screen keyboard checks.

use serde::Serialize;
use windows::core::{GUID, Interface, PWSTR};
use windows::Win32::Foundation::POINT;
use windows::Win32::System::Com::{
    CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED,
};
use windows::Win32::UI::Shell::PropertiesSystem::PROPERTYKEY;
use windows::Win32::UI::Shell::{
    BHID_EnumItems, FOLDERID_AppsFolder, IEnumShellItems, IShellItem, IShellItem2,
    KF_FLAG_DEFAULT, SHGetKnownFolderItem, SIGDN, SIGDN_NORMALDISPLAY,
    SIGDN_PARENTRELATIVEPARSING,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetAncestor, GetCursorPos, GetForegroundWindow, GetWindowThreadProcessId, WindowFromPoint,
    GA_ROOT,
};

use crate::win::process_name;

#[derive(Debug, Clone, Serialize)]
pub struct InstalledApp {
    pub id: String,
    pub name: String,
    pub target: String,
}

const LINK_TARGET: PROPERTYKEY = PROPERTYKEY {
    fmtid: GUID::from_u128(0xb9b4b3fc_2b51_4a42_b5d8_324146afcf25),
    pid: 2,
};

const BLOCKED_EXES: &[&str] = &[
    "cmd",
    "command prompt",
    "powershell",
    "windows powershell",
    "powershell ise",
    "terminal",
    "windows terminal",
    "regedit",
    "registry editor",
    "diskpart",
    "control panel",
];

const KEYBOARD_EXES: &[&str] = &["osk.exe", "tabtip.exe", "textinputhost.exe"];

fn should_skip_app(name: &str, target: &str) -> bool {
    let name_l = name.trim().to_lowercase();
    let target_l = target.trim().to_lowercase();
    let docs = [".url", ".chm", ".txt", ".htm", ".html", ".pdf", ".rtf", ".ini"];
    name_l.is_empty()
        || name_l.contains("uninstall")
        || BLOCKED_EXES.contains(&name_l.as_str())
        || target_l.starts_with("http")
        || docs.iter().any(|ext| target_l.ends_with(ext))
}

unsafe fn take_pwstr(res: windows::core::Result<PWSTR>) -> String {
    let Ok(ptr) = res else {
        return String::new();
    };
    let s = unsafe { ptr.to_string() }.unwrap_or_default();
    unsafe { CoTaskMemFree(Some(ptr.0.cast())) };
    s
}

unsafe fn display_name(item: &IShellItem, form: SIGDN) -> String {
    unsafe { take_pwstr(item.GetDisplayName(form)) }
}

/// Enumerates installed Win32 + Store/UWP applications via `FOLDERID_AppsFolder`.
pub fn discover_apps() -> Vec<InstalledApp> {
    std::thread::scope(|scope| {
        scope
            .spawn(|| unsafe {
                let com = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
                let list = scan_apps().unwrap_or_default();
                if com.is_ok() {
                    CoUninitialize();
                }
                list
            })
            .join()
            .unwrap_or_default()
    })
}

unsafe fn scan_apps() -> windows::core::Result<Vec<InstalledApp>> {
    unsafe {
        let folder: IShellItem =
            SHGetKnownFolderItem(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None)?;
        let items: IEnumShellItems = folder.BindToHandler(None, &BHID_EnumItems)?;
        let mut out = Vec::new();
        loop {
            let mut one = [None];
            let mut got = 0u32;
            if items.Next(&mut one, Some(&mut got)).is_err() || got == 0 {
                break;
            }
            let Some(item) = one[0].take() else {
                break;
            };
            let name = display_name(&item, SIGDN_NORMALDISPLAY);
            let id = display_name(&item, SIGDN_PARENTRELATIVEPARSING);
            let target = item
                .cast::<IShellItem2>()
                .map(|i| take_pwstr(i.GetString(&LINK_TARGET)))
                .unwrap_or_default();
            if !id.is_empty() && !should_skip_app(&name, &target) {
                out.push(InstalledApp { id, name, target });
            }
        }
        Ok(out)
    }
}

pub fn is_keyboard_exe(exe: &str) -> bool {
    let base = exe.rsplit(['\\', '/']).next().unwrap_or(exe).to_lowercase();
    KEYBOARD_EXES.iter().any(|k| *k == base)
}

/// True when either foreground focus or cursor point belongs to a Windows
/// On-Screen / Touch keyboard (`osk.exe`, `tabtip.exe`, `textinputhost.exe`).
pub fn is_onscreen_keyboard_active() -> bool {
    unsafe {
        let fg = GetForegroundWindow();
        if !fg.0.is_null() {
            let mut pid = 0u32;
            GetWindowThreadProcessId(fg, Some(&mut pid));
            if process_name(pid).is_some_and(|n| is_keyboard_exe(&n)) {
                return true;
            }
        }
        let mut pt = POINT::default();
        if GetCursorPos(&mut pt).is_ok() {
            let hit = GetAncestor(WindowFromPoint(pt), GA_ROOT);
            if !hit.0.is_null() {
                let mut pid = 0u32;
                GetWindowThreadProcessId(hit, Some(&mut pid));
                if process_name(pid).is_some_and(|n| is_keyboard_exe(&n)) {
                    return true;
                }
            }
        }
    }
    false
}
