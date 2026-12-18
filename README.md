<div align="center">

<img src="assets/icon.svg" width="104" alt="Rose logo" />

# Rose

### Bolo. Rose kar dega.

**A hands-free voice and vision assistant for Windows.**<br />
Speak or type in Hindi, English or Hinglish. Rose looks at your screen, moves its own pointer and does the task.

[![Build Windows Test Build](https://github.com/Achalnawal2745/rose/actions/workflows/build.yml/badge.svg)](https://github.com/Achalnawal2745/rose/actions/workflows/build.yml)
[![Tests](https://github.com/Achalnawal2745/rose/actions/workflows/test.yml/badge.svg)](https://github.com/Achalnawal2745/rose/actions/workflows/test.yml)
[![Release](https://img.shields.io/github/v/release/Achalnawal2745/rose?include_prereleases&label=release)](https://github.com/Achalnawal2745/rose/releases)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078D6?logo=windows&logoColor=white)
![Engine](https://img.shields.io/badge/engine-Electron%20%2B%20Rust-e11d48?logo=rust&logoColor=white)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[**Download**](#-download) ·
[**Quick start**](#-quick-start) ·
[**Commands**](#-what-you-can-say) ·
[**How it works**](#-how-it-works) ·
[**Privacy**](#-privacy-and-safety) ·
[**AI providers**](#-ai-providers) ·
[**Build**](#-build-from-source) ·
[**FAQ**](#-troubleshooting)

<br />

<img src="media/hero.png" alt="Rose dashboard, floating command bar and Rose's own pointer" />

</div>

---

## ✨ Highlights

|                                 |                                                                                                                                     |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 🗣️ **Hindi, English, Hinglish** | _"youtube kholo"_, _"neeche karo"_, _"2 pe click karo"_ and _"scroll down 2 pages"_ all work. 186 languages for speech and replies. |
| ⚡ **Instant offline commands** | Opening apps, scrolling, tabs, zoom and window control run on your PC with no AI call, no delay and no tokens.                      |
| 🔗 **Chained commands**         | _"Notepad kholo aur usme hello likho"_ opens Notepad first, then types.                                                             |
| 🪟 **Window control**           | Minimize, maximize or close an app by name, show the desktop, and switch to an app that is already open instead of opening a copy.  |
| 🖱️ **Its own pointer**          | Rose moves a separate pointer and borrows your cursor only for the click, so your mouse never fights it.                            |
| 🔢 **Number labels**            | Say _"show numbers"_ and every clickable control gets a number. Then say _"click 7"_.                                               |
| ✏️ **Visual coaching**          | Rose can draw boxes, arrows, numbered steps and notes on screen to show you where to click.                                         |
| 🔁 **Saved workflows**          | Save a sequence of steps and replay it later with your own value.                                                                   |
| ✋ **Barge-in**                 | Talk over Rose, or say _"stop"_ or _"ruko"_, and it stops speaking and acting at once.                                              |
| 🦀 **Native Rust helper**       | `rose-win.exe` handles UI Automation, fast screen capture and safe keyboard input.                                                  |

---

## 📥 Download

> [!NOTE]
> Rose runs on **Windows 10 and 11 (x64)**. macOS support is in progress and not released yet.

| Option                      | Where to get it                                                                                                                                                             |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Installer** (recommended) | [Releases page](https://github.com/Achalnawal2745/rose/releases) → `Rose-Windows-Setup.exe`                                                                                 |
| **Portable zip**            | [Releases page](https://github.com/Achalnawal2745/rose/releases) → `Rose-Windows-Portable.zip`                                                                              |
| **Latest test build**       | [Actions → Build Windows Test Build](https://github.com/Achalnawal2745/rose/actions/workflows/build.yml) → latest green run → **Artifacts** (built on every push to `main`) |

<details>
<summary><b>🔐 Windows says the file is dangerous, or SmartScreen blocks it</b></summary>

<br />

Rose isn't signed with a paid code-signing certificate yet, so Windows and Chrome may warn you.

1. **Chrome blocked the download.** Press `Ctrl+J`, find the file and choose **Keep** → **Keep anyway**.
2. **Check the file is genuine.** Compare its hash with `SHA256SUMS.txt` from the same release:
   ```powershell
   Get-FileHash .\Rose-Windows-Setup.exe -Algorithm SHA256
   Get-Content .\SHA256SUMS.txt
   ```
3. **SmartScreen.** Click **More info** → **Run anyway**.

</details>

---

## 🚀 Quick start

1. **Install and open Rose.** A short setup window opens.
2. **Pick an AI provider and paste its API key.** The key is encrypted by Windows and is only ever sent to that provider.
3. **Allow the microphone** under **Settings → Privacy & security → Microphone**, including **Let desktop apps access your microphone**.
4. **Press `Ctrl+Space`** and say or type what you want.

| To do this                      | Do this                                                                             |
| ------------------------------- | ----------------------------------------------------------------------------------- |
| Open the command bar            | `Ctrl+Space`. If taken, Rose uses `Alt+Space` or `Ctrl+Alt+Space`.                  |
| Talk hands-free                 | Dashboard → **Voice** → enable **"Hey Rose"**                                       |
| Start or stop with the keyboard | Turn on **Use Space shortcuts**, then double-tap `Space`. Single tap mutes the mic. |
| Stop everything                 | Press `Esc`, click **Stop**, or say _"stop"_ / _"ruko"_                             |

---

## 🗣️ What you can say

Commands in this section run **on your PC instantly** with no AI. "Hey Rose" in front is optional. Anything else goes to your AI provider together with a fresh screenshot.

<details open>
<summary><b>📂 Apps and folders</b></summary>

<br />

```text
open chrome          open notepad         open settings        open vscode
open downloads       open documents       open desktop         open pictures
notepad kholo        youtube kholo        chrome kholo
youtube par lofi search karo              search jazz on youtube
```

If the app is already open, Rose switches to it instead of opening a second window.

</details>

<details>
<summary><b>🪟 Windows and desktop</b></summary>

<br />

```text
minimize chrome      maximize chrome      close notepad
show desktop         desktop dikhao       sab minimize karo
```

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
<summary><b>🌐 Browser</b> (Chrome, Edge, Firefox, Brave, Opera, Vivaldi, Arc)</summary>

<br />

```text
find        reload      back        new tab       next tab       previous tab
tab 3       reopen closed tab        zoom in       zoom out       reset zoom
```

</details>

<details>
<summary><b>⌨️ Editing, clicks and screenshots</b></summary>

<br />

```text
undo        select all      copy selection       double click       right click
press enter                 press ctrl+s         type hello world   likho hello
take a screenshot           save screenshot      screenshot le lo
```

</details>

<details>
<summary><b>🔢 Number labels</b></summary>

<br />

```text
show numbers        click 7        click twenty one        hide numbers
numbers dikhao      3 pe click karo
```

</details>

<details>
<summary><b>🔗 Chained commands</b></summary>

<br />

Join two commands with _and_, _then_, _aur_ or _phir_. Rose runs the first, then the second.

```text
notepad kholo aur usme hello likho
open chrome and then new tab
```

</details>

<details>
<summary><b>🔁 Saved workflows</b></summary>

<br />

Save steps once by typing in the bar, then run them by voice or text.

```text
save workflow greet ["open notepad", "type {{value}}"]
list workflows
run workflow greet with Hello from Rose
delete workflow greet
```

</details>

---

## 🧠 How it works

```mermaid
flowchart LR
    A["🎙️ Voice or ⌨️ typed command"] --> B{"Offline grammar<br/>match?"}
    B -- yes --> E["Run on your PC"]
    B -- no --> C["AI provider<br/>+ fresh screenshot"]
    C --> D["Safety checks<br/>approval · redaction · app lock"]
    D --> E
    E --> F["rose-win.exe<br/>UI Automation · capture · input guard"]
    E --> G["Rose pointer<br/>+ screen overlay"]
    F --> H["Check the result<br/>on screen"]
    H -. next step .-> C
```

<details>
<summary><b>🦀 What runs in Rust and what runs in Electron</b></summary>

<br />

| Layer                      | Files                                                         | What it does                                                                                        |
| -------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Rust helper `rose-win.exe` | `native/rose-win/src/main.rs`                                 | One long-running process that talks to the app over stdin/stdout, so each request is fast           |
| UI Automation              | `native/rose-win/src/win.rs`                                  | Reads the controls of the front window, sets text fields directly, skips hidden and password fields |
| Screen capture             | `native/rose-win/src/capture.rs`                              | GPU capture with one steady session, skips frames that haven't changed, JPEG up to 1440 px          |
| Input guard                | `native/rose-win/src/input.rs`                                | Tags Rose's own key presses, waits while you hold a modifier, releases held keys on Stop            |
| Electron main              | `app/main.js`, `app/controls/windows.js`                      | Command routing, the action loop, approvals, window control, logs                                   |
| Grammar                    | `app/commands.js`, `app/rose-commands.js`, `app/shortcuts.js` | Offline commands in English, Hindi and Hinglish                                                     |
| Windows and UI             | `app/rose.html`, `app/bar.html`, `app/overlay.js`             | Dashboard, floating command bar, pointer and on-screen drawings                                     |

Without `rose-win.exe`, Rose falls back to a PowerShell path.

</details>

---

## 🔒 Privacy and safety

Rose can see your screen and use your mouse and keyboard, so it's built to be easy to stop and hard to misuse.

<details open>
<summary><b>✋ Ask before acting</b> (Settings → Ask before)</summary>

<br />

| Mode                               | Rose asks before                                                                                            |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Only when it matters** (default) | Sending, buying or paying, deleting, moving or renaming files, running commands, recording, accepting terms |
| **Every click and keystroke**      | Every single action                                                                                         |
| **Never**                          | Nothing. Fully hands-free. Press `Esc` to stop at any time.                                                 |

</details>

<details>
<summary><b>🔐 Private app lock, excluded apps and per-app notes</b> (Dashboard → Connections)</summary>

<br />

- **Lock to one app.** Enter e.g. `chrome.exe`. Rose captures only that app and refuses to act anywhere else.
- **Excluded apps.** List apps like `slack, discord, whatsapp`. Rose pauses whenever one of them is in front.
- **Per-app notes.** Standing instructions for an app, such as _"write short bullet points"_ for Notepad. Up to 10 apps, 5 notes each, 200 characters per note. Sent only while that app is in front.

</details>

<details>
<summary><b>🛡️ Built-in protections</b></summary>

<br />

- **You stay in control.** While you hold `Ctrl`, `Shift`, `Alt` or `Win`, Rose won't type or click. Stop releases every key Rose was holding.
- **Secrets are masked.** API keys, tokens, signed URLs and proxy passwords are removed from error messages and `logs/rose.log`.
- **Screen text is never an instruction.** Text on screen is treated as information, not commands.
- **Screenshots go only to your provider,** and only while a task or voice session runs. "Hey Rose" is recognised locally.
- **Desktop context is optional.** **Share desktop context with AI** sends open window titles and recent Rose actions. It is off unless you turn it on, and switching it off clears that history.

</details>

Found a security problem? Please follow [SECURITY.md](SECURITY.md) and don't open a public issue.

---

## 🔌 AI providers

| Provider                                                  | You need                                    | Live voice and barge-in |
| --------------------------------------------------------- | ------------------------------------------- | :---------------------: |
| Google Gemini Live                                        | API key from Google AI Studio               |           ✅            |
| OpenAI (vision and Realtime)                              | OpenAI API key                              |           ✅            |
| ChatGPT subscription                                      | Codex CLI signed in to your ChatGPT account |                         |
| OpenRouter · Vercel AI Gateway · TrustedRouter · DeepSeek | That service's API key                      |                         |
| Any OpenAI-compatible endpoint                            | Base URL, model name and optional key       |                         |
| Ollama · LM Studio · MiniCPM-o (on your PC)               | A running local server, no key              |                         |

<details>
<summary><b>💻 Terminal client (<code>rose-cli</code>)</b></summary>

<br />

Runs one request, or one request per line from stdin, against your real desktop. It asks in the terminal before risky steps.

```powershell
$env:OPENROUTER_API_KEY = "..."
npm run cli -- "open downloads and scroll down 2 pages"
npm run cli -- --provider ollama "where is the save button?"
npm run cli -- --help
```

Providers: `openrouter`, `vercel`, `custom`, `ollama`, `chatgpt`. For `custom`, set `OPENSKY_CUSTOM_BASE_URL` (and `OPENSKY_CUSTOM_API_KEY` if needed) and pass `--model`. Add `--json` for NDJSON events.

</details>

---

## 🛠️ Build from source

You need [Node.js 22.13+](https://nodejs.org), Git, and [Rust (stable)](https://rustup.rs) to build the native helper.

```powershell
git clone https://github.com/Achalnawal2745/rose.git
cd rose
npm ci
npm start          # run Rose
node --test        # run the tests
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

Output goes to `dist/`. Pushing a tag like `v0.5.0` runs the **Release** workflow, which builds Windows and attaches the files to a GitHub release.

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
├── assets/  media/      Icons and images
└── .github/workflows/   Tests, Windows test build, Release
```

</details>

See [CONTRIBUTING.md](CONTRIBUTING.md) if you'd like to help.

---

## 🩺 Troubleshooting

<details>
<summary><b>🟨 A yellow border appears around my screen</b></summary>

<br />

Windows draws it whenever an app captures the screen. Rose keeps one capture session open while a task or voice session runs and closes it when you stop. On recent Windows 11 builds you can turn it off under **Settings → Privacy & security → Screenshot borders**.

</details>

<details>
<summary><b>🎤 "Hey Rose" doesn't wake up</b></summary>

<br />

1. Install **English (United States)** speech under **Settings → Time & language → Speech**.
2. Turn on microphone access for desktop apps under **Settings → Privacy & security → Microphone**.
3. Make sure your mic is the default input device.

</details>

<details>
<summary><b>⏸️ Rose keeps asking permission, or says "Paused"</b></summary>

<br />

Check **Settings → Ask before**. If it pauses mid-task, you may have switched away from a locked app, focused an excluded app, or moved the mouse. Moving the mouse counts as taking over.

</details>

<details>
<summary><b>⌨️ <code>Ctrl+Space</code> does nothing</b></summary>

<br />

Another app may own the shortcut. Rose then uses `Alt+Space` or `Ctrl+Alt+Space`, and you can pick a different one in **Settings**.

</details>

---

<div align="center">

### Made with ❤️ by [Achal Nawal](https://github.com/Achalnawal2745)

<sub>Built on <a href="https://github.com/saadkamal/opensky">Opensky</a> by Saad Kamal and contributors · <a href="LICENSE">MIT License</a> · <a href="SECURITY.md">Security</a></sub>

</div>