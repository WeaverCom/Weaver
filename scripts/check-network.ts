/**
 * Network audit: Weaver runs no server and sends nothing by itself. This check keeps it that way by failing
 * when code that can talk to the network appears anywhere except the few places that are meant to, each of
 * which only runs when the user sets it up or asks for it:
 *
 *   - the assistant and AI translation (the user's own API key, sent to the provider they chose);
 *   - the user's own Firebase project (sync and campaigns, only when they connect it);
 *   - pack registries the user added (downloads only, checked against SHA-256);
 *   - the update check (reads the latest release from GitHub; nothing is sent);
 *   - the service worker check in websiteUpdates.ts (the page's own sw.js, same origin);
 *   - tonight's table (devices of the same network connected to each other, after people scan each other's codes;
 *     no server takes part, and none may be named: `iceServers` stays empty).
 *
 * Requests that write to a server (POST, PUT, PATCH, DELETE) are only allowed for the user's own Firebase;
 * the AI SDKs send theirs internally. The desktop side (Rust) must not open sockets or listen on a port.
 *
 *   npm run audit:network
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "..");

/** Files allowed to reach the network, and why. Paths relative to the repo root. */
const NETWORK_ALLOWED: Record<string, string> = {
  "src/agent/providers/anthropic.ts": "assistant (user's own key)",
  "src/agent/providers/openai.ts": "assistant (user's own key or local server)",
  "src/agent/providers/gemini.ts": "assistant (user's own key)",
  "src/agent/providers/index.ts": "assistant provider loader",
  "src/agent/translate.ts": "AI translation of packs (user's own key)",
  "src/platform/firebase.ts": "user's own Firebase (sync, campaigns)",
  "src/core/registryClient.ts": "registry downloads (GET only)",
  "src/platform/updates.ts": "update check (GET only)",
  "src/platform/websiteUpdates.ts": "service worker check (same origin)",
  "src/platform/table.ts": "tonight's table (device to device on the local network, no server)",
  "src/platform/licenses.ts": "the app's own licenses.md (same origin)",
};

/** Files allowed to send write requests. */
const WRITES_ALLOWED = new Set(["src/platform/firebase.ts"]);

const NETWORK = [
  { re: /(?<![\w.$])fetch\s*\(/, what: "fetch()" },
  { re: /(?<!typeof\s)(?<![\w.$])fetch(?=\s*[,)}\]])/, what: "fetch passed as a value" },
  { re: /\bXMLHttpRequest\b/, what: "XMLHttpRequest" },
  { re: /\bWebSocket\b/, what: "WebSocket" },
  { re: /\bEventSource\b/, what: "EventSource" },
  { re: /\bsendBeacon\b/, what: "navigator.sendBeacon" },
  { re: /\bRTCPeerConnection\b/, what: "WebRTC" },
  { re: /from\s+["'](@anthropic-ai\/sdk|openai|@google\/genai|@tauri-apps\/plugin-http|axios|ky)["'/]/, what: "HTTP client library" },
  { re: /import\(\s*["'](@anthropic-ai\/sdk|openai|@google\/genai|@tauri-apps\/plugin-http|axios|ky)["']/, what: "HTTP client library" },
];
const WRITE = /method\s*:\s*["'`](POST|PUT|PATCH|DELETE)["'`]/i;
/** Connections between devices go through no one: not even a server that only tells a device its own address. */
const GO_BETWEEN = /\b(?:stuns?|turns?):[\w[]|iceServers\s*:(?!\s*\[\s*\])/i;
const FORM_ACTION = /<form\b[^>]*\baction\s*=/i;

/** Rust: no sockets, no HTTP clients or servers of our own (the updater plugin does its own signed GET). */
const RUST_FORBIDDEN = /\b(std::net|TcpListener|TcpStream|UdpSocket|reqwest|hyper|axum|actix|warp|tiny_http|ureq|tokio::net)\b/;
const RUST_CRATES_FORBIDDEN = /^\s*(reqwest|hyper|axum|actix-web|warp|tiny_http|ureq|tauri-plugin-http|tauri-plugin-websocket|tauri-plugin-localhost)\s*=/m;

function files(dir: string, ext: RegExp, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, ext, out);
    else if (ext.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

/** Drop comments so a mention in documentation doesn't count. Good enough for this code base's style. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const problems: string[] = [];

for (const file of files(join(root, "src"), /\.(ts|tsx)$/)) {
  const rel = relative(root, file).replaceAll("\\", "/");
  const text = code(readFileSync(file, "utf8"));
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    const at = `${rel}:${i + 1}`;
    if (!(rel in NETWORK_ALLOWED)) for (const { re, what } of NETWORK) if (re.test(line)) problems.push(`${at}: ${what} outside the allowed files`);
    if (WRITE.test(line) && !WRITES_ALLOWED.has(rel)) problems.push(`${at}: write request (${line.match(WRITE)![1]}) outside the user's own Firebase`);
    if (GO_BETWEEN.test(line)) problems.push(`${at}: a STUN or TURN server between devices`);
    if (FORM_ACTION.test(line)) problems.push(`${at}: <form action> would send data to a server`);
  });
}

for (const file of files(join(root, "src-tauri/src"), /\.rs$/)) {
  const rel = relative(root, file).replaceAll("\\", "/");
  code(readFileSync(file, "utf8"))
    .split("\n")
    .forEach((line, i) => {
      if (RUST_FORBIDDEN.test(line)) problems.push(`${rel}:${i + 1}: network code in the desktop app (${line.match(RUST_FORBIDDEN)![1]})`);
    });
}
const cargo = readFileSync(join(root, "src-tauri/Cargo.toml"), "utf8");
const crate = cargo.match(RUST_CRATES_FORBIDDEN);
if (crate) problems.push(`src-tauri/Cargo.toml: network crate "${crate[1]}"`);

// Every allowed file must still exist, so the list can't silently go stale.
for (const rel of Object.keys(NETWORK_ALLOWED)) {
  try {
    statSync(join(root, rel));
  } catch {
    problems.push(`${rel}: listed in scripts/check-network.ts but missing; remove it from the list`);
  }
}

if (problems.length) {
  console.error(`Network audit failed:\n  ${problems.join("\n  ")}`);
  console.error("\nIf this is intended, add the file to NETWORK_ALLOWED in scripts/check-network.ts with the reason, and say in PRIVACY.md what it sends.");
  process.exit(1);
}
console.log(`Network audit passed: network code only in ${Object.keys(NETWORK_ALLOWED).length} known files; write requests only to the user's own Firebase; no sockets in the desktop app.`);
