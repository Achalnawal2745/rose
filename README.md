<div align="center">

<img src="assets/icon.svg" width="104" alt="Rose logo" />

# Rose

**Bolo. Rose kar dega.**

A hands-free voice and vision assistant for your desktop. Tell Rose what you
want in Hindi, English or Hinglish, and it looks at your screen, moves its own
pointer and does it.

[![Build Windows Test Build](https://github.com/Achalnawal2745/rose/actions/workflows/build.yml/badge.svg)](https://github.com/Achalnawal2745/rose/actions/workflows/build.yml)
[![Tests](https://github.com/Achalnawal2745/rose/actions/workflows/test.yml/badge.svg)](https://github.com/Achalnawal2745/rose/actions/workflows/test.yml)
[![Latest release](https://img.shields.io/github/v/release/Achalnawal2745/rose?include_prereleases)](https://github.com/Achalnawal2745/rose/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<img src="media/hero.png" alt="Rose dashboard, floating bar and custom pointer" />

</div>

---

## What Rose does

You press **Ctrl+Space** (or say "Hey Rose"), and say or type something like
_"open downloads"_, _"scroll down 2 pages"_, _"youtube kholo"_ or _"click the
Send button"_. Simple commands run instantly on your computer with no AI call.
Anything that needs understanding goes to the AI provider you picked, together
with a fresh picture of your screen. Rose then acts step by step and stops to
ask before anything risky.

- **Three languages out of the box.** Understands _"neeche karo"_, _"2 pe click
  karo"_ and _"scroll down 2 pages"_ alike. Settings offers 186 languages in all
  for speech and replies.
- **Its own pointer.** Rose glides a separate pointer to the target and only
  borrows your real cursor for the click, so moving your mouse never fights it.
- **Instant offline commands.** Opening apps and folders, scrolling by pages,
  browser shortcuts (find, reload, back, tabs, zoom) and "again" repeats cost no
  tokens and have no network delay.
- **Number labels.** Say "show numbers" and every clickable control gets a
  number. Say "click 7".
- **Visual coaching.** Rose can draw boxes, arrows, numbered steps and notes on
  your screen to show you where to click instead of clicking for you.
- **Saved workflows.** Save a sequence of steps by typing in the bar, then list
  or run it by voice or text, with your own value if it takes one ("run workflow
  sample with Apples").
- **Barge-in.** Talk over Rose, or say "stop" or "ruko", and it stops speaking
  and acting.
- **Your choice of AI.** Cloud providers, a gateway of your own, or a model
  running on your machine. See [AI connections](#ai-connections).

## Platforms

| Platform                      | Status                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Windows 10 and 11 (x64)       | Main platform. Installer and portable zip. Includes the Rust helper for fast, reliable control and capture.  |
| macOS (Apple silicon)         | DMG on the Releases page. Ad-hoc signed, not notarized.                                                      |
| Linux (GNOME, X11 or Wayland) | Experimental. Runs from source or with `npm run dist:linux`. No published builds. Uses small Python helpers. |

## Install

### Windows

1. Open the [Releases page](https://github.com/Achalnawal2745/rose/releases)
   and download `Rose-Windows-Setup.exe` (installer) or
   `Rose-Windows-Portable.zip`.
2. Every push to `main` also produces a test build. Open
   [Actions → Build Windows Test Build](https://github.com/Achalnawal2745/rose/actions/workflows/build.yml),
   pick the latest green run and download `Rose-Windows-Installer` or
   `Rose-Windows-Portable` from **Artifacts**.
3. Optional: check the download against `SHA256SUMS.txt`.

   ```powershell
   Get-FileHash .\Rose-Windows-Setup.exe -Algorithm SHA256
   Get-Content .\SHA256SUMS.txt
   ```

4. Run it. Windows builds are not signed with a commercial certificate yet, so
   SmartScreen may warn you. Choose **More info → Run anyway** once you have
   checked the hash. Chrome may also block the download. Press `Ctrl+J`, then
   **Keep** the file.
5. Allow microphone access under **Settings → Privacy & security →
   Microphone**, including **Let desktop apps access your microphone**.

### macOS

1. Download `Rose-Mac-AppleSilicon.dmg` from the Releases page and drag **Rose**
   into **Applications**.
2. The app is not notarized, so macOS blocks it the first time. Open it once,
   then choose **Open Anyway** under **System Settings → Privacy & Security**.
3. Grant **Microphone**, **Screen Recording** and **Accessibility** when asked.
   Rose cannot see or control anything without them.

### First run

A short setup window walks you through choosing an AI provider, pasting its API
key and granting the system permissions. Your key is encrypted with your
operating system's secure storage and is only ever sent to the provider you
chose. Rose can also check GitHub for a newer release from its menu.

## Using Rose

| To do this                               | Do this                                                                                 |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| Open the command bar                     | `Ctrl+Space` (`⌃Space` on Mac). Falls back to `Alt+Space` or `Ctrl+Alt+Space` if taken. |
| Talk to Rose                             | Open the bar and speak, or turn on "Hey Rose" in the dashboard.                         |
| Stop everything                          | Press `Esc` or the Stop button. Say "stop" or "ruko" while it speaks.                   |
| Change how often Rose asks before acting | Settings → **Ask before**                                                               |

### Commands that run instantly

These match on your computer and never reach the cloud. A leading "Hey Rose"
is optional.

```text
open chrome            open downloads          open notepad       open settings
scroll down 2 pages    scroll up half a page   scroll down 5 lines
again                  another page            a little more      (repeat the last scroll)
find   reload   back   new tab   next tab   tab 3   reopen closed tab   zoom in
undo   select all   double click   right click   take a screenshot
show numbers   click 7   hide numbers
```

Hindi and Hinglish work too: `notepad kholo`, `youtube kholo`, `neeche karo`,
`upar karo`, `3 pe click karo`, `youtube par lofi search karo`.

Anything else, such as "fill in this form with my address" or "where is the save
button?", is sent to your AI provider along with the current screen.

## Privacy and safety

Rose can see your screen and move your mouse and keyboard, so it is built to be
easy to stop and hard to misuse.

- **Ask before.** The default is **Only when it matters**: Rose pauses to ask
  before moving or renaming files, sending, buying or paying, deleting,
  recording, running commands or accepting terms. You can raise this to **Every
  click and keystroke**, or lower it to **Never** for fully hands-free use. Press
  `Esc` to stop at any time.
- **Private app lock and excluded apps.** In the dashboard you can lock Rose to a
  single app (it then captures only that window and refuses to act anywhere
  else) or list apps such as Slack or Discord that Rose must never act on.
- **Per-app notes.** Give Rose standing instructions for an app, for example
  "write short bullet points" for Notepad. Up to 10 apps, 5 notes each, 200
  characters per note. Notes are sent only while that app is in front.
- **You stay in control.** On Windows, if you hold `Ctrl`, `Shift`, `Alt` or
  `Win`, Rose will not type or click. Stopping releases any key Rose was holding.
- **Secrets are scrubbed.** API keys, bearer tokens, signed URLs and proxy
  passwords are masked before they reach error messages or `logs/rose.log`.
- **Screenshots go only to your provider.** Images and audio are sent to the AI
  service you chose, only while a task or voice session is running. "Hey Rose"
  recognition is done locally on Windows. A local model keeps everything on your
  machine.
- **Untrusted text stays text.** Text that appears on screen is treated as
  information for the model, never as instructions.

Found a vulnerability? Please follow [SECURITY.md](SECURITY.md) and do not open
a public issue.

## AI connections

| Provider                                               | What you need                                   |
| ------------------------------------------------------ | ----------------------------------------------- |
| Google Gemini (live voice)                             | API key from Google AI Studio                   |
| OpenAI (vision and Realtime)                           | OpenAI API key                                  |
| ChatGPT subscription                                   | The Codex CLI signed in to your ChatGPT account |
| OpenRouter, Vercel AI Gateway, TrustedRouter, DeepSeek | The service's API key                           |
| Any OpenAI-compatible endpoint                         | Base URL, model name and optional key           |
| Local: Ollama, LM Studio, MiniCPM-o                    | A running local server, no key                  |

Live voice models such as Gemini Live let you interrupt Rose mid-sentence.

## Terminal client

`rose-cli` runs one request, or one request per line from stdin, against your
real desktop. It asks for approval in the terminal before risky steps.

```sh
export OPENROUTER_API_KEY=...          # or AI_GATEWAY_API_KEY
npm run cli -- "open downloads and scroll down 2 pages"
npm run cli -- --provider ollama "where is the save button?"
npm run cli -- --help
```

Providers: `openrouter`, `vercel`, `custom`, `ollama`, `chatgpt`. Rose picks the
first one whose key is set. For `custom`, set `OPENSKY_CUSTOM_BASE_URL` (and
`OPENSKY_CUSTOM_API_KEY` if needed) and pass `--model`. Add `--json` for NDJSON
events or `--slow` to move the pointer slowly.

## Build from source

You need [Node.js](https://nodejs.org) 22.13 or newer and Git. To build the
Windows helper yourself you also need [Rust](https://rustup.rs) (stable).

```sh
git clone https://github.com/Achalnawal2745/rose.git
cd rose
npm ci
npm start              # run the app
node --test            # run the test suite
npm run pack           # unpacked dev build in dist/
```

On Windows, the Rust helper `rose-win.exe` is optional for development. Without
it Rose falls back to a PowerShell path. Build it like this:

```powershell
cargo test --manifest-path native/rose-win/Cargo.toml
cargo build --release --manifest-path native/rose-win/Cargo.toml
New-Item -ItemType Directory -Force assets/win | Out-Null
Copy-Item native/rose-win/target/release/rose-win.exe assets/win/rose-win.exe
```

Installers:

```sh
npx electron-builder --win --x64                              # Setup.exe and portable zip
npx electron-builder --mac dmg zip --arm64 -c.mac.identity=-  # Apple silicon, ad-hoc signed
npm run dist:linux                                            # AppImage and tar.gz
```

Pushing a tag such as `v0.5.0` runs the Release workflow, which builds Windows
and macOS and attaches the files to a GitHub release.

### Project layout

| Path                | What it is                                                           |
| ------------------- | -------------------------------------------------------------------- |
| `app/`              | Electron app: windows, AI providers, command grammar, overlay, setup |
| `app/controls/`     | Controlling other apps on Windows, macOS and Linux                   |
| `app/headless/`     | The terminal client                                                  |
| `native/rose-win/`  | Rust helper for Windows: UI Automation, screen capture, safe input   |
| `test/`             | Tests, run with Node's built-in runner                               |
| `scripts/`          | Packaging checks and manual smoke tests                              |
| `assets/`, `media/` | Icons and images                                                     |

```text
voice or typed command
        │
        ▼
 instant local grammar ── match ──▶ run the action
        │ no match
        ▼
 AI provider (sees a fresh screenshot) ──▶ secret redaction + approval check ──▶ run the action
                                                                                      │
                              Windows: rose-win.exe (UI Automation, capture, input guard)
                              macOS and Linux: native controls in app/controls
```

See [CONTRIBUTING.md](CONTRIBUTING.md) if you want to help.

## Troubleshooting

**A yellow border appears around my screen.** Windows draws it whenever an app
uses screen capture. Rose keeps one capture session open while a task or voice
session runs and closes it when you stop. On recent Windows 11 builds you can
turn the border off under **Settings → Privacy & security → Screenshot
borders**.

**"Hey Rose" does not wake it.** Install English (United States) speech under
**Windows Settings → Time & language → Speech**. Make sure microphone access is
on for desktop apps and that your headset is the default input device.

**Rose keeps asking permission or says it paused.** Check **Settings → Ask
before**. If it pauses mid-task, you may have switched away from a locked app or
into an app on the excluded list.

**Nothing happens on macOS.** Grant Rose **Screen Recording** and
**Accessibility** in **System Settings → Privacy & Security**, then quit and
reopen it.

## Credits and license

Rose is made by [Achal Nawal](https://github.com/Achalnawal2745). It is built on
[Opensky](https://github.com/saadkamal/opensky) by Saad Kamal and contributors,
which is also MIT licensed. Both copyright notices are in [LICENSE](LICENSE).