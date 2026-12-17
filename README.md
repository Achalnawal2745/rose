<div align="center">

<img src="assets/icon.svg" width="96" alt="Rose logo" />

# Rose

**Bolo. Rose kar dega.**

Control your desktop in **Hindi, English or Hinglish**. Ask Rose to open an app, type a note or scroll through a page while you keep your hands free.

[![Download for Windows](https://img.shields.io/badge/Download-Windows-2563eb?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/AryaBandhu/rose/releases/latest/download/Rose-Windows-Setup.exe)
[![Mac releases](https://img.shields.io/badge/Releases-Mac%20(Apple%20silicon)-111111?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/AryaBandhu/rose/releases/latest)

<img src="media/hero.png" alt="Rose dashboard, floating bar and status cards" />

</div>

## Download

| Platform | File | Notes |
| --- | --- | --- |
| **Windows 10/11** (64-bit) | [Rose-Windows-Setup.exe](https://github.com/AryaBandhu/rose/releases/latest/download/Rose-Windows-Setup.exe) | Installer. Adds Rose to the Start menu. |
| **Windows** (portable) | [Rose-Windows-Portable.zip](https://github.com/AryaBandhu/rose/releases/latest/download/Rose-Windows-Portable.zip) | Unzip anywhere and run `Rose.exe`. No install. |
| **macOS** (Apple silicon M1–M4) | [Check Mac availability](https://github.com/AryaBandhu/rose/releases/latest) | Look for `Rose-Mac-AppleSilicon.dmg` under Assets. |

All versions are on the [Releases page](https://github.com/AryaBandhu/rose/releases).

### First launch

The Windows build is unsigned and the Mac build is not notarized. Check the source and release before opening. On Mac, drag Rose into Applications. Voice and desktop control need Microphone, Screen Recording and Accessibility permissions.

## What Rose can do

- 🎙️ **Hands-free voice.** Say **"Hey Rose"**, **"Hello Rose"** or **"Okay Rose"**. A soft chime tells you it's listening. Then just talk.
- 🇮🇳 **Hindi, English, Hinglish.** *"YouTube kholo aur lofi music search karo"* works as well as *"Open YouTube and search lofi music"*. Pick **Hinglish** under Settings → Language and replies come back in Hinglish.
- 👀 **Sees your screen.** Rose looks at what's on screen and finds the right button, link or search box by name.
- 🖱️ **Clicks like a human.** The pointer moves on a natural curve and lands in the middle of the control. If the page changes or a click does nothing, Rose looks again and tries another way.
- 🙌 **No popups to click.** In hands-free mode Rose doesn't stop to ask for approval. Press **Esc** or the **Stop** button at any time.
- 🧩 **Floating bar.** Press **Ctrl + Space** (Windows) to type a command from anywhere.

## Getting started

1. **Install** Rose from the links above and open it.
2. **Connect an AI.** Go to **Connections → Add API key**. Rose works best with **Gemini Live**: get a key from [Google AI Studio](https://aistudio.google.com/apikey), paste it in and choose a Live model. OpenAI, OpenRouter and other providers work too.
3. **Turn on "Hey Rose"** (Windows). Open **Voice**, choose **Start AI voice after wake** and click **Enable "Hey Rose"**.
4. **Talk.** Say *"Hey Rose"*, wait for the chime, then for example:
   - *"YouTube kholo aur Arijit Singh ke songs chalao"*
   - *"Notepad kholo aur likho: kal meeting 10 baje hai"*
   - *"Is page ko neeche scroll karo"*
   - *"Chrome mein naya tab kholo aur weather search karo"*

## Screenshots

| Dashboard (dark) | Dashboard (light) |
| --- | --- |
| <img src="media/dashboard-dark.png" alt="Rose dashboard in dark mode" /> | <img src="media/dashboard-light.png" alt="Rose dashboard in light mode" /> |

| Voice settings | Connections |
| --- | --- |
| <img src="media/voice.png" alt="Voice settings with Hey Rose" /> | <img src="media/connections.png" alt="AI connections" /> |

| Floating bar | Status cards |
| --- | --- |
| <img src="media/floating-bar.png" alt="Floating bar while clicking" /> | <img src="media/card-listening.png" alt="Listening card" /><br /><img src="media/card-done.png" alt="Done card" /> |

## Privacy and safety

- **Your API key stays on your computer.** It is encrypted with your operating system's secure storage and never leaves your machine except to talk to the AI provider you chose. It is never part of this repository.
- **Screen and voice** are sent only to your chosen AI provider, and only while a session is running. Close sensitive windows before you start.
- **"Hey Rose"** is recognized locally by Windows speech recognition. No audio leaves your computer until you wake Rose.
- **Hands-free mode does what you say without asking first.** A wrong click could send or delete something. Press **Esc** or **Stop** to end a session immediately. To get approval questions back, go to **Connections → Approvals**.
- Live AI providers charge for usage. Check your provider's pricing.

## Build from source

You need [Node.js 22.13+](https://nodejs.org) and Git.

```bash
git clone https://github.com/AryaBandhu/rose.git
cd rose
npm ci
npm start            # run Rose in development
npm test             # run the tests
npx electron-builder --win   # build the Windows installer into dist/
```

Mac builds must be made on a Mac (`npx electron-builder --mac`). Releases for both platforms are built automatically by GitHub Actions when a version tag such as `v0.5.0` is pushed. See [.github/workflows/release.yml](.github/workflows/release.yml).

---

<div align="center">

### Made with ❤️ by **Aryabandhu** & **Yashu Developer**

Follow us on Instagram: [**@aru_code**](https://www.instagram.com/aru_code/) · [**@yashudeveloper**](https://www.instagram.com/yashudeveloper/)

<sub>Released under the [MIT License](LICENSE).</sub>

</div>
