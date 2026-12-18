use std::collections::BTreeSet;

use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBD_EVENT_FLAGS, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY,
    KEYEVENTF_KEYUP, MAPVK_VK_TO_VSC, MapVirtualKeyW, SendInput, VIRTUAL_KEY, VK_CONTROL, VK_LCONTROL, VK_LMENU,
    VK_LSHIFT, VK_LWIN, VK_MENU, VK_RCONTROL, VK_RMENU, VK_RSHIFT, VK_RWIN, VK_SHIFT,
};

/// Magic tag written to dwExtraInfo so Rose distinguishes its own synthetic events from physical keys.
pub const EVENT_TAG: usize = 0x524F_5345;

const MODIFIERS: [VIRTUAL_KEY; 9] = [
    VK_SHIFT,
    VK_CONTROL,
    VK_MENU,
    VK_LSHIFT,
    VK_RSHIFT,
    VK_LCONTROL,
    VK_RCONTROL,
    VK_LMENU,
    VK_RMENU,
];

const WIN_KEYS: [VIRTUAL_KEY; 2] = [VK_LWIN, VK_RWIN];

fn is_extended_vk(vk: u16) -> bool {
    matches!(vk, 0x21..=0x28 | 0x2D | 0x2E | 0x5B | 0x5C | 0x6F | 0xA3 | 0xA5)
}

fn is_down(vk: VIRTUAL_KEY) -> bool {
    // SAFETY: GetAsyncKeyState is read-only; bit 15 indicates currently held physically.
    (unsafe { GetAsyncKeyState(vk.0 as i32) } as u16 & 0x8000) != 0
}

#[derive(Default)]
pub struct HeldKeys {
    held: BTreeSet<u16>,
}

impl HeldKeys {
    #[allow(dead_code)]
    pub fn track(&mut self, vk: u16, down: bool) {
        if down {
            self.held.insert(vk);
        } else {
            self.held.remove(&vk);
        }
    }

    /// Returns true if the human is physically holding Shift/Ctrl/Alt/Win outside Rose's tracked set.
    pub fn human_holding_modifier(&self) -> bool {
        MODIFIERS
            .iter()
            .chain(WIN_KEYS.iter())
            .any(|&vk| !self.held.contains(&vk.0) && is_down(vk))
    }

    /// Release all tracked held keys plus any modifier still stuck down.
    pub fn release_all(&mut self) -> bool {
        let mut to_release: BTreeSet<u16> = self.held.iter().copied().collect();
        for &vk in MODIFIERS.iter().chain(WIN_KEYS.iter()) {
            if is_down(vk) {
                to_release.insert(vk.0);
            }
        }
        self.held.clear();
        if to_release.is_empty() {
            return false;
        }
        let inputs: Vec<INPUT> = to_release
            .into_iter()
            .map(|vk| {
                // SAFETY: MapVirtualKeyW translates VK -> scan code safely.
                let scan = unsafe { MapVirtualKeyW(vk as u32, MAPVK_VK_TO_VSC) } as u16;
                let mut flags: KEYBD_EVENT_FLAGS = KEYEVENTF_KEYUP;
                if is_extended_vk(vk) {
                    flags |= KEYEVENTF_EXTENDEDKEY;
                }
                INPUT {
                    r#type: INPUT_KEYBOARD,
                    Anonymous: INPUT_0 {
                        ki: KEYBDINPUT {
                            wVk: VIRTUAL_KEY(vk),
                            wScan: scan,
                            dwFlags: flags,
                            time: 0,
                            dwExtraInfo: EVENT_TAG,
                        },
                    },
                }
            })
            .collect();
        // SAFETY: slice points to initialized INPUT structs for SendInput.
        unsafe { SendInput(&inputs, size_of::<INPUT>() as i32) };
        true
    }
}

impl Drop for HeldKeys {
    fn drop(&mut self) {
        if !self.held.is_empty() {
            let _ = self.release_all();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tracks_held_keys_and_extended_flags() {
        let mut h = HeldKeys::default();
        h.track(VK_CONTROL.0, true);
        assert!(h.held.contains(&VK_CONTROL.0));
        h.track(VK_CONTROL.0, false);
        assert!(!h.held.contains(&VK_CONTROL.0));
        assert!(is_extended_vk(0x2E)); // VK_DELETE
        assert!(!is_extended_vk(0x41)); // 'A'
    }
}
