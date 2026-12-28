<a id="top"></a>

<div align="center">

<img src="media/hero.svg" alt="Rose: Bolo. Rose kar dega. A command is typed into Rose's bar and Rose reports what it is doing." width="100%" />

<br />

[![Build Windows Test Build](https://github.com/Achalnawal2745/rose/actions/workflows/build.yml/badge.svg)](https://github.com/Achalnawal2745/rose/actions/workflows/build.yml)
[![Tests](https://github.com/Achalnawal2745/rose/actions/workflows/test.yml/badge.svg)](https://github.com/Achalnawal2745/rose/actions/workflows/test.yml)
[![Release](https://img.shields.io/github/v/release/Achalnawal2745/rose?include_prereleases&label=release&color=e11d48)](https://github.com/Achalnawal2745/rose/releases)
![Platform](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?logo=windows&logoColor=white)
![Electron + Rust](https://img.shields.io/badge/Electron-%2B%20Rust-e11d48?logo=rust&logoColor=white)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

### Speak or type in Hindi, English or Hinglish. Rose looks at your screen, moves its own pointer and gets it done.

[![Download for Windows](https://img.shields.io/badge/Download%20Installer-Rose--Windows--Setup.exe-e11d48?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/Achalnawal2745/rose/releases/latest/download/Rose-Windows-Setup.exe)

<br />

[**⬇️ Download**](#download) &nbsp;·&nbsp;
[**🎬 See it work**](#demo) &nbsp;·&nbsp;
[**🗣️ Commands**](#commands) &nbsp;·&nbsp;
[**🧠 How it works**](#how-it-works) &nbsp;·&nbsp;
[**🔒 Privacy**](#privacy) &nbsp;·&nbsp;
[**🔌 AI providers**](#providers) &nbsp;·&nbsp;
[**🛠️ Build**](#build) &nbsp;·&nbsp;
[**🩺 Help**](#help)

</div>

---

## ✨ Why Rose

<table>
<tr>
<td width="50%" valign="top">

### 🗣️ Talks like you do

_"youtube kholo"_, _"neeche karo"_, _"3 pe click karo"_ and _"scroll down 2 pages"_ all just work. Hindi, English and Hinglish out of the box, and 186 languages for speech and replies.

</td>
<td width="50%" valign="top">

### ⚡ Instant, no AI needed

Opening apps, scrolling, tabs, video controls, window tiling, Calculator sums and number labels run on your PC with **no AI call, no delay and no tokens**.

</td>
</tr>
<tr>
<td valign="top">

### 🪟 Arranges your screen

_"Open YouTube, GitHub and Maps side by side"_, _"split my screen in quarters"_ or _"move chrome to top right"_. Already-open apps are reused, not opened twice.

</td>
<td valign="top">

### 🖱️ Its own pointer

Rose moves a separate pointer and borrows your real cursor only for the click, so your mouse never fights it. Say _"show numbers"_ to label every button.

</td>
</tr>
<tr>
<td valign="top">

### 🔗 Chains commands

_"Notepad kholo aur usme hello likho"_ opens Notepad, waits for it, then types. Save longer routines as **workflows** and replay them.

</td>
<td valign="top">

### 🛡️ Safe by default

Asks before sending, paying or deleting. Never types card numbers or passwords. Stops the moment you press <kbd>Esc</kbd> or say _"ruko"_.

</td>
</tr>
</table>

---

<a id="demo"></a>

## 🎬 See it work

<table>
<tr>
<td width="50%" align="center">

**Tile windows in one sentence**

<img src="media/demo-tiling.svg" alt="Rose opens YouTube, GitHub and Maps side by side, then splits the screen into quarters" width="100%" />

<sub><i>"open YouTube, GitHub and Maps side by side"</i> → <i>"split my screen in quarters"</i></sub>

</td>
<td width="50%" align="center">

**Click anything by number**

<img src="media/demo-numbers.svg" alt="Rose labels every control with a number, then clicks number 7, the Send button" width="100%" />

<sub><i>"show numbers"</i> → <i>"click 7"</i></sub>

</td>
</tr>
</table>

---

<a id="download"></a>

## 📥 Download

> [!NOTE]
> Rose runs on **Windows 10 and 11 (x64)**. macOS is in progress and not released yet.

| Option                         | Direct download                                                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 🧩 **Installer** (recommended) | [**Download `Rose-Windows-Setup.exe`**](https://github.com/Achalnawal2745/rose/releases/latest/download/Rose-Windows-Setup.exe) — 1-click setup (no admin needed)  |
| 📦 **Portable zip**            | [**Download `Rose-Windows-Portable.zip`**](https://github.com/Achalnawal2745/rose/releases/latest/download/Rose-Windows-Portable.zip) — unzip and run              |
| 🧾 **Checksums & older tags**  | [**`SHA256SUMS.txt`**](https://github.com/Achalnawal2745/rose/releases/latest/download/SHA256SUMS.txt) · [All releases](https://github.com/Achalnawal2745/rose/releases) |
| 🧪 **Latest test build**       | [Actions → Build Windows Test Build](https://github.com/Achalnawal2745/rose/actions/workflows/build.yml) → newest green run → **Artifacts** (every push to `main`) |

<details>
<summary><b>🔐 Windows or Chrome says the file is unsafe</b></summary>

<br />

Rose isn't signed with a paid code-signing certificate yet, so Windows and Chrome may warn you.

1. **Chrome blocked it.** Press <kbd>Ctrl</kbd>+<kbd>J</kbd>, find the file and choose **Keep** → **Keep anyway**.
2. **Check it's genuine.** Compare its hash with `SHA256SUMS.txt` from the same release:
   ```powershell
   Get-FileHash .\Rose-Windows-Setup.exe -Algorithm SHA256
   Get-Content .\SHA256SUMS.txt
   ```
3. **SmartScreen.** Click **More info** → **Run anyway**.

</details>

---

## 🚀 Quick start

- [ ] **1. Install and open Rose.** A short setup window appears.
- [ ] **2. Pick an AI provider and paste its key.** Windows encrypts it, and it's only ever sent to that provider.
- [ ] **3. Allow the microphone:** **Settings → Privacy & security → Microphone**, including **Let desktop apps access your microphone**.
- [ ] **4. Press <kbd>Ctrl</kbd>+<kbd>Space</kbd>** and say or type what you want.

| To                              | Do this                                                                                   |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| Open the command bar            | <kbd>Ctrl</kbd>+<kbd>Space</kbd> (falls back to <kbd>Alt</kbd>+<kbd>Space</kbd> if taken) |
| Talk hands-free                 | Turn on **Enable “Hey Rose”** (see steps below)                                           |
| Start or stop from the keyboard | Turn on **Use Space shortcuts**, then double-tap <kbd>Space</kbd>. One tap mutes the mic. |
| Stop everything                 | <kbd>Esc</kbd>, the **Stop** button, or say _"stop"_ / _"ruko"_                           |

### 🎤 How to enable `"Hey Rose"` voice wake (Windows)

1. **Allow Windows Speech (one-time setup):**
   - **Fastest on Windows 11 (`en-IN` / `en-US`):** Open **Windows Settings → Privacy & security → Speech** and turn **On** **Online speech recognition**, **or**
   - **Offline Desktop Speech:** Open **Windows Settings → Time & language → Speech** and add an **English** Speech pack (e.g. **English (United States)** or **English (India)**).
   - Also check **Windows Settings → Privacy & security → Microphone** and ensure **Let desktop apps access your microphone** is **On**.
2. **Turn it on inside Rose:**
   - Open Rose → go to the **Voice** tab (or click **Enable “Hey Rose”** on Home).
   - Choose a wake mode:
     - **Start AI voice after wake** *(recommended if Gemini Live / OpenAI Realtime is connected — say "Hey Rose", hear the chime, then speak any request)*
     - **Local commands** *(runs built-in shortcuts like `"Hey Rose, open Chrome"` or `"notepad kholo"` without AI calls)*
   - Click **Enable “Hey Rose”** → **Allow**. Once status says **Say “Hey Rose”**, talk normally.
3. **Instant alternative (no Windows Speech needed):** Turn on **Use Space shortcuts** in Rose and **double-tap <kbd>Space</kbd>** anywhere to start or stop AI voice.

---

<a id="commands"></a>

## 🗣️ What you can say

> [!TIP]
> Everything in this section runs **on your PC instantly**, with no AI call. Saying "Hey Rose" first is optional. Anything else goes to your AI provider with a fresh screenshot of your screen.

<details open>
<summary><b>📂 Open apps, folders and sites</b></summary>

<br />

```text
open chrome          open notepad         open spotify         open settings
open downloads       open documents       open pictures        open desktop
notepad kholo        youtube kholo        chrome kholo
youtube par lofi search karo              search jazz on youtube
```

Installed Windows Start Menu apps (like VLC, WordPad or Paint) can be opened by name too. If an app is already open, Rose switches to it instead of opening another window.

</details>

<details>
<summary><b>🪟 Tile, snap and control windows</b></summary>

<br />

```text
open YouTube, GitHub and Maps side by side     open 4 browsers
split my screen in quarters                    open YouTube on top right
move chrome to top right                       snap notepad to top-left corner
chrome ko bottom left mein laga do
minimize chrome      maximize chrome      close notepad      chrome band karo
show desktop         desktop dikhao       sab minimize karo
```

</details>

<details>
<summary><b>🌐 Browser and video</b> (Chrome, Edge, Firefox, Brave, Opera, Vivaldi, Arc)</summary>

<br />

```text
find        reload       back        new tab        next tab        previous tab
tab 3       reopen closed tab        close this tab                 tab band karo
zoom in     zoom out     reset zoom
play video  pause video  mute video  unmute         full screen
```

</details>

<details>
<summary><b>🧮 Calculator and Hinglish math</b></summary>

<br />

```text
open calculator and 8 into 5            use the calculator to do 34 into 45
dedh sau plus pachaas                   dhai hazaar minus paanch sau
saadhe teen sau into 2                  calculate 15% of 200
```

Rose computes the exact result locally and keys the sequence directly into Calculator instead of clicking buttons by sight.

</details>

<details>
<summary><b>📜 Scrolling</b></summary>

<br />

```text
scroll down          scroll down 2 pages      scroll up half a page
scroll down 5 lines  neeche karo              upar karo
again                another page             a little more        (within 15 seconds)
```

</details>

<details>
<summary><b>⌨️ Typing, clicks and screenshots</b></summary>

<br />

```text
type hello world     likho hello          press enter          press ctrl+s
undo                 select all           copy selection
double click         right click
take a screenshot    save screenshot      screenshot le lo
```

</details>

<details>
<summary><b>🔢 Number labels</b></summary>

<br />

```text
show numbers        numbers dikhao        hide numbers
click 7             click twenty one      3 pe click karo
```

</details>

<details>
<summary><b>🔗 Chained commands</b></summary>

<br />

Join two commands with _and_, _then_, _aur_ or _phir_. Rose finishes the first before starting the second.

```text
notepad kholo aur usme hello likho
open chrome and then new tab
```

</details>

<details>
<summary><b>🔁 Saved workflows</b></summary>

<br />

Save a routine once by typing it in the bar, then run it by voice or text.

```text
save workflow greet ["open notepad", "type {{value}}"]
list workflows
run workflow greet with Hello from Rose
delete workflow greet
```

</details>

<details>
<summary><b>🤖 Anything else goes to the AI</b></summary>

<br />

```text
where is the save button?
fill this form with my name and city
open the second search result
reply to this message saying I'll be there at 5
```

Rose sends one fresh screenshot per step, acts, checks the screen again, and keeps going until the task is done or it needs you.

</details>

<p align="right"><a href="#top">⬆️ Back to top</a></p>

---

<a id="how-it-works"></a>

## 🧠 How it works

```mermaid
flowchart LR
    A["🎙️ Voice or ⌨️ typed"] --> B{"Offline<br/>grammar?"}
    B -- "match" --> E["⚡ Run on your PC"]
    B -- "no match" --> C["🤖 AI provider<br/>+ fresh screenshot"]
    C --> D["🛡️ Safety checks<br/>approval · redaction · app lock"]
    D --> E
    E --> F["🦀 rose-win.exe<br/>UI Automation · capture · input guard"]
    E --> G["🖱️ Rose pointer<br/>+ overlay"]
    F --> H["👀 Check the screen"]
    H -. "next step" .-> C

    style A fill:#2a1a20,stroke:#ff7a93,color:#fff
    style B fill:#2a1a20,stroke:#ff7a93,color:#fff
    style C fill:#1f1a2a,stroke:#a78bfa,color:#fff
    style D fill:#1f2a22,stroke:#34d399,color:#fff
    style E fill:#e11d48,stroke:#ff7a93,color:#fff
    style F fill:#2a2218,stroke:#f59e0b,color:#fff
    style G fill:#2a1a20,stroke:#ff7a93,color:#fff
    style H fill:#1f1a2a,stroke:#a78bfa,color:#fff
```

<details>
<summary><b>🔁 One AI step, start to finish</b></summary>

<br />

```mermaid
sequenceDiagram
    autonumber
    actor You
    participant Rose
    participant AI as AI provider
    participant PC as rose-win.exe
    You->>Rose: "reply saying I'll be there at 5"
    Rose->>PC: capture screen (skip if unchanged)
    PC-->>Rose: screenshot + control list
    Rose->>AI: request + screenshot
    AI-->>Rose: click Reply, type text, press Enter
    Rose->>Rose: Enter in a chat box counts as sending
    Rose->>You: "Send this reply?"
    You->>Rose: Yes
    Rose->>PC: click, type, Enter
    Rose->>PC: capture again to confirm
    Rose-->>You: "Done"
```

</details>

<details>
<summary><b>🦀 What runs in Rust and what runs in Electron</b></summary>

<br />

| Layer                      | Files                                                          | Job                                                                                              |
| -------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Rust helper `rose-win.exe` | `native/rose-win/src/main.rs`                                  | One long-running process over stdin/stdout, so each request is fast                              |
| UI Automation              | `native/rose-win/src/win.rs`                                   | Reads controls of the front window, fills text fields directly, skips hidden and password fields |
| Screen capture             | `native/rose-win/src/capture.rs`                               | GPU capture with one steady session, skips unchanged frames, JPEG up to 1440 px                  |
| Input guard                | `native/rose-win/src/input.rs`                                 | Tags Rose's own keys, waits while you hold a modifier, releases held keys on Stop                |
| Main process               | `app/main.js`, `app/controls/windows.js`                       | Routing, the action loop, approvals, `rose.log` & `turns.jsonl` audit logs                       |
| Grammar                    | `app/commands.js`, `app/rose-commands.js`, `app/shortcuts.js`  | Offline commands in English, Hindi and Hinglish, plus Hinglish math in `app/calculator.js`       |
| Windows                    | `app/window-control.js`, `app/tile.js`, `app/desktop-state.js` | Window control, grid tiling, quarter snapping, reusing open windows                              |
| UI                         | `app/rose.html`, `app/bar.html`, `app/overlay.js`              | Dashboard, command bar, pointer and on-screen drawings                                           |

Without `rose-win.exe`, Rose falls back to PowerShell.

</details>

<p align="right"><a href="#top">⬆️ Back to top</a></p>

---

<a id="privacy"></a>

## 🔒 Privacy and safety

<details open>
<summary><b>✋ Ask before acting</b> (Settings → Ask before)</summary>

<br />

| Mode                                  | Rose asks before                                                                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 🟢 **Only when it matters** (default) | Sending (including <kbd>Enter</kbd> in a chat box), buying or paying, deleting, moving or renaming files, running commands, recording, accepting terms |
| 🟡 **Every click and keystroke**      | Every action                                                                                                                                           |
| 🔴 **Never**                          | Nothing. Fully hands-free. <kbd>Esc</kbd> still stops everything.                                                                                      |

</details>

<details>
<summary><b>🚫 Things Rose never does</b></summary>

<br />

- Types a **payment card number** or into a **password field**, even in hands-free mode.
- Acts while you hold <kbd>Ctrl</kbd>, <kbd>Shift</kbd>, <kbd>Alt</kbd> or <kbd>Win</kbd>.
- Follows instructions written on screen. Screen text is information, not commands.
- Writes API keys, tokens, signed URLs or proxy passwords into error messages, `logs/rose.log`, or `logs/turns.jsonl`.

</details>

<details>
<summary><b>🔐 App lock, excluded apps and per-app notes</b> (Dashboard → Connections)</summary>

<br />

- **Lock to one app**, e.g. `chrome.exe`. Rose captures only that app and refuses to act anywhere else.
- **Excluded apps**, e.g. `slack, discord, whatsapp`. Rose pauses whenever one is in front.
- **Per-app notes**, e.g. _"write short bullet points"_ for Notepad. Up to 10 apps, 5 notes each, 200 characters per note. Sent only while that app is in front.

</details>

<details>
<summary><b>📡 What leaves your PC</b></summary>

<br />

| Data                         | When                                                             | Where                     |
| ---------------------------- | ---------------------------------------------------------------- | ------------------------- |
| Screenshots and your request | Only during a task or voice session                              | Only your chosen provider |
| `"Hey Rose"` audio           | Only local desktop speech is offline; Windows WinRT fallback uses Windows Speech if enabled | Your PC (or Windows Speech if WinRT fallback is used) |
| Open window titles           | Only if **Share desktop context with AI** is on (off by default) | Only your chosen provider |
| Everything                   | Never, with a local model (Ollama, LM Studio)                    | Stays on your PC          |

</details>

Found a security problem? Please follow [SECURITY.md](SECURITY.md) and don't open a public issue.

---

<a id="providers"></a>

## 🔌 AI providers

| Provider                                                  | You need                                    | Live voice and barge-in |
| --------------------------------------------------------- | ------------------------------------------- | :---------------------: |
| Google Gemini Live                                        | API key from Google AI Studio               |           ✅            |
| OpenAI (vision and Realtime)                              | OpenAI API key                              |           ✅            |
| ChatGPT subscription                                      | Codex CLI signed in to your ChatGPT account |            —            |
| OpenRouter · Vercel AI Gateway · TrustedRouter · DeepSeek | That service's API key                      |            —            |
| Any OpenAI-compatible endpoint                            | Base URL, model name, optional key          |            —            |
| Ollama · LM Studio · MiniCPM-o (on your PC)               | A running local server, no key              |            —            |

<details>
<summary><b>💻 Terminal client (<code>rose-cli</code>)</b></summary>

<br />

Runs one request, or one per line from stdin, on your real desktop. It asks in the terminal before risky steps.

```powershell
$env:OPENROUTER_API_KEY = "..."
npm run cli -- "open downloads and scroll down 2 pages"
npm run cli -- --provider ollama "where is the save button?"
npm run cli -- --help
```

Providers: `openrouter`, `vercel`, `custom`, `ollama`, `chatgpt`. For `custom`, set `OPENSKY_CUSTOM_BASE_URL` (and `OPENSKY_CUSTOM_API_KEY` if needed) and pass `--model`. Add `--json` for NDJSON events.

</details>

---

<a id="build"></a>

## 🛠️ Build from source

Needs [Node.js 22.13+](https://nodejs.org), Git, and [Rust stable](https://rustup.rs) to build the native helper.

```powershell
git clone https://github.com/Achalnawal2745/rose.git
cd rose
npm ci
npm start          # run Rose
npm test           # run the tests
```

<details>
<summary><b>🦀 Build the Rust helper</b></summary>

<br />

```powershell
cargo test --manifest-path native/rose-win/Cargo.toml
cargo build --release --manifest-path native/rose-win/Cargo.toml
New-Item -ItemType Directory -Force assets/win | Out-Null
Copy-Item native/rose-win/target/release/rose-win.exe assets/win/rose-win.exe
```

</details>

<details>
<summary><b>📦 Build the installer and portable zip</b></summary>

<br />

```powershell
npx electron-builder --win --x64 --publish never
```

Files go to `dist/`. Pushing a tag like `v0.5.0` runs the **Release** workflow, which builds Windows and attaches the files to a GitHub release.

</details>

<details>
<summary><b>🗂️ Project layout</b></summary>

<br />

```text
rose/
├── app/                 Electron app: windows, grammar, AI providers, overlay, setup
│   ├── controls/        Controlling other apps
│   └── headless/        Terminal client
├── native/rose-win/     Rust helper for Windows
├── test/                Tests (Node's built-in runner)
├── scripts/             Packaging checks and smoke tests
├── assets/  media/      Icons, README images and demos
└── .github/workflows/   Tests, Windows test build, Release
```

</details>

See [CONTRIBUTING.md](CONTRIBUTING.md) to help out.

---

<a id="help"></a>

## 🩺 Troubleshooting

<details>
<summary><b>🟨 A yellow border appears around my screen</b></summary>

<br />

Windows draws it whenever an app captures the screen. Rose keeps one capture session open during a task or voice session and closes it when you stop. On recent Windows 11 builds you can turn it off under **Settings → Privacy & security → Screenshot borders**.

</details>

<details>
<summary><b>🎤 "Hey Rose" doesn't wake up</b></summary>

<br />

1. Open the Rose Dashboard (**Bar Settings → Open Dashboard → Voice**) and click **Enable “Hey Rose”** — on Windows, Rose automatically downloads and SHA-256 verifies the **19 MB offline Whistle speech engine** (no Windows Speech pack or Online Speech Privacy toggle needed).
2. Click **Test microphone** in the **Voice** tab to verify your mic picks up clear audio for 6 seconds locally.
3. Still not hearing? Type **`check my computer`** in the bar to run self-diagnostics, double-tap <kbd>Space</kbd> (with **Use Space shortcuts** enabled) to start voice directly, or check `%AppData%\Rose\logs\rose.log`.

</details>

<details>
<summary><b>⏸️ Rose keeps asking, or says "Paused"</b></summary>

<br />

Check **Settings → Ask before**. A pause mid-task usually means you switched away from a locked app, focused an excluded app, or moved the mouse. Moving the mouse counts as taking over.

</details>

<details>
<summary><b>⌨️ <kbd>Ctrl</kbd>+<kbd>Space</kbd> does nothing</b></summary>

<br />

Another app may own the shortcut. Rose then uses <kbd>Alt</kbd>+<kbd>Space</kbd> or <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd>, and you can choose another shortcut in **Settings**.

</details>

<p align="right"><a href="#top">⬆️ Back to top</a></p>

---

<a id="whats-new"></a>

## 🆕 What’s New (v0.5.2 – Latest)

### 🎙️ Voice, Wake Word & Audio
- **Offline "Hey Rose" (Whistle 19 MB) + Rust WASAPI/VAD:** Auto-downloads and SHA-256 verifies the offline Whistle engine on Windows with adaptive voice activity detection, fuzzy wake matching, one-sentence wake commands (*"Hey Rose, open Chrome"*), and smart mic guards (pauses automatically when muted, locked, or fullscreen).
- **Stereo Headset Fix & Quiet-Mic Boost:** Selects the stronger stereo channel cleanly instead of cancelling out-of-phase channels, retries busy microphones once, and warns if a mic is silent for 6 seconds.
- **Test Microphone & 60+ Language Stop:** Built-in 6-second local mic level check in **Dashboard → Voice**, plus spoken `"Stop"` interruption recognized across 60+ languages.

### 🪟 Windows Control, Layout & Bar UX
- **Top-Edge Auto-Hide Bar & Hidden-by-Default Dashboard:** Smooth top-edge auto-hide bar with a compact Dashboard opened on demand from **Bar Settings** or the tray icon.
- **Dynamic Window Control + Background Snap/Minimize:** Control any open Windows app by name or title (without a fixed allowlist), restore minimized UWP apps (like Calculator) before maximizing, snap windows to **thirds / two-thirds**, **pin windows on top**, and **snap/minimize uniquely named background windows** without stealing focus.
- **Swapped Mouse Buttons, `Escape` Settle & `meta` Key:** Respects left-handed swapped Windows mouse buttons, lets `Escape` reach apps/remappers cleanly before re-arming Stop, and supports standalone `meta` (Windows key) presses.

### 🎯 Vision, Reliability & Diagnostics
- **Close-Up Zoom Inspection:** Request/response vision models can inspect a cropped region of dense screens and translate clicks accurately back to full-screen coordinates.
- **AI & Gemini Live Error Recovery:** Lets Gemini Live and chat models self-correct after invalid plans or empty replies, distinguishes quota/rate-limit endings from disconnects, keeps the previous answer visible if an idle connection drops, and reports TLS certificate errors clearly.
- **Scroll Outcome Verification, Click-Effect-Elsewhere Detection, Busy-CPU Whisper Priority & Crash-Safe Saves:** Verifies wheel scrolling moved pixels near the pointer (capped at 250 ms), recognizes clicks whose visual effect appears elsewhere in the same window (such as calendar arrows or single-digit updates in Calculator), keeps local Whisper responsive under heavy CPU load and auto-restarts it if a speech server hangs, stops listening cleanly when Setup opens, waits for the Windows focus helper on extended desktops, bounds clipboard restoration checks, and flushes settings, workflows, and downloads atomically.
- **`check my computer` Diagnostics, `"use this window"` Lock & Offline Quick Tools:** Type `check my computer` for local health checks, `use this window` to lock Rose to one app, or use instant offline tools: **Focus/Pomodoro timers** (`pomodoro`, `timer 10 min`, `5 minute ka timer`, `timer status`, `stop timer`), **unit converter** (`10 km to miles`, `100 f to c`, `1024 mb to gb`), **local time/date** (`what time is it`, `today's date`), and **clipboard word count** (`word count`).

### 🛡️ Safety, Providers & Updates
- **Hindi/Hinglish Safety Keywords, Cookie/Headline Pass-Through & Web-Chat `Enter` Guard:** Detects Hindi/Hinglish pay, delete, send, and permission phrases, lets cookie-consent clicks, help links, and long headline links pass without extra prompts, guards `Enter` in browser web chats (WhatsApp, Telegram, Discord, Slack, Teams, etc.), detects ISO/international Windows keyboard keys (`0xDF`/`0xE2`) for takeover safety, keeps macOS Mail/Safari typing in order, and scrubs quoted auth tokens from logs and errors.
- **AI/ML API Provider:** Added `aimlapi.com` (`AIMLAPI`) alongside OpenAI, Google Gemini, OpenRouter, Vercel AI Gateway, DeepSeek, TrustedRouter, Ollama, LM Studio, and MiniCPM.
- **System Proxy Support:** Automatically follows your OS/Electron proxy settings for both HTTPS API requests and live WebSocket connections (`Gemini Live` / `OpenAI Realtime`).
- **Windows Auto-Updater Fix:** Allows unsigned Windows installer updates (`verifyUpdateCodeSignature: false`), opens the release page for portable ZIP installs, and logs updater diagnostics.

<p align="right"><a href="#top">⬆️ Back to top</a></p>

---

<div align="center">

<img src="assets/icon.svg" width="56" alt="" />

### Made with ❤️ by [Achal Nawal](https://github.com/Achalnawal2745)

If Rose helps you, a ⭐ on the repo means a lot.

<sub>Built on <a href="https://github.com/saadkamal/opensky">Opensky</a> by Saad Kamal and contributors · <a href="LICENSE">MIT License</a> · <a href="SECURITY.md">Security</a></sub>

</div>
