import { closeSync, openSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import {
  PROJECT_ROOT,
  SESSION_PATH,
  TMP_DIR,
  createTempUsers,
  readAdminConfig,
  updateSession,
} from "./create-temp-users.mjs";
import { cleanupTempUsers } from "./cleanup-temp-users.mjs";
import { runPhaseABrowser } from "./phase-a-browser.mjs";
import { runManualQaBrowser } from "./manual-qa-browser.mjs";
import { runLocalizedLearningBrowser } from "./localized-learning-browser.mjs";
import { runAtlas2Browser } from "./atlas2-browser.mjs";

function safeChildEnvironment() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/(SECRET|SERVICE_ROLE|PASSWORD)/i.test(name)),
  );
}

async function serverAvailable(url) {
  try {
    const response = await fetch(url, { redirect: "manual" });
    return response.status >= 200 && response.status < 500;
  } catch {
    return false;
  }
}

async function startLocalServer(baseUrl) {
  if (await serverAvailable(baseUrl)) return null;
  await mkdir(TMP_DIR, { recursive: true });
  const logFd = openSync(path.join(TMP_DIR, "vite-e2e.log"), "a");
  const child = spawn(
    "npm.cmd",
    ["exec", "vite", "preview", "--", "--host", "127.0.0.1", "--port", "4317", "--strictPort", "--base", "/sketchfy/"],
    {
      cwd: PROJECT_ROOT,
      env: safeChildEnvironment(),
      stdio: ["ignore", logFd, logFd],
      windowsHide: true,
      shell: true,
    },
  );
  const started = Date.now();
  while (Date.now() - started < 30_000) {
    if (await serverAvailable(baseUrl)) return { child, logFd };
    if (child.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  child.kill();
  closeSync(logFd);
  throw new Error("Local production preview did not become ready");
}

async function stopLocalServer(server) {
  if (!server) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(server.child.pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    });
  } else {
    server.child.kill();
  }
  closeSync(server.logFd);
}

async function main() {
  const phase = process.argv[2] ?? "phase-a";
  if (!["phase-a", "phase-b", "localized", "atlas2"].includes(phase)) throw new Error(`Unsupported E2E phase: ${phase}`);

  const config = await readAdminConfig({ removeAfterRead: true });
  let session = null;
  let server = null;
  let primaryError = null;

  try {
    const created = await createTempUsers(config);
    session = created.session;
    session.phase = phase;
    await updateSession(session);
    server = await startLocalServer(session.baseUrl);
    if (phase !== "atlas2") {
      const manualReport = await runManualQaBrowser(session);
      process.stdout.write(`Manual QA browser E2E ${manualReport.status}; ${manualReport.steps.length} recorded steps.\n`);
    }

    if (phase === "phase-a" || phase === "phase-b") {
      const report = await runPhaseABrowser(session, {
        onRoomJoined: async (currentSession) => {
          const { error } = await created.admin
            .from("sketchfy_rooms")
            .update({ is_test: true, updated_at: new Date().toISOString() })
            .eq("id", currentSession.roomId);
          if (error) throw new Error(`Unable to mark exact E2E room as test: ${error.message}`);
        },
      });
      process.stdout.write(`${phase === "phase-b" ? "Phase B" : "Phase A"} browser E2E ${report.status}; ${report.steps.length} recorded steps.\n`);
    }
    if (phase === "localized") {
      const localizedReport = await runLocalizedLearningBrowser(session, created.admin);
      process.stdout.write(`Localized Korean learning E2E ${localizedReport.status}; ${localizedReport.steps.length} recorded steps.\n`);
    }
    if (phase === "atlas2") {
      const atlasReport = await runAtlas2Browser(session);
      process.stdout.write(`Atlas 2 browser E2E ${atlasReport.status}; ${atlasReport.routes.length} routes and ${atlasReport.screenshots.length} screenshots.\n`);
    }
  } catch (error) {
    primaryError = error;
    process.stderr.write(`${phase === "localized" ? "Localized" : phase === "atlas2" ? "Atlas 2" : phase === "phase-b" ? "Phase B" : "Phase A"} browser E2E failed: ${error.message}\n`);
  } finally {
    await stopLocalServer(server);
    if (session) {
      try {
        await cleanupTempUsers(config, session, SESSION_PATH);
        process.stdout.write(`Temporary E2E users and exact run data cleaned for ${session.runId}.\n`);
      } catch (cleanupError) {
        process.stderr.write(`${cleanupError.message}\n`);
        if (!primaryError) primaryError = cleanupError;
      }
    }
    await rm(path.join(TMP_DIR, "vite-e2e.log"), { force: true }).catch(() => undefined);
    await rm(TMP_DIR, { recursive: false, force: true }).catch(() => undefined);
  }

  if (primaryError) throw primaryError;
}

main().catch((error) => {
  const message = String(error?.message ?? "Unknown E2E runner failure")
    .replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/g, "[redacted]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
  process.stderr.write(`E2E runner setup failed: ${message}\n`);
  process.exitCode = 1;
});
