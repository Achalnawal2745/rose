const $ = (id) => document.getElementById(id),
  all = (q) => document.querySelectorAll(q);
const icons = {
  home: "M3 10 12 3 21 10V21H15V14H9V21H3Z",
  mic: "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0ZM5 10a7 7 0 0 0 14 0M12 17v4",
  link: "M9 14l6-6M7 10l-2 2a5 5 0 0 0 7 7l2-2M10 7l2-2a5 5 0 0 1 7 7l-2 2",
  clock: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l4 2",
  float: "M2 5h20v14H2ZM11 11h8v5h-8Z",
  settings:
    "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  arrow: "M12 20V4M5 11l7-7 7 7",
};
for (const i of all("[data-icon]"))
  i.innerHTML =
    '<svg viewBox="0 0 24 24"><path d="' + icons[i.dataset.icon] + '"/></svg>';
for (let i = 0; i < 5; i++) $("wave").append(document.createElement("b"));
let modeChosen = false;
let current = {},
  toastTimer,
  lab = false,
  dictating = false;
const stopMicCheck =
  $("micTest") && $("micMeter") && $("micResult")
    ? microphoneCheck($("micTest"), $("micMeter"), $("micResult"))
    : () => {};
function tab(id) {
  if (id !== "voice") stopMicCheck();
  for (const s of all("section")) s.hidden = s.id !== id;
  for (const b of all("nav button"))
    b.classList.toggle("selected", b.dataset.tab === id);
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopMicCheck();
});
window.addEventListener("pagehide", () => stopMicCheck());
function toast(msg) {
  $("toast").hidden = false;
  $("toast").textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 4500);
}
function mode() {
  const live = $("mode").value === "live";
  $("modeInfo").textContent = live
    ? current.direct
      ? "Say “Hey Rose, open Chrome” for a shortcut. For AI, say “Hey Rose” and wait for Listening. Your provider can receive audio and primary screen images. Charges may apply."
      : "Say “Hey Rose” then speak your command, or say “Hey Rose, <command>” in one breath to send it to your AI."
    : "Only the listed commands run. No cloud audio. After 30 seconds of silence, say Hey Rose again.";
}
function paintUpdate(d) {
  const { phase, version, percent } = d.update || {};
  const button = $("upgrade");
  const labels = {
    checking: "Checking…",
    available: "Install & restart",
    downloading: "Downloading " + percent + "%",
    installing: "Restarting…",
    waiting: "Restart to update",
    manual: "View release ↗",
    retry: "Retry install",
    offline: "Retry check",
  };
  const label = labels[phase] || "Check for updates";
  const downloading = phase === "downloading";
  const box = $("updates");
  box.dataset.phase = phase || "idle";
  button.setAttribute("aria-label", label);
  button.disabled = ["checking", "downloading", "installing"].includes(phase);
  button.classList.toggle("new", !!version && !button.disabled);
  const titles = {
    current: "Up to date",
    offline: "Could not connect",
    retry: "Update failed",
    waiting: "Ready to restart",
    available: "Update available",
    manual: "Manual update",
    checking: "Checking for updates…",
    installing: "Restarting Rose…",
    downloading: "Downloading update",
  };
  const hints = {
    available: "Click to install and restart Rose.",
    current: "Click to check again.",
    waiting: "End your session, then click to restart.",
    downloading:
      "Rose will restart after the download unless a session is active.",
    offline: "Check your connection and click to retry.",
    retry: "Click to retry the installation.",
    manual: "Click to open the release page.",
  };
  $("release").textContent = titles[phase] || label;
  $("updatePercent").textContent = downloading ? percent + "%" : "";
  $("updateBar").hidden = !downloading;
  $("updateBar").value = percent || 0;
  $("updateHint").textContent =
    "Rose " +
    (version || d.version) +
    (hints[phase] ? " · " + hints[phase] : "");
  $("daily").checked = d.daily && d.packaged;
  $("daily").parentElement.hidden = !d.packaged;
}
$("upgrade").onclick = () => {
  const version = current?.update?.version;
  return version ? action("install", version) : action("scan");
};
$("daily").onchange = () => action("daily", $("daily").checked);
function paint(d) {
  paintUpdate(d);
  $("routine").checked = d.review === "never";
  $("routine").disabled = !!d.active;
  $("spaceCard").hidden = !d.spaceSupported;
  $("desktopCard").hidden = d.provider === "minicpm";
  for (const id of ["spaceShortcuts", "shareDesktop", "topBar"]) {
    if (!$(id)) continue;
    $(id).disabled = !!d.active;
    $(id).checked = !!d[id];
  }
  $("chooseFile").disabled = !!d.active;
  $("forgetFile").disabled = !!d.active;
  $("showFile").disabled = !!d.active;
  $("showFile").hidden = $("forgetFile").hidden = !d.taskFile;
  $("taskFile").textContent =
    d.taskFile ||
    "Saved screenshots and chosen files appear here until you clear them or quit.";
  $("routineInfo").textContent =
    d.review === "never"
      ? "Hands-free is on. Rose never asks for approval and fixes its own mistakes. Press Esc to stop."
      : "Rose asks before some actions. Turn on hands-free to let it do everything you ask.";
  current = d;
  const names = {
    gemini: "Gemini Live",
    api: "OpenAI Realtime",
    openai: "OpenAI",
    chatgpt: "ChatGPT via Codex",
    google: "Google Gemini",
    routerlive: "Gemini via OpenRouter",
    custom: "Custom endpoint",
    local: "Local commands",
  };
  $("model").textContent = $("provider").textContent =
    names[d.provider] || d.provider;
  $("detail").textContent = d.configured
    ? (d.model || "Default model") +
      " · " +
      (d.direct
        ? "Direct voice available"
        : "Text and screenshots · Local dictation")
    : "No API key required for built-in commands.";
  $("hotkey").textContent = d.shortcut || "Use the sidebar";
  $("review").textContent =
    "Approvals: " +
    ({
      all: "Clicks & keys",
      clicks: "Clicks",
      never: "Never (hands-free)",
      matters: "Sensitive actions",
    }[d.review] || "Settings");
  $("hands").hidden = d.review !== "never";
  if ($("privateApp") && document.activeElement !== $("privateApp"))
    $("privateApp").value = d.privateApp || "";
  if ($("excludeApps") && document.activeElement !== $("excludeApps"))
    $("excludeApps").value = (d.excludeApps || []).join(", ");
  if ($("notesList") && d.appNotes) {
    const entries = Object.entries(d.appNotes);
    $("notesList").replaceChildren(
      ...entries.map(([appName, lines]) => {
        const row = document.createElement("div");
        const label = document.createElement("small");
        label.textContent = appName + ": " + lines.join(" · ") + " ";
        const rm = document.createElement("button");
        rm.type = "button";
        rm.textContent = "Remove";
        rm.onclick = () => action("note-remove", appName);
        row.append(label, rm);
        return row;
      }),
    );
  }
  // Hey Rose and local dictation use Windows speech; the Freefall test needs
  // the developer's Python environment.
  for (const el of all("[data-windows]")) el.hidden = d.windows === false;
  $("demo").hidden = !d.lab;
  if (typeof d.sound === "boolean") $("sound").checked = d.sound;
  // With a live voice model, Hey Rose should start the AI by default.
  if (
    !modeChosen &&
    d.configured &&
    $("mode").value !== "live" &&
    d.wake === "off"
  ) {
    $("mode").value = "live";
    mode();
  }
  for (const b of all("[data-theme]"))
    b.classList.toggle("selected", d.theme === b.dataset.theme);
  if (d.kind === "lab") lab = true;
  if (d.kind === "dictating") dictating = true;
  if (["stop", "error", "done", "dictated"].includes(d.kind)) {
    lab = false;
    dictating = false;
  }
  const wake = d.wake !== "off",
    wakePaused = !!d.wakePaused && wake,
    listening = (d.voice || dictating || d.wake === "awake") && !wakePaused;
  $("privacy").textContent = d.startingMic
    ? "Mic starting"
    : d.muted
      ? "Mic muted · Tap Space to unmute"
      : wakePaused
        ? "Wake paused · " + d.wakePaused
        : listening
          ? "Mic on · Listening"
          : wake
            ? "Mic on · Hey Rose" + (d.whistleReady ? " (Offline)" : "")
            : "Mic off";
  $("privacy").classList.toggle("on", (wake && !wakePaused) || listening);
  $("state").textContent = d.startingMic
    ? "Starting voice…"
    : d.muted
      ? "Muted"
      : wakePaused
        ? "Wake paused"
        : lab
          ? "Testing Rose"
          : listening
            ? "Listening…"
            : d.active
              ? "Working…"
              : wake
                ? "Say “Hey Rose”"
                : d.wakeError
                  ? "Hey Rose could not start"
                  : "What can I do for you?";
  $("hint").textContent = d.startingMic
    ? "Wait for Listening before speaking."
    : d.muted
      ? "Nothing you say reaches the AI. Tap Space once to unmute."
      : wakePaused
        ? {
            muted: "Windows microphone is muted. Unmute to resume Hey Rose.",
            locked: "PC locked or away. Hey Rose resumes automatically when you return.",
            fullscreen: "Fullscreen app open. Hey Rose resumes when you leave fullscreen.",
          }[d.wakePaused] || "Hey Rose is paused automatically."
        : d.whistleDownloading
          ? `Setting up offline Hey Rose (${d.whistlePercent || 0}%)…`
          : lab
            ? "Scripted offline session"
            : d.voice
              ? "Voice and screen sharing active"
              : dictating
                ? "Speak one English command."
                : d.wake === "awake"
                  ? "Try “open calculator”, “open downloads”, or “scroll down”."
                  : wake
                    ? d.wake === "armed"
                      ? "Wake to start AI voice, or say “Hey Rose, <command>”."
                      : "Follow up within 30 seconds without repeating Hey Rose."
                    : d.wakeError || "Type a command or use the microphone.";
  $("wave").classList.toggle("active", !!(listening || d.active || lab));
  const micModel =
    d.provider === "chatgpt" &&
    d.direct &&
    (d.chatAudioModels?.includes(d.model) ? d.model : d.chatAudioModels?.[0]);
  $("mic").title = micModel
    ? "Start voice and share screen with " + micModel
    : d.direct
      ? "Start AI voice and share screen"
      : "Dictate one English command";
  if (micModel && micModel !== d.model)
    $("detail").textContent = "Text: " + d.model + " · Voice: " + micModel;
  for (const b of all("[data-start]"))
    b.textContent = wake ? "Turn off Hey Rose" : "Enable “Hey Rose”";
  if ($("mode") && (d.wakeMode === "local" || d.wakeMode === "live")) {
    $("mode").value = d.wakeMode;
  }
  if ($("downloadWhistle")) {
    $("downloadWhistle").disabled = !!d.whistleDownloading || !!d.whistleReady;
    $("downloadWhistle").textContent = d.whistleDownloading
      ? `Downloading… ${d.whistlePercent || 0}%`
      : d.whistleReady
        ? "Offline Speech Ready (19 MB)"
        : "Download Offline Speech (19 MB)";
  }
  if ($("whistleStatus")) {
    $("whistleStatus").textContent = d.whistleDownloading
      ? `Downloading & verifying SHA-256… ${d.whistlePercent || 0}%`
      : d.whistleReady
        ? "Offline Whistle engine verified (WASAPI + VAD). No Windows Speech pack required."
        : "Optional 19 MB offline Whistle engine (works without Windows Speech or Privacy toggles).";
  }
  $("mode").disabled = wake;
  $("liveReplies").checked = d.liveReplies !== false;
  if (d.kind === "heard") {
    $("hint").textContent = "Heard · " + d.text;
    return;
  }
  if (d.kind === "dictating" && d.text.startsWith("Say your"))
    $("hint").textContent = d.text;
  if (d.text) {
    const row = document.createElement("div"),
      time = document.createElement("time");
    row.textContent = d.text;
    row.className = d.kind;
    time.textContent = new Date().toLocaleTimeString("en-GB");
    row.append(time);
    $("feed").prepend(row);
    if ($("feed").children.length > 60) $("feed").lastChild.remove();
    $("latest").textContent = d.text + "  ›";
    if (d.kind === "error" || d.text.startsWith("Try open")) toast(d.text);
  }
}
async function action(op, data) {
  if (op !== "state") stopMicCheck();
  try {
    const d = await pilot.send(op, data);
    if (typeof d === "string") {
      toast(d);
      return false;
    }
    if (d) paint(d);
    return true;
  } catch {
    toast("Could not complete that action. Check Settings.");
    return false;
  }
}
pilot.watch(paint);
$("routine").onchange = async () => {
  await action("routine", $("routine").checked);
  await action("state");
};
for (const id of ["chooseFile", "showFile", "forgetFile"])
  $(id).onclick = () => action(id);
pilot.transcript((s) => {
  tab("home");
  $("prompt").value = s;
  $("prompt").focus();
});
for (const b of all("[data-tab]")) b.onclick = () => tab(b.dataset.tab);
for (const b of all("[data-op]")) b.onclick = () => action(b.dataset.op);
for (const b of all("[data-theme]"))
  b.onclick = () => action("theme", b.dataset.theme);
for (const b of all("[data-text]"))
  b.onclick = () => {
    $("prompt").value = b.dataset.text;
    $("prompt").focus();
  };
const dialog = document.querySelector("dialog");
for (const b of all("[data-start]"))
  b.onclick = () => {
    if (current.wake !== "off") return action("stop");
    if ($("mode").value === "live" && !current.configured) {
      toast("Connect an AI provider first, or choose Local commands.");
      tab("models");
      return;
    }
    $("consent").textContent =
      $("mode").value === "live"
        ? "Rose listens locally on this PC. Saying “Hey Rose” lets you speak a command to your AI, or opens live voice when supported."
        : "Your mic stays on locally until Stop. After “Hey Rose”, recognized app and navigation commands run automatically. Nearby voices can trigger actions. Say “go to sleep” for standby.";
    dialog.showModal();
  };
$("cancel").onclick = () => dialog.close();
$("allow").onclick = () => {
  dialog.close();
  tab("home");
  action("wake", $("mode").value);
};
$("mode").onchange = () => {
  modeChosen = true;
  mode();
};
$("sound").onchange = () => action("sound", $("sound").checked);
mode();
$("speak").onchange = () => action("speak", $("speak").checked);
for (const id of ["spaceShortcuts", "shareDesktop", "topBar"])
  $(id)?.addEventListener("change", async () => {
    if (!(await action(id, $(id).checked))) $(id).checked = !!current[id];
  });
$("liveReplies").onchange = () =>
  action("liveReplies", $("liveReplies").checked);
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText("http://localhost:11434/v1");
    toast("Copied http://localhost:11434/v1");
  } catch {
    toast("http://localhost:11434/v1");
  }
};
$("clear").onclick = () => {
  $("feed").replaceChildren();
  $("latest").textContent = "View activity";
};
$("saveLock")?.addEventListener("click", () =>
  action("set-lock", {
    privateApp: $("privateApp")?.value || "",
    excludeApps: $("excludeApps")?.value || "",
  }),
);
$("addNote")?.addEventListener("click", async () => {
  const appName = $("noteApp")?.value?.trim();
  const note = $("noteText")?.value?.trim();
  if (!appName || !note) return toast("Enter both an app name and a note.");
  if (await action("note-add", { appName, note })) $("noteText").value = "";
});
$("downloadWhistle")?.addEventListener("click", () => action("download-whistle"));
document.querySelector("form").onsubmit = async (e) => {
  e.preventDefault();
  const v = $("prompt").value;
  if (v.trim() && (await action("send", v)) && $("prompt").value === v)
    $("prompt").value = "";
};
document.onkeydown = (e) => {
  if (e.key === "Escape" && !dialog.open) action("stop");
};
action("state");
