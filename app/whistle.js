const crypto = require("node:crypto");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");

// Cactus Compute's 19 MB offline speech engine + model, pinned by revision and
// SHA-256 and downloaded only when explicitly requested by the user.
const FILES = [
  {
    name: "whistle.cact",
    url: "https://huggingface.co/Cactus-Compute/whistle/resolve/ca5287601bef25af26dcf2e1b2bdc0843a7c19e5/whistle.cact",
    sha256: "b6e02f048568ac5d01a2042556c658061e699acbc0aa2a1439f52f3d461dffeb",
    max: 20 * 1024 * 1024,
  },
  {
    name: "needle.exe",
    url: "https://huggingface.co/Cactus-Compute/needle3/resolve/93e88ede867e4311c39151285e74df513e4b835b/windows-x86_64/needle.exe",
    sha256: "47cd411a022d22e393d87ce091848fd446e6d25df2ce31b12a7328337557c85b",
    max: 4 * 1024 * 1024,
  },
];

let verifiedStamp = null;

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

function statKey(dir) {
  try {
    return FILES.map((f) => {
      const st = fs.statSync(path.join(dir, f.name));
      return `${f.name}:${st.size}:${st.mtimeMs}`;
    }).join("|");
  } catch {
    return "";
  }
}

function hasWhistleFiles(dir) {
  if (!dir) return false;
  return FILES.every((f) => {
    try {
      const st = fs.statSync(path.join(dir, f.name));
      return st.isFile() && st.size > 0 && st.size <= f.max;
    } catch {
      return false;
    }
  });
}

async function verifyWhistle(dir) {
  if (!hasWhistleFiles(dir)) {
    verifiedStamp = null;
    return false;
  }
  const key = `${dir}|${statKey(dir)}`;
  if (verifiedStamp === key) return true;
  for (const f of FILES) {
    const actual = await sha256File(path.join(dir, f.name));
    if (actual !== f.sha256) {
      verifiedStamp = null;
      return false;
    }
  }
  verifiedStamp = key;
  return true;
}

async function downloadWhistle(
  dir,
  { request = fetch, onProgress = () => {}, signal } = {},
) {
  if (!dir) throw Error("Missing offline speech folder.");
  await fsp.mkdir(dir, { recursive: true });
  verifiedStamp = null;

  for (let i = 0; i < FILES.length; i++) {
    const file = FILES[i];
    const target = path.join(dir, file.name);
    if (fs.existsSync(target) && (await sha256File(target)) === file.sha256) {
      continue;
    }

    onProgress({ file: file.name, index: i, count: FILES.length, received: 0, total: 0, percent: Math.round((i / FILES.length) * 100) });
    const response = await request(file.url, {
      redirect: "follow",
      signal: signal || AbortSignal.timeout(120000),
    });
    if (response.url && !response.url.startsWith("https://")) {
      throw Error("Download redirected away from HTTPS.");
    }
    if (!response.ok || !response.body) {
      throw Error(`Could not download ${file.name} (${response.status}).`);
    }

    const total = Number(response.headers?.get?.("content-length")) || 0;
    const part = target + ".part";
    const hash = crypto.createHash("sha256");
    let received = 0;
    const out = fs.createWriteStream(part);
    try {
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = Buffer.from(value);
        received += chunk.length;
        if (received > file.max) {
          throw Error(`${file.name} exceeded the expected size limit.`);
        }
        hash.update(chunk);
        await new Promise((resolve, reject) =>
          out.write(chunk, (err) => (err ? reject(err) : resolve())),
        );
        const filePct = total > 0 ? received / total : 0;
        const overall = Math.min(99, Math.round(((i + filePct) / FILES.length) * 100));
        onProgress({ file: file.name, index: i, count: FILES.length, received, total, percent: overall });
      }
      await new Promise((resolve) => out.end(resolve));
      if (hash.digest("hex") !== file.sha256) {
        throw Error(`Checksum mismatch for ${file.name}. Deleted corrupted file.`);
      }
      await fsp.rename(part, target);
    } catch (err) {
      out.destroy();
      await fsp.rm(part, { force: true }).catch(() => {});
      throw err;
    }
  }
  verifiedStamp = `${dir}|${statKey(dir)}`;
  onProgress({ file: FILES.at(-1).name, index: FILES.length, count: FILES.length, received: 1, total: 1, percent: 100 });
  return dir;
}

module.exports = {
  FILES,
  hasWhistleFiles,
  verifyWhistle,
  downloadWhistle,
};
