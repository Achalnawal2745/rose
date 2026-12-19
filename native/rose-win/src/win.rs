use std::collections::HashSet;
use std::time::{Duration, Instant};

use windows::Win32::Foundation::{CloseHandle, FILETIME, HANDLE, HWND, LPARAM, POINT, RECT, WAIT_TIMEOUT, WPARAM};
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
use windows::Win32::Graphics::Gdi::ScreenToClient;
use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx,
};
use windows::Win32::System::Threading::{
    GetProcessTimes, OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
    PROCESS_SYNCHRONIZE, QueryFullProcessImageNameW, WaitForSingleObject,
};
use windows::Win32::UI::Accessibility::{
    CUIAutomation, IUIAutomation, IUIAutomationCacheRequest, IUIAutomationElement,
    IUIAutomationExpandCollapsePattern, IUIAutomationInvokePattern,
    IUIAutomationLegacyIAccessiblePattern, IUIAutomationSelectionItemPattern,
    IUIAutomationTogglePattern, IUIAutomationValuePattern, TreeScope_Subtree,
    UIA_AutomationIdPropertyId, UIA_BoundingRectanglePropertyId, UIA_ControlTypePropertyId,
    UIA_ExpandCollapsePatternId, UIA_InvokePatternId, UIA_IsEnabledPropertyId,
    UIA_IsPasswordPropertyId, UIA_LegacyIAccessiblePatternId, UIA_NamePropertyId,
    UIA_PROPERTY_ID, UIA_ProcessIdPropertyId, UIA_SelectionItemPatternId, UIA_TogglePatternId,
    UIA_ValuePatternId,
};
use windows::Win32::UI::HiDpi::{
    DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetProcessDpiAwarenessContext,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GA_ROOT, GUITHREADINFO, GWL_EXSTYLE, GetAncestor, GetForegroundWindow, GetGUIThreadInfo,
    GetWindowLongPtrW, GetWindowRect, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
    PostMessageW, WM_CHAR, WM_LBUTTONDOWN, WM_LBUTTONUP, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
    WindowFromPoint,
};
use windows::core::{BSTR, PWSTR};

use crate::protocol::{
    ControlInfo, FocusResponse, PlaceInfo, Response, app_matches, control_identity, filetime_ticks,
    is_excluded, is_field, is_window_eligible, role_name, sha256_hex, should_activate,
};

const MAX_CONTROLS: usize = 96;
const MAX_NODES: usize = 1200;
const MAX_DEPTH: usize = 32;
const WALK_BUDGET: Duration = Duration::from_millis(550);

struct ProcessHandle(HANDLE);

impl Drop for ProcessHandle {
    fn drop(&mut self) {
        // SAFETY: HANDLE came from OpenProcess and is closed once.
        unsafe {
            let _ = CloseHandle(self.0);
        }
    }
}

pub fn init_thread_com_and_dpi() {
    // SAFETY: Initialize per-monitor DPI awareness and MTA COM once.
    unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
}

fn pid_of(hwnd: HWND) -> u32 {
    let mut pid = 0u32;
    // SAFETY: valid out pointer; invalid HWND returns 0.
    unsafe {
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
    }
    pid
}

pub fn process_name(pid: u32) -> Option<String> {
    if pid == 0 {
        return None;
    }
    // SAFETY: limited process query handle owned by ProcessHandle.
    let proc = unsafe {
        OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE,
            false,
            pid,
        )
    }
    .ok()
    .map(ProcessHandle)?;
    let mut buf = vec![0u16; 512];
    let mut len = buf.len() as u32;
    // SAFETY: buffer holds `len` u16 elements.
    unsafe { QueryFullProcessImageNameW(proc.0, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len) }
        .ok()?;
    let full = String::from_utf16_lossy(&buf[..len as usize]);
    full.rsplit(['\\', '/']).next().map(|s| s.to_string())
}

/// Reject cloaked DWM windows (other virtual desktops, suspended UWP) and tool windows.
pub fn window_eligible(hwnd: HWND) -> bool {
    if hwnd.0.is_null() {
        return false;
    }
    // SAFETY: plain read-only window visibility and DWM attribute queries.
    unsafe {
        let visible = IsWindowVisible(hwnd).as_bool();
        let iconic = IsIconic(hwnd).as_bool();
        let mut cloaked: u32 = 0;
        let _ = DwmGetWindowAttribute(
            hwnd,
            DWMWA_CLOAKED,
            (&mut cloaked as *mut u32).cast::<std::ffi::c_void>(),
            size_of::<u32>() as u32,
        );
        let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        is_window_eligible(
            visible,
            iconic,
            cloaked,
            ex_style,
            WS_EX_TOOLWINDOW.0 as isize,
            WS_EX_APPWINDOW.0 as isize,
        )
    }
}

pub fn resolve_private_hwnd(private_app: Option<&str>, self_pid: u32) -> Result<Option<HWND>, String> {
    let Some(filter) = private_app.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    let fg = unsafe { GetForegroundWindow() };
    if !window_eligible(fg) {
        return Err("private_app: foreground window hidden or cloaked".into());
    }
    let pid = pid_of(fg);
    if pid == 0 || pid == self_pid {
        return Err("private_app: foreground window invalid".into());
    }
    let name = process_name(pid).unwrap_or_default();
    if !app_matches(&name, filter) {
        return Err(format!("private_app: foreground app ({name}) is not {filter}"));
    }
    Ok(Some(fg))
}

fn process_start_ticks(pid: u32) -> Option<u64> {
    if pid == 0 {
        return None;
    }
    // SAFETY: OpenProcess query + SYNCHRONIZE handle owned by ProcessHandle.
    let proc = unsafe {
        OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE,
            false,
            pid,
        )
    }
    .ok()
    .map(ProcessHandle)?;
    // SAFETY: zero-wait checks whether process is still running.
    if unsafe { WaitForSingleObject(proc.0, 0) } != WAIT_TIMEOUT {
        return None;
    }
    let (mut created, mut exited, mut kernel, mut user) = (
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
    );
    // SAFETY: four valid out pointers.
    unsafe { GetProcessTimes(proc.0, &mut created, &mut exited, &mut kernel, &mut user) }.ok()?;
    let ticks = filetime_ticks(created.dwLowDateTime, created.dwHighDateTime);
    (ticks != 0).then_some(ticks)
}

#[derive(Clone)]
struct CachedItem {
    element: IUIAutomationElement,
    info: ControlInfo,
}

pub struct ActiveView {
    hwnd: HWND,
    anchor: Option<POINT>,
    owner_pid: u32,
    self_pid: u32,
    win_rect: RECT,
    pub window_token: String,
    uia: IUIAutomation,
    cache: IUIAutomationCacheRequest,
    root: IUIAutomationElement,
    items: Vec<CachedItem>,
    seen_ids: HashSet<String>,
    target_id: Option<String>,
    visited: usize,
    started: Instant,
}

impl ActiveView {
    pub fn init(
        self_pid: u32,
        private_app: Option<&str>,
        exclude_apps: &[String],
        at: Option<(i32, i32)>,
    ) -> Result<Self, String> {
        if self_pid == 0 {
            return Err("invalid self pid".into());
        }
        init_thread_com_and_dpi();

        let anchor = at.map(|(x, y)| POINT { x, y });
        let fg = unsafe { GetForegroundWindow() };
        let hwnd = match anchor {
            Some(pt) => {
                if fg.0.is_null() {
                    return Err("no foreground window".into());
                }
                let hit = unsafe { WindowFromPoint(pt) };
                if hit.0.is_null() {
                    return Err("no window at anchor".into());
                }
                let root = unsafe { GetAncestor(hit, GA_ROOT) };
                if root.0.is_null() || root == fg {
                    return Err("anchor is not a separate background window".into());
                }
                root
            }
            None => fg,
        };
        if hwnd.0.is_null() {
            return Err("no target window".into());
        }
        let owner_pid = pid_of(hwnd);
        if owner_pid == 0 || owner_pid == self_pid {
            return Err("window belongs to self or invalid pid".into());
        }
        let owner_name = process_name(owner_pid).unwrap_or_default();
        if let Some(filter) = private_app.map(str::trim).filter(|s| !s.is_empty()) {
            if !app_matches(&owner_name, filter) {
                return Err("target app does not match private lock".into());
            }
        }
        if is_excluded(&owner_name, exclude_apps) {
            return Err("target app is excluded".into());
        }

        // SAFETY: visibility, iconic, cloaked, and tool-window checks on target window.
        if !window_eligible(hwnd) {
            return Err("target window not visible or cloaked".into());
        }
        let mut win_rect = RECT::default();
        // SAFETY: valid out RECT pointer.
        unsafe { GetWindowRect(hwnd, &mut win_rect) }.map_err(|e| format!("rect: {e}"))?;
        let start_ticks =
            process_start_ticks(owner_pid).ok_or_else(|| "missing start time".to_string())?;
        let window_token = sha256_hex(
            format!("{owner_pid}:{start_ticks}:{}", hwnd.0 as usize as isize).as_bytes(),
        );

        // SAFETY: CUIAutomation + subtree cache setup.
        let (uia, cache, root) = unsafe {
            let uia: IUIAutomation =
                CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER)
                    .map_err(|e| format!("CUIAutomation: {e}"))?;
            let cache = uia
                .CreateCacheRequest()
                .map_err(|e| format!("cache: {e}"))?;
            for id in [
                UIA_ControlTypePropertyId.0,
                UIA_ProcessIdPropertyId.0,
                UIA_IsPasswordPropertyId.0,
                UIA_IsEnabledPropertyId.0,
                UIA_BoundingRectanglePropertyId.0,
                UIA_AutomationIdPropertyId.0,
                UIA_NamePropertyId.0,
            ] {
                cache
                    .AddProperty(UIA_PROPERTY_ID(id))
                    .map_err(|e| format!("prop: {e}"))?;
            }
            cache
                .SetTreeScope(TreeScope_Subtree)
                .map_err(|e| format!("scope: {e}"))?;
            let cond = uia
                .ControlViewCondition()
                .map_err(|e| format!("cond: {e}"))?;
            cache
                .SetTreeFilter(&cond)
                .map_err(|e| format!("filter: {e}"))?;
            let root = uia
                .ElementFromHandleBuildCache(hwnd, &cache)
                .map_err(|e| format!("root: {e}"))?;
            let root_pid = root.CachedProcessId().unwrap_or(0) as u32;
            let root_pwd = root.CachedIsPassword().map(|b| b.as_bool()).unwrap_or(true);
            let root_enabled = root.CachedIsEnabled().map(|b| b.as_bool()).unwrap_or(false);
            if root_pid == self_pid || root_pwd || !root_enabled {
                return Err("root blocked or disabled".into());
            }
            (uia, cache, root)
        };

        Ok(Self {
            hwnd,
            anchor,
            owner_pid,
            self_pid,
            win_rect,
            window_token,
            uia,
            cache,
            root,
            items: Vec::with_capacity(MAX_CONTROLS),
            seen_ids: HashSet::with_capacity(MAX_CONTROLS),
            target_id: None,
            visited: 0,
            started: Instant::now(),
        })
    }

    pub fn is_active(&self) -> bool {
        // SAFETY: Win32 foreground/anchor window verification including cloaked check.
        unsafe {
            let fg = GetForegroundWindow();
            let visible = match self.anchor {
                Some(pt) => {
                    let hit = WindowFromPoint(pt);
                    !fg.0.is_null()
                        && fg != self.hwnd
                        && !hit.0.is_null()
                        && GetAncestor(hit, GA_ROOT) == self.hwnd
                }
                None => fg == self.hwnd,
            };
            !self.hwnd.0.is_null()
                && visible
                && pid_of(self.hwnd) == self.owner_pid
                && window_eligible(self.hwnd)
        }
    }

    fn point_in_owner(&self, x: i32, y: i32) -> bool {
        if x < self.win_rect.left
            || x >= self.win_rect.right
            || y < self.win_rect.top
            || y >= self.win_rect.bottom
        {
            return false;
        }
        // SAFETY: WindowFromPoint + pid/root-ancestor check allows UWP child CoreWindows (e.g. Calculator)
        // while rejecting pixels covered by another app's window.
        let hit = unsafe { WindowFromPoint(POINT { x, y }) };
        !hit.0.is_null()
            && (pid_of(hit) == self.owner_pid || unsafe { GetAncestor(hit, GA_ROOT) } == self.hwnd)
    }

    fn has_toggle(el: &IUIAutomationElement) -> bool {
        // SAFETY: UIA pattern availability query on live element.
        unsafe {
            el.GetCurrentPatternAs::<IUIAutomationTogglePattern>(UIA_TogglePatternId)
                .is_ok()
        }
    }

    fn can_activate_role(el: &IUIAutomationElement, role: &str) -> bool {
        if !should_activate(role) {
            return false;
        }
        // SAFETY: UIA pattern checks on live element.
        unsafe {
            if el
                .GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId)
                .is_ok()
                || el
                    .GetCurrentPatternAs::<IUIAutomationTogglePattern>(UIA_TogglePatternId)
                    .is_ok()
                || el
                    .GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(
                        UIA_SelectionItemPatternId,
                    )
                    .is_ok()
                || el
                    .GetCurrentPatternAs::<IUIAutomationExpandCollapsePattern>(
                        UIA_ExpandCollapsePatternId,
                    )
                    .is_ok()
            {
                return true;
            }
            if let Ok(p) = el.GetCurrentPatternAs::<IUIAutomationLegacyIAccessiblePattern>(
                UIA_LegacyIAccessiblePatternId,
            ) {
                return p.CurrentDefaultAction().is_ok_and(|a| !a.is_empty());
            }
            false
        }
    }

    fn read_control(&self, el: &IUIAutomationElement) -> Option<(i32, ControlInfo)> {
        // SAFETY: reading cached properties populated by ElementFromHandleBuildCache.
        unsafe {
            let pid = el.CachedProcessId().unwrap_or(0) as u32;
            let enabled = el.CachedIsEnabled().map(|b| b.as_bool()).unwrap_or(false);
            let password = el.CachedIsPassword().map(|b| b.as_bool()).unwrap_or(true);
            let ctype = el.CachedControlType().map(|c| c.0).unwrap_or(0);
            if pid == 0 || pid == self.self_pid || !enabled || password {
                return None;
            }
            let r = el.CachedBoundingRectangle().ok()?;
            let w = (r.right - r.left) as f64;
            let h = (r.bottom - r.top) as f64;
            if w < 1.0 || h < 1.0 {
                return None;
            }
            let cx = (r.left as f64 + w / 2.0).floor() as i32;
            let cy = (r.top as f64 + h / 2.0).floor() as i32;
            if !self.point_in_owner(cx, cy) {
                return None;
            }
            let is_button_or_split =
                ctype == crate::protocol::control_type::BUTTON
                    || ctype == crate::protocol::control_type::SPLIT_BUTTON;
            let toggle = is_button_or_split && Self::has_toggle(el);
            let role = role_name(ctype, toggle)?;
            let raw_name = el.CachedName().map(|s| s.to_string()).unwrap_or_default();
            let trimmed = raw_name.trim();
            if trimmed.is_empty() || trimmed.chars().count() > 96 {
                return None;
            }
            let id = control_identity(
                pid,
                ctype,
                role,
                &el.CachedAutomationId()
                    .map(|s| s.to_string())
                    .unwrap_or_default(),
                trimmed,
                [
                    r.left as i64,
                    r.top as i64,
                    (r.right - r.left) as i64,
                    (r.bottom - r.top) as i64,
                ],
            );
            Some((
                ctype,
                ControlInfo {
                    id,
                    role: role.to_string(),
                    name: trimmed.to_string(),
                    x: r.left as f64,
                    y: r.top as f64,
                    width: w,
                    height: h,
                },
            ))
        }
    }

    fn visit(
        &mut self,
        el: &IUIAutomationElement,
        under_password: bool,
        depth: usize,
        collect_all: bool,
    ) {
        if depth >= MAX_DEPTH
            || self.visited >= MAX_NODES
            || self.started.elapsed() >= WALK_BUDGET
            || (collect_all && self.items.len() >= MAX_CONTROLS)
        {
            return;
        }
        self.visited += 1;
        // SAFETY: inspecting cached subtree element.
        let (pid, enabled, password, ctype) = unsafe {
            (
                el.CachedProcessId().unwrap_or(0) as u32,
                el.CachedIsEnabled().map(|b| b.as_bool()).unwrap_or(false),
                el.CachedIsPassword().map(|b| b.as_bool()).unwrap_or(true),
                el.CachedControlType().map(|c| c.0).unwrap_or(0),
            )
        };
        if pid == 0 || pid == self.self_pid || !enabled || password || under_password {
            return;
        }
        if depth > 0 {
            if let Some((_, info)) = self.read_control(el) {
                if (collect_all || !self.seen_ids.contains(&info.id))
                    && self.seen_ids.insert(info.id.clone())
                {
                    self.items.push(CachedItem {
                        element: el.clone(),
                        info,
                    });
                    if collect_all && self.items.len() >= MAX_CONTROLS {
                        return;
                    }
                }
            }
        }
        if is_field(ctype) {
            return;
        }
        // SAFETY: cached children from single COM IPC walk.
        if let Ok(children) = unsafe { el.GetCachedChildren() } {
            let len = unsafe { children.Length() }.unwrap_or(0);
            for i in 0..len {
                if self.visited >= MAX_NODES
                    || self.started.elapsed() >= WALK_BUDGET
                    || (collect_all && self.items.len() >= MAX_CONTROLS)
                {
                    break;
                }
                if let Ok(child) = unsafe { children.GetElement(i) } {
                    self.visit(&child, under_password || password, depth + 1, collect_all);
                }
            }
        }
    }

    pub fn walk(&mut self) -> Response {
        let root = self.root.clone();
        self.visit(&root, false, 0, true);
        Response {
            window: self.window_token.clone(),
            controls: self.items.iter().map(|it| it.info.clone()).collect(),
        }
    }

    /// Window token + frame rectangle + focused child control box (opaque ID only).
    pub fn focus_info(&self) -> FocusResponse {
        let fw = (self.win_rect.right - self.win_rect.left) as f64;
        let fh = (self.win_rect.bottom - self.win_rect.top) as f64;
        let frame = (fw >= 1.0 && fh >= 1.0).then_some(PlaceInfo {
            id: None,
            x: self.win_rect.left as f64,
            y: self.win_rect.top as f64,
            width: fw,
            height: fh,
        });
        // SAFETY: query UIA focused element using initialized COM + cache request.
        let field = unsafe {
            self.uia
                .GetFocusedElementBuildCache(&self.cache)
                .ok()
                .and_then(|focused| {
                    let pid = focused.CachedProcessId().unwrap_or(0) as u32;
                    let enabled = focused.CachedIsEnabled().map(|b| b.as_bool()).unwrap_or(false);
                    if pid == 0 || pid == self.self_pid || !enabled {
                        return None;
                    }
                    let r = focused.CachedBoundingRectangle().ok()?;
                    let w = (r.right - r.left) as f64;
                    let h = (r.bottom - r.top) as f64;
                    if w < 1.0
                        || h < 1.0
                        || (r.left == self.win_rect.left
                            && r.top == self.win_rect.top
                            && r.right == self.win_rect.right
                            && r.bottom == self.win_rect.bottom)
                    {
                        return None;
                    }
                    let ctype = focused.CachedControlType().map(|c| c.0).unwrap_or(0);
                    let auto_id = focused
                        .CachedAutomationId()
                        .map(|s| s.to_string())
                        .unwrap_or_default();
                    let name = focused
                        .CachedName()
                        .map(|s| s.to_string())
                        .unwrap_or_default();
                    let id = control_identity(
                        pid,
                        ctype,
                        "focus",
                        &auto_id,
                        name.trim(),
                        [r.left as i64, r.top as i64, w as i64, h as i64],
                    );
                    Some(PlaceInfo {
                        id: Some(id),
                        x: r.left as f64,
                        y: r.top as f64,
                        width: w,
                        height: h,
                    })
                })
        };
        FocusResponse {
            window: self.window_token.clone(),
            frame,
            field,
        }
    }

    pub fn probe(&mut self, x: i32, y: i32, require_pressable: bool) -> Response {
        if !self.point_in_owner(x, y) {
            return Response {
                window: self.window_token.clone(),
                controls: Vec::new(),
            };
        }
        let root = self.root.clone();
        self.visit(&root, false, 0, false);
        let px = x as f64;
        let py = y as f64;
        let best = self
            .items
            .iter()
            .filter(|it| {
                px >= it.info.x
                    && py >= it.info.y
                    && px < it.info.x + it.info.width
                    && py < it.info.y + it.info.height
                    && (!require_pressable || Self::can_activate_role(&it.element, &it.info.role))
            })
            .min_by(|a, b| {
                let area_a = a.info.width * a.info.height;
                let area_b = b.info.width * b.info.height;
                area_a.total_cmp(&area_b)
            });

        if let Some(hit) = best {
            self.target_id = Some(hit.info.id.clone());
            return Response {
                window: self.window_token.clone(),
                controls: vec![hit.info.clone()],
            };
        }
        Response {
            window: self.window_token.clone(),
            controls: Vec::new(),
        }
    }

    pub fn press(&mut self) -> bool {
        let Some(target_id) = self.target_id.clone() else {
            return false;
        };
        if !self.is_active() {
            return false;
        }
        // SAFETY: foreground HWND already verified as owned by `self.owner_pid`.
        let Ok(root) = (unsafe { self.uia.ElementFromHandleBuildCache(self.hwnd, &self.cache) }) else {
            return false;
        };
        self.items.clear();
        self.seen_ids.clear();
        self.visited = 0;
        self.started = Instant::now();
        self.visit(&root, false, 0, false);
        let Some(hit) = self.items.iter().find(|it| it.info.id == target_id) else {
            return false;
        };
        let fresh = &hit.element;
        let role = hit.info.role.as_str();
        // SAFETY: invoke matching UIA pattern cleanly on the verified live control.
        unsafe {
            match role {
                "switch" | "checkbox" => {
                    if let Ok(p) =
                        fresh.GetCurrentPatternAs::<IUIAutomationTogglePattern>(UIA_TogglePatternId)
                    {
                        return p.Toggle().is_ok();
                    }
                }
                "tab" | "radio" => {
                    if let Ok(p) = fresh.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(
                        UIA_SelectionItemPatternId,
                    ) {
                        return p.Select().is_ok();
                    }
                }
                _ => {}
            }
            if let Ok(p) =
                fresh.GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId)
            {
                return p.Invoke().is_ok();
            }
            if let Ok(p) = fresh
                .GetCurrentPatternAs::<IUIAutomationExpandCollapsePattern>(UIA_ExpandCollapsePatternId)
            {
                return p.Expand().is_ok();
            }
            if let Ok(p) = fresh.GetCurrentPatternAs::<IUIAutomationLegacyIAccessiblePattern>(
                UIA_LegacyIAccessiblePatternId,
            ) {
                if p.CurrentDefaultAction().is_ok_and(|a| !a.is_empty()) {
                    return p.DoDefaultAction().is_ok();
                }
            }
            false
        }
    }

    /// Directly set text on the focused non-password UIA ValuePattern control (no clipboard or SendInput).
    pub fn set_focused_value(&self, value: &str) -> bool {
        if !self.is_active() {
            return false;
        }
        // SAFETY: resolve active thread focus HWND via GetGUIThreadInfo and verify ownership before SetValue.
        unsafe {
            let thread = GetWindowThreadProcessId(self.hwnd, None);
            let mut gui = GUITHREADINFO {
                cbSize: size_of::<GUITHREADINFO>() as u32,
                ..Default::default()
            };
            let focus_hwnd =
                if GetGUIThreadInfo(thread, &mut gui).is_ok() && !gui.hwndFocus.0.is_null() {
                    gui.hwndFocus
                } else {
                    self.hwnd
                };
            if focus_hwnd.0.is_null()
                || (pid_of(focus_hwnd) != self.owner_pid
                    && GetAncestor(focus_hwnd, GA_ROOT) != self.hwnd)
            {
                return false;
            }
            let Ok(focused) = self.uia.ElementFromHandleBuildCache(focus_hwnd, &self.cache) else {
                return false;
            };
            let pid = focused.CachedProcessId().unwrap_or(0) as u32;
            let password = focused.CachedIsPassword().map(|b| b.as_bool()).unwrap_or(true);
            let enabled = focused.CachedIsEnabled().map(|b| b.as_bool()).unwrap_or(false);
            let ctype = focused.CachedControlType().map(|c| c.0).unwrap_or(0);
            if pid == 0 || pid == self.self_pid || password || !enabled || !is_field(ctype) {
                return false;
            }
            let Ok(pattern) =
                focused.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId)
            else {
                return false;
            };
            if pattern.CurrentIsReadOnly().map(|b| b.as_bool()).unwrap_or(true) {
                return false;
            }
            pattern.SetValue(&BSTR::from(value)).is_ok()
        }
    }

    /// Send click messages directly to window under `(x, y)` without moving physical cursor.
    pub fn bg_click(&self, x: i32, y: i32) -> bool {
        if !self.point_in_owner(x, y) {
            return false;
        }
        // SAFETY: WindowFromPoint + ownership checked; PostMessageW delivers client click coordinates.
        unsafe {
            let hit = WindowFromPoint(POINT { x, y });
            if hit.0.is_null()
                || (pid_of(hit) != self.owner_pid && GetAncestor(hit, GA_ROOT) != self.hwnd)
            {
                return false;
            }
            let mut client = POINT { x, y };
            if !ScreenToClient(hit, &mut client).as_bool() {
                return false;
            }
            let lparam = ((client.y & 0xffff) as isize) << 16 | ((client.x & 0xffff) as isize);
            PostMessageW(Some(hit), WM_LBUTTONDOWN, WPARAM(1), LPARAM(lparam)).is_ok()
                && PostMessageW(Some(hit), WM_LBUTTONUP, WPARAM(0), LPARAM(lparam)).is_ok()
        }
    }

    /// Post WM_CHAR directly to the target window's focus control without touching keyboard/clipboard.
    pub fn bg_text(&self, text: &str) -> bool {
        if !self.is_active() {
            return false;
        }
        // SAFETY: find active thread's focus/caret window verified under `self.hwnd`.
        unsafe {
            let thread = GetWindowThreadProcessId(self.hwnd, None);
            let mut gui = GUITHREADINFO {
                cbSize: size_of::<GUITHREADINFO>() as u32,
                ..Default::default()
            };
            let target = if GetGUIThreadInfo(thread, &mut gui).is_ok() && !gui.hwndFocus.0.is_null()
            {
                gui.hwndFocus
            } else {
                self.hwnd
            };
            if target.0.is_null()
                || (pid_of(target) != self.owner_pid && GetAncestor(target, GA_ROOT) != self.hwnd)
            {
                return false;
            }
            for unit in text.encode_utf16() {
                if PostMessageW(Some(target), WM_CHAR, WPARAM(unit as usize), LPARAM(0)).is_err() {
                    return false;
                }
            }
            true
        }
    }
}
