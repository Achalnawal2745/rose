<div align="center">

<img src="assets/icon.svg" width="104" alt="Rose logo" />

# Rose

**Bolo. Rose kar dega.**

*Hands-free desktop voice & vision assistant for **Windows** and **macOS** in **Hindi, English, and Hinglish** — powered by a persistent native **Rust (`rose-win.exe`)** Windows engine and an **Electron** overlay UI.*

[![Build Windows Test Build](https://github.com/Achalnawal2745/rose/actions/workflows/build.yml/badge.svg)](https://github.com/Achalnawal2745/rose/actions/workflows/build.yml)
[![Releases](https://img.shields.io/badge/GitHub-Releases-111111?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Achalnawal2745/rose/releases)
[![Rust + Electron](https://img.shields.io/badge/Engine-Rust%20%2B%20Electron-e11d48?style=for-the-badge&logo=rust&logoColor=white)](#-rust--electron-architecture)
[![Author](https://img.shields.io/badge/Created%20by-Achal%20Nawal-f43f5e?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Achalnawal2745)

<br />

[📥 **Download**](#-download--install) · [🗺️ **Architecture**](#-rust--electron-architecture) · [⚡ **Commands**](#-instant-offline-commands--voice-grammar) · [🔒 **Privacy & Safety**](#-privacy-app-lock-notes--safety-guard) · [🎙️ **Hey Rose & Duplex**](#️-voice-wake-word--live-duplex-barge-in) · [🎨 **Overlay**](#-visual-coaching-overlay) · [🛠️ **FAQ**](#-interactive-troubleshooting-faq) · [🧑‍💻 **Build**](#-build-from-source)

<br />

<img src="media/hero.png" alt="Rose dashboard, floating bar and custom pointer" />

</div>

---

## 📥 Download & Install

- **Latest automatic Windows test builds (every push to `main`):** Open [**Actions → Build Windows Test Build**](https://github.com/Achalnawal2745/rose/actions/workflows/build.yml), select the latest green run, and under **Artifacts** download:
  - **`Rose-Windows-Installer`** — `Rose-*-win-x64-Setup.exe` + `SHA256SUMS.txt`
  - **`Rose-Windows-Portable`** — `Rose-*-win-x64.zip` + `SHA256SUMS.txt`
- **Tagged official releases (`v*`):** Available on the [**Releases page**](https://github.com/Achalnawal2745/rose/releases) for Windows (`Setup.exe` / `.zip`) and macOS Apple Silicon (`.dmg`).

<details>
<summary><b>🔐 First Launch, Chrome "Dangerous download blocked" &amp; SHA-256 Verification (Click to expand)</b></summary>

Windows builds do not carry a commercial Authenticode certificate yet, so browsers and SmartScreen may prompt on first download/run:

1. **If Chrome blocks `Rose-Windows-Portable.zip` or `Setup.exe`:**
   - Press `Ctrl + J` (or click the `>` chevron next to the blocked download) → **Keep dangerous file** → **Keep anyway**.
   - Or download cleanly via GitHub CLI in PowerShell:
     ```powershell
     gh run download --repo Achalnawal2745/rose
     ```
2. **Verify file integrity with `SHA256SUMS.txt`:**
   ```powershell
   Get-FileHash .\Rose-0.5.0-win-x64.zip -Algorithm SHA256
   Get-Content .\SHA256SUMS.txt
   ```
3. **Windows SmartScreen:** Click **More info → Run anyway** after verifying the hash. Allow **Microphone** access under **Windows Settings → Privacy & security → Microphone** (including desktop apps).
4. **macOS:** Move **Rose** into **Applications** and grant **Microphone**, **Screen Recording**, and **Accessibility** when prompted.

</details>

---

## ✨ Highlights at a Glance

| Capability | What Rose Does | Where It Runs |
| :--- | :--- | :--- |
| **Own Virtual Pointer** | Glides Rose's pointer to targets and borrows the cursor only at click time — moving your mouse never fights you | Electron Overlay + `koffi` |
| **Persistent Native Rust Helper** | Keeps one `rose-win.exe` daemon open for instant UIA snapshots, direct `ValuePattern.SetValue`, and `PostMessageW` | Rust (`native/rose-win`) |
| **GPU Capture + Changed-Frame Skip** | Hardware `D3D11` + `WIC` JPEG capture with persistent `GraphicsCaptureSession` and SHA-256 unchanged-frame skip | Rust (`capture.rs`) |
| **Instant Offline Grammar** | Opens apps, scrolls by pages/notches, repeats (`again`, `another page`), runs browser shortcuts (`find`, `reload`, `back`) with 0 AI latency | Local JS (`shortcuts.js`) |
| **Hindi / English / Hinglish** | Understands *"youtube kholo"*, *"neeche karo"*, *"2 pe click karo"*, *"scroll down 2 pages"*, and replies naturally | Local + Cloud AI |
| **Full-Duplex Live Barge-In** | Interrupt Rose mid-sentence or mid-action simply by speaking over it or saying `"stop"` / `"ruko"` | `gemini-live-duplex-1` |
| **Private App Lock & Per-App Notes** | Lock vision + clicks to one app, exclude Slack/Discord, and attach custom AI rules per foreground app | Rust + Electron |
| **Human-Input Safety & Redaction** | Pauses if you hold `Ctrl/Shift/Alt/Win`, releases held keys on Esc/Stop, and scrubs API keys from logs & UI errors | `input.rs` + `redact.js` |

---

## 🗺️ Rust + Electron Architecture

```mermaid
flowchart LR
    U["User: Voice (Hey Rose) / Floating Bar (Ctrl+Space)"] --> G["Offline Grammar & Shortcuts (0ms)"]
    G -->|Match| E["Local Action Executor"]
    G -->|Needs Vision / Reasoning| AI["AI Provider (Gemini Live Duplex / OpenAI / Local)"]
    AI --> RED["Credential Redactor & Approval Guard"]
    RED --> E
    E --> OS["Electron Overlay + koffi SendInput (15ms Win11 pacing)"]
    E --> RW["Persistent Rust Daemon: rose-win.exe"]
    RW --> UIA["Windows UIA Tree + ValuePattern.SetValue + PostMessageW"]
    RW --> WGC["D3D11 + WIC Capture (Persistent Session + Hash Skip)"]
    RW --> PRIV["DWMWA_CLOAKED Filter + Private App Lock + Key Guard"]
```

<details>
<summary><b>🦀 Deep Dive: What Runs in Rust vs Electron (Click to expand)</b></summary>

| Layer | Files | Responsibilities |
| :--- | :--- | :--- |
| **Rust Native Helper (`rose-win.exe`)** | `native/rose-win/src/main.rs` | Persistent NDJSON stdin/stdout daemon reusing COM/DPI, D3D11, and held-key state across requests |
| **Rust UI Automation & Background Input** | `native/rose-win/src/win.rs` | Foreground UIA tree walk, SHA-256 window tokens, password filtering, `IUIAutomationValuePattern::SetValue`, `PostMessageW` (`bg_click` / `bg_text`), `DWMWA_CLOAKED` + `WS_EX_TOOLWINDOW` filtering |
| **Rust D3D11 + WIC Capture** | `native/rose-win/src/capture.rs` | Multi-monitor `EnumDisplayMonitors`, `Windows.Graphics.Capture` persistent `Stream` (`TryGetNextFrame` + `Recreate` on resize + close on Stop), unchanged-frame SHA-256 skip, WIC JPEG (`1440px` max edge) |
| **Rust Input Safety Guard** | `native/rose-win/src/input.rs` | `EVENT_TAG` synthetic tagging, `GetAsyncKeyState` modifier check, `HeldKeys::release_all()` on Stop/Esc |
| **Electron / Node Main** | `app/main.js`, `app/controls/windows.js` | Window orchestration, action loop, `matters`/`all`/`clicks`/`never` approval gate, daemon bridge & cached unchanged-frame serving, structured `logs/rose.log` |
| **Electron Overlay & UI** | `app/rose.html`, `app/overlay.js`, `app/bar.html` | Floating command bar, dark obsidian + crimson dashboard, screen annotations, and custom pointer |

</details>

---

## ⚡ Instant Offline Commands & Voice Grammar

Commands that match locally run **immediately without touching the cloud or costing tokens**.

<details>
<summary><b>🗣️ Interactive Command Cheat Sheet — English, Hinglish &amp; Shortcuts (Click to expand)</b></summary>

#### Apps & Folders
- `"open chrome"`, `"open calculator"`, `"open notepad"`, `"open vscode"`, `"open spotify"`, `"open files"`, `"open settings"`
- `"open downloads"`, `"open desktop"`, `"open documents"`, `"open pictures"`, `"open videos"`
- Hinglish: `"youtube kholo"`, `"notepad kholo"`, `"calculator kholo"`

#### Page, Notch & Repeat Scrolling
- `"scroll down 2 pages"` / `"scroll up a full page"` / `"scroll down half a page"`
- `"scroll down 4 notches"` / `"scroll up 5 lines"`
- Repeat within 15 seconds: `"again"` · `"a little more"` · `"another page"` · `"one more page"`
- Hinglish: `"neeche karo"`, `"upar karo"`, `"thoda aur neeche"`

#### Browser-Aware & Editing Shortcuts
- In browsers (`Chrome`, `Edge`, `Firefox`, `Brave`, `Arc`, `Safari`): `"find"`, `"reload"`, `"refresh"`, `"back"`, `"go back a page"`, `"new tab"`, `"next tab"`, `"previous tab"`, `"tab 3"`, `"reopen closed tab"`, `"zoom in"`, `"zoom out"`, `"reset zoom"`
- Anywhere: `"undo"`, `"select all"`, `"copy selection"`, `"double click"`, `"right click"`, `"take a screenshot"`, `"show numbers"`

</details>

---

## 🔒 Privacy App Lock, Notes & Safety Guard

Rose gives you strict OS-level control over what it can see, click, or store:

<details>
<summary><b>🛡️ Open Privacy Controls, Per-App Notes &amp; Approval Modes (Click to expand)</b></summary>

### 1. Private App Lock & Excluded Apps (**Dashboard → Connections**)
- **Lock to app (`privateApp`):** Enter e.g. `chrome.exe`. Rose captures **only** that app's window via `CreateForWindow` and refuses clicks/typing in every other window (`"Paused · Locked to chrome.exe."`).
- **Excluded apps (`excludeApps`):** Comma-separated list like `slack, discord, whatsapp`. Whenever an excluded app is in front, Rose pauses automatically (`"Paused · This app is excluded in Privacy settings."`).

### 2. Per-App Notes (`app-notes.json`)
- Save up to **10 apps × 5 notes** (200 chars/note) in **Dashboard → Connections → Private App Lock & Per-App Notes** — e.g. `notepad` → *"Write bullet points cleanly"*. Notes are sent to the AI **only when that specific app is in front**.

### 3. Approval Modes (**Settings → Ask before**)
By default on first start, Rose sets **Ask before** to **`matters`** (*Moving, sending, buying, deleting*) so risky actions pause for confirmation without slowing down normal reading/scrolling:
1. **`matters`** *(Default)* — Asks before sending, buying/paying, deleting files, terminal Enter, moving/renaming, or screen recording.
2. **`all`** — Asks before every click and keystroke.
3. **`clicks`** — Asks before clicks and text entry.
4. **`never`** — Hands-free execution without popups (press `Esc` twice anytime to stop).

### 4. Key Guard & Log Redaction
- **Win11 Paced Typing + `VkKeyScanExW`:** Spaces characters cleanly (`15ms`) and respects your active Windows keyboard layout.
- **Modifier Guard & Stuck-Key Release:** If you hold `Ctrl` / `Shift` / `Alt` / `Win`, Rose refuses automation, and pressing **Stop / Esc** calls `release_all()` in Rust so no synthetic key stays down.
- **Secret Redaction (`app/redact.js`):** Automatically masks `Bearer`/`Basic` tokens, `?key=` / `?sig=` URLs, `x-goog-api-key`, `sk-...`, `AIza...`, and `user:pass@` proxy URLs before showing error cards or saving `logs/rose.log`.

</details>

---

## 🎙️ Voice, Wake Word & Live Duplex Barge-In

<details>
<summary><b>🔊 Setup "Hey Rose" Wake Word &amp; Full-Duplex Interrupts (Click to expand)</b></summary>

1. Open **Rose Dashboard → Voice** tab.
2. Choose **Local commands only** or **Start AI voice after wake** (works best with **Gemini Live Duplex** — `gemini-live-duplex-1`).
3. Click **Enable "Hey Rose"**.

### Live Barge-In
While using **`gemini-live-duplex-1`**, you don't need to wait for Rose to finish speaking — **talk over Rose or say `"stop"` / `"ruko"` / `"रुको"`** to stop speech and queued actions immediately.

</details>

---

## 🎨 Visual Coaching Overlay

<details>
<summary><b>✏️ Supported Overlay Primitives (Guide &amp; Coaching Mode)</b></summary>

Rose's transparent overlay (`app/overlay.js`) renders:
- **`box`**, **`circle`**, **`ellipse`** — highlight regions or targets (`color`, `id`, `keep`)
- **`line`**, **`arrow`** — curved or `straight` pointers with arrowheads (`x`, `y`, `x2`, `y2`, `width`)
- **`step`** — numbered step badges (`1–99`) with callout text
- **`card`** & **`answer`** — floating glass cards supporting headings, bullet lists, and inline `` `code` ``
- **`pen`** & **`marker`** — smooth freehand / highlighter SVG strokes across `points`
- **`erase`** — removes a single annotation by `@id` or clears the overlay

</details>

---

## 🔌 Supported AI Connections

<details>
<summary><b>🌐 Cloud &amp; Local Vision Providers</b></summary>

- **Google Gemini:** Gemini Live (`gemini-live-duplex-1`), standard Gemini Live, Gemini models via Google AI Studio
- **OpenAI & ChatGPT:** OpenAI Vision / Realtime, or ChatGPT Subscription via Codex CLI
- **Gateways & Routing:** OpenRouter, DeepSeek, Vercel AI Gateway, TrustedRouter
- **Self-Hosted / On-Device:** Ollama, LM Studio, MiniCPM-o 4.5, packaged Whisper / Llama, or any OpenAI-compatible custom endpoint

</details>

---

## 🛠️ Interactive Troubleshooting FAQ

<details>
<summary><b>💛 Why do I see a yellow border on my screen?</b></summary>

Windows 10/11 draws a yellow border whenever Microsoft's `Windows.Graphics.Capture` API is active. Rose keeps one steady capture session open while Live Voice or a task runs and closes it automatically as soon as the task ends or you press **Stop / Esc**. On supported Windows 11 builds, you can also toggle **Settings → Privacy & security → Screenshot borders**.

</details>

<details>
<summary><b>🎤 "Hey Rose" isn't waking up / Microphone permission issue</b></summary>

1. Install **English (United States)** Speech under **Windows Settings → Time & language → Speech** (`SpeechRecognitionEngine('en-US')`).
2. Enable **Microphone access** and **Let desktop apps access your microphone** in **Windows Settings → Privacy & security → Microphone**.
3. Verify your active headset/mic is set as the Windows Default Input Device.

</details>

<details>
<summary><b>⏸️ Why does Rose ask permission before clicking or say it paused?</b></summary>

Check **Settings → Ask before** (`matters` asks only for risky clicks/keys; switch to `never` for hands-free mode). If it pauses mid-task, make sure you didn't switch out of a **Private App Lock** or focus an **Excluded App**.

</details>

---

## 🧑‍💻 Build From Source

Requires **[Node.js 22.13+](https://nodejs.org)**, **Git**, and (to compile `rose-win.exe` locally) **[Rust stable](https://rustup.rs)**.

```powershell
git clone https://github.com/Achalnawal2745/rose.git
cd rose
npm ci

# Optional: build native Windows Rust helper locally (requires Rust toolchain)
cargo test --manifest-path native/rose-win/Cargo.toml
cargo build --release --manifest-path native/rose-win/Cargo.toml
New-Item -ItemType Directory -Force assets/win | Out-Null
Copy-Item native/rose-win/target/release/rose-win.exe assets/win/rose-win.exe

# Run app & tests
npm start                  # launch Rose desktop app
npm run cli -- --help      # terminal headless CLI
node --test                # run JS test suite
npx electron-builder --win # build Setup.exe + Portable .zip into dist/
```

---

<div align="center">

### Made with ❤️ by **[Achal Nawal (@Achalnawal2745)](https://github.com/Achalnawal2745)**

<sub>See <a href="SECURITY.md">SECURITY.md</a> for reporting vulnerabilities · Released under the <a href="LICENSE">MIT License</a>.</sub>

</div>
