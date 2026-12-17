<div align="center">

<img src="assets/icon.svg" width="96" alt="Rose logo" />

# Rose

**Bolo. Rose kar dega.**

by **[Achal Nawal](https://github.com/Achalnawal2745)** · Hands-free desktop voice & screen assistant for **Windows and macOS** in **Hindi, English, and Hinglish**. Ask Rose to open apps, search, click buttons, type notes, scroll, or run multi-step workflows — while keeping your own mouse free.

[![Windows Builds](https://img.shields.io/badge/Download-Windows%20Builds-e11d48?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/Achalnawal2745/rosee/actions/workflows/build.yml)
[![Releases](https://img.shields.io/badge/GitHub-Releases-111111?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Achalnawal2745/rosee/releases)
[![Author](https://img.shields.io/badge/Created%20by-Achal%20Nawal-f43f5e?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Achalnawal2745)

<img src="media/hero.png" alt="Rose dashboard, floating bar and custom pointer" />

</div>

## Download (Windows & macOS)

- **Latest automatic test builds (on every push to `main`):** Go to [**Actions -> Build Windows Test Build**](https://github.com/Achalnawal2745/rosee/actions/workflows/build.yml), open the latest run, and under **Artifacts** download either **`Rose-Windows-Installer`** (`Rose-*-win-x64-Setup.exe`) or **`Rose-Windows-Portable`** (`Rose-*-win-x64.zip`).
- **Tagged official releases (`v*`):** Available on the [**Releases page**](https://github.com/Achalnawal2745/rosee/releases) (`Rose-Windows-Setup.exe`, `Rose-Windows-Portable.zip`, and `Rose-Mac-AppleSilicon.dmg`).

### First Launch
Windows test/release builds are unsigned and macOS builds are not notarized. Review the source before opening.
- **Windows:** Click **More info -> Run anyway** if SmartScreen prompts. Make sure Microphone access is allowed in **Windows Settings -> Privacy & security -> Microphone** (including desktop apps).
- **macOS:** Drag Rose into Applications and grant **Microphone**, **Screen Recording**, and **Accessibility** permissions when prompted.

---

## What Rose Can Do

- **Own Virtual Pointer (Windows & macOS):** Rose glides its own on-screen pointer to targets and borrows your cursor only for the instant it clicks — so moving your mouse won't pause Rose while it works.
- **Hands-Free Wake Word (`"Hey Rose"`):** Local Windows speech recognition wakes on *"Hey Rose"*, *"Hello Rose"*, or *"OK Rose"* (no audio goes to the cloud until it wakes).
- **Hindi, English & Hinglish:** Understands commands like *"youtube kholo aur lofi music search karo"*, *"notepad kholo"*, *"neeche karo"*, *"numbers dikhao"*, *"2 pe click karo"*, and replies in Roman/Hinglish when set to Hinglish.
- **Instant Local Shortcuts (Zero AI Latency):** Opens apps (`notepad`, `calculator`, `chrome`, `edge`, `word`, `excel`, `vscode`, `whatsapp`, `teams`, `spotify`, `files`, `settings`, `camera`), folders, browser tabs, scrolling, screenshots, and number overlays (`"show numbers"`).
- **Multi-Monitor & Click Settling:** Properly targets your main display across multi-monitor setups and waits cleanly for button focus/UI animations to settle before typing.
- **Floating Bar (`Ctrl + Space`) & Type-Instead:** Opening the bar can start listening automatically when local voice is ready; if you start typing immediately, voice cancels and your text stays in the bar.
- **Multi-Step Workflows & Headless CLI:** Save repeatable tasks (`save workflow ...`, `run workflow ...`) or run requests from a terminal with `npm run cli -- "open calculator"`.

---

## Choosing Approvals ("Permission Before Clicking")

By default on first start, Rose sets **Ask before** to **`all`** (*Every click and keystroke*), which pops up an **Allow / Deny** card before clicking UI buttons or typing so nothing happens accidentally.

You can change this anytime in **Settings -> Ask before** (or **Dashboard -> Connections -> Approvals**):
1. **Moving, sending, buying, deleting (`matters`)** — Only asks before risky actions (payments, sending messages, deleting, terminal Enter, screen recording).
2. **Every click and keystroke (`all`)** — Asks before every click and key.
3. **Clicks and typing (`clicks`)** — Asks before clicks and text entry.
4. **Never asks (`never` / Hands-free)** — Runs clicks and typing automatically without popups (press `Esc` twice anytime to stop).

---

## Setting Up `"Hey Rose"` Wake Word (Windows)

`"Hey Rose"` is **off by default** on startup so your mic isn't used unexpectedly. To turn it on:
1. Open the **Rose Dashboard** -> **Voice** tab.
2. Pick **Local commands only** or **Start AI voice after wake** (requires a direct voice model such as Gemini Live).
3. Click **Enable "Hey Rose"**.

If `"Hey Rose"` does not start listening or says *Check microphone permission and Windows English (US) speech*:
- **Install English (US) Speech on Windows:** Rose uses Windows' built-in `SpeechRecognitionEngine('en-US')`. Go to **Windows Settings -> Time & language -> Speech** and make sure the **English (United States)** voice/speech language pack is installed.
- **Allow Microphone Access:** Check **Windows Settings -> Privacy & security -> Microphone** and ensure both **Microphone access** and **Let desktop apps access your microphone** (`powershell.exe`) are turned **On**, and your working mic is set as the default Windows input device.
- **Speak clearly:** Say *"Hey Rose"* cleanly (`en-US` engine requires `>= 0.76` confidence).

---

## Supported AI Connections

- **ChatGPT Subscription** (via Codex CLI — choose between on-device Whisper or direct voice)
- **Google Gemini** (Gemini Live real-time voice + vision, Gemini 4 Neon)
- **OpenAI**, **OpenRouter**, **DeepSeek**, **Vercel AI Gateway**, **TrustedRouter**
- **Local / Custom Servers:** Ollama, LM Studio, MiniCPM-o 4.5, local Whisper/Llama, or any OpenAI-compatible URL (including unlisted Azure/custom model names)

---

## Build From Source

Requires [Node.js 22.13+](https://nodejs.org) and Git.

```powershell
git clone https://github.com/Achalnawal2745/rosee.git
cd rosee
npm ci
npm start                  # launch Rose in development
npm run cli -- --help      # terminal headless CLI
npx electron-builder --win # build Windows installer & zip into dist/
```

---

<div align="center">

### Made with ❤️ by **[Achal Nawal (@Achalnawal2745)](https://github.com/Achalnawal2745)**

<sub>Released under the [MIT License](LICENSE).</sub>

</div>
