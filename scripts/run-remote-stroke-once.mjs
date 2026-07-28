import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const keysPath = "C:\\Users\\dan18\\OneDrive\\바탕 화면\\Keys\\Supabase Info.txt";
const [project, index] = process.argv.slice(2);
const projects = new Set(["remote-chromium-390", "remote-chromium-412", "remote-chromium-1440"]);

if (!projects.has(project) || !/^\d+$/.test(index ?? "")) {
  throw new Error("Usage: node scripts/run-remote-stroke-once.mjs <remote-chromium-390|remote-chromium-412|remote-chromium-1440> <index>");
}

function readSetting(contents, name) {
  const match = contents.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"));
  if (!match?.[1]?.trim()) throw new Error(`Missing ${name} in protected Keys file`);
  return match[1].trim();
}

function redact(value, secrets) {
  let output = value;
  for (const secret of secrets) {
    if (secret) output = output.split(secret).join("[REDACTED]");
  }
  return output
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[REDACTED_JWT]");
}

async function checksum(relativePath) {
  const bytes = await readFile(path.join(root, relativePath));
  return createHash("sha256").update(bytes).digest("hex");
}

const keys = await readFile(keysPath, "utf8");
const config = {
  url: readSetting(keys, "SUPABASE_URL"),
  publishableKey: readSetting(keys, "SUPABASE_PUBLISHABLE_KEY"),
  secretKey: readSetting(keys, "SUPABASE_SECRET_KEY"),
};
const runDir = path.join(root, "artifacts", "remote-stroke", "runs", project, index.padStart(2, "0"));
await mkdir(runDir, { recursive: true });
const summaryPath = path.join(runDir, "summary.json");
const testStatusPath = path.join(runDir, "test-status.json");
const production = Object.fromEntries(await Promise.all([
  "src/lib/realtime/channel.ts",
  "src/features/canvas/SketchCanvas.tsx",
  "src/features/room/RoomPage.tsx",
].map(async (file) => [file, (await checksum(file)).slice(0, 8).toUpperCase()])));
const startedAt = new Date().toISOString();
const command = process.platform === "win32" ? "cmd.exe" : "npm";
const args = process.platform === "win32"
  ? ["/d", "/s", "/c", "npm.cmd run test:remote-stroke -- --project=" + project + " --workers=1 --retries=0"]
  : ["run", "test:remote-stroke", "--", `--project=${project}`, "--workers=1", "--retries=0"];
const child = spawn(command, args, {
  cwd: root,
  env: {
    ...process.env,
    SKETCHFY_E2E_SUPABASE_URL: config.url,
    SKETCHFY_E2E_SUPABASE_PUBLISHABLE_KEY: config.publishableKey,
    SKETCHFY_E2E_SUPABASE_SECRET_KEY: config.secretKey,
    REMOTE_STROKE_RUN_ID: `rs-${project.replace("remote-chromium-", "")}-${index.padStart(2, "0")}`,
    REMOTE_STROKE_TEST_STATUS_PATH: testStatusPath,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let stdout = "";
let stderr = "";
child.stdout.on("data", (chunk) => { stdout += chunk; });
child.stderr.on("data", (chunk) => { stderr += chunk; });
const { exitCode, timedOut } = await new Promise((resolve) => {
  let timeoutReached = false;
  const timer = setTimeout(() => {
    timeoutReached = true;
    child.kill();
  }, 170_000);
  child.once("close", (code) => {
    clearTimeout(timer);
    resolve({ exitCode: code ?? 1, timedOut: timeoutReached });
  });
});
let testStatus = { completedSteps: [], cleanupCompleted: false };
try { testStatus = JSON.parse(await readFile(testStatusPath, "utf8")); } catch { /* no authenticated test status was produced */ }
const summary = {
  runId: `rs-${project.replace("remote-chromium-", "")}-${index.padStart(2, "0")}`,
  project,
  index: Number(index),
  startedAt,
  endedAt: new Date().toISOString(),
  durationMs: Date.now() - Date.parse(startedAt),
  status: exitCode === 0 && !timedOut ? "PASS" : "FAIL",
  retries: 0,
  exitCode,
  timedOut,
  completedSteps: testStatus.completedSteps,
  cleanupCompleted: testStatus.cleanupCompleted,
  productionChecksumPrefix: production,
  output: redact(`${stdout}\n${stderr}`, [config.url, config.publishableKey, config.secretKey]).slice(-4000),
};
await writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
process.stdout.write(`Remote Stroke ${project} #${index}: ${summary.status} (${Math.round(summary.durationMs / 1000)}s)\n`);
process.exitCode = summary.status === "PASS" ? 0 : 1;
