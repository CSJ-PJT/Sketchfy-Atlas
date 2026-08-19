import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const TMP_DIR = process.env.SKETCHFY_E2E_TMP_DIR
  ? path.resolve(process.env.SKETCHFY_E2E_TMP_DIR)
  : path.join(PROJECT_ROOT, ".tmp");
export const ADMIN_CONFIG_PATH = path.join(TMP_DIR, "sketchfy-admin-config.json");
export const SESSION_PATH = path.join(TMP_DIR, "sketchfy-e2e-session.json");

function requiredString(value, name) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Missing ${name}`);
  }
  return value.trim();
}

export async function readAdminConfig({ removeAfterRead = true } = {}) {
  const fromEnvironment = {
    url: process.env.SKETCHFY_E2E_SUPABASE_URL,
    publishableKey: process.env.SKETCHFY_E2E_SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SKETCHFY_E2E_SUPABASE_SECRET_KEY,
  };
  if (fromEnvironment.url || fromEnvironment.publishableKey || fromEnvironment.secretKey) {
    return {
      url: requiredString(fromEnvironment.url, "SKETCHFY_E2E_SUPABASE_URL"),
      publishableKey: requiredString(fromEnvironment.publishableKey, "SKETCHFY_E2E_SUPABASE_PUBLISHABLE_KEY"),
      secretKey: requiredString(fromEnvironment.secretKey, "SKETCHFY_E2E_SUPABASE_SECRET_KEY"),
    };
  }
  const raw = await readFile(ADMIN_CONFIG_PATH, "utf8");
  const parsed = JSON.parse(raw);
  const config = {
    url: requiredString(parsed.url, "Supabase URL"),
    publishableKey: requiredString(parsed.publishableKey, "publishable key"),
    secretKey: requiredString(parsed.secretKey, "secret key"),
  };
  if (removeAfterRead) {
    await rm(ADMIN_CONFIG_PATH, { force: true });
  }
  return config;
}

export function createAdminClient({ url, secretKey }) {
  const adminFetch = (input, init = {}) => {
    const headers = new Headers(init.headers);
    if (headers.get("authorization") === `Bearer ${secretKey}`) {
      headers.delete("authorization");
    }
    return fetch(input, { ...init, headers });
  };

  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: adminFetch,
    },
  });
}

async function runAuthAdminOperation(config, operation) {
  let lastResult;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const admin = createAdminClient(config);
    lastResult = await operation(admin);
    if (!lastResult.error) return lastResult;
    const retryable =
      /invalid jwt|unable to parse or verify signature|fetch failed/i.test(lastResult.error.message) ||
      Number(lastResult.error.status) >= 500;
    if (!retryable || attempt === 4) return lastResult;
    await new Promise((resolve) => setTimeout(resolve, attempt * 200));
  }
  return lastResult;
}

export function deleteAdminUser(config, userId) {
  return runAuthAdminOperation(config, (admin) => admin.auth.admin.deleteUser(userId));
}

function strongPassword() {
  return `${randomBytes(30).toString("base64url")}Aa1!`;
}

function runStamp(now = new Date()) {
  const timestamp = now.toISOString().replace(/\D/g, "").slice(0, 14);
  return `${timestamp}-${randomBytes(4).toString("hex")}`;
}

async function writePrivateJson(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const nextPath = `${filePath}.next`;
  await writeFile(nextPath, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  await rename(nextPath, filePath);
}

export async function updateSession(session, sessionPath = SESSION_PATH) {
  await writePrivateJson(sessionPath, session);
}

export async function createTempUsers(config, sessionPath = SESSION_PATH, { persistSession = true, userCount = 2 } = {}) {
  if (!Number.isInteger(userCount) || userCount < 2 || userCount > 6) {
    throw new Error("TEMP_USER_COUNT_MUST_BE_2_TO_6");
  }
  const runId = runStamp();
  const mailStamp = runId.replace("-", "_");
  const nicknames = ["민준", "Alex", "하늘", "Mina", "도윤", "Sora"];
  const users = Array.from({ length: userCount }, (_, index) => {
    const role = String.fromCharCode("a".charCodeAt(0) + index);
    return {
      role,
      email: `sketchfy_browser_e2e_${role}_${mailStamp}@example.test`,
      password: strongPassword(),
      nickname: nicknames[index],
      preferredLanguage: "ko",
    };
  });
  const createdIds = [];

  try {
    for (const user of users) {
      const { data, error } = await runAuthAdminOperation(config, (userAdmin) =>
        userAdmin.auth.admin.createUser({
          email: user.email,
          password: user.password,
          email_confirm: true,
          user_metadata: {
            sketchfy_e2e_run_id: runId,
            sketchfy_e2e_role: user.role,
          },
        }),
      );
      if (error || !data.user) {
        throw new Error(`ADMIN_CREATE_USER_${user.role.toUpperCase()}:${error?.message ?? "NO_USER"}`);
      }
      user.id = data.user.id;
      createdIds.push(data.user.id);
    }

    const session = {
      schemaVersion: 1,
      runId,
      createdAt: new Date().toISOString(),
      baseUrl: process.env.SKETCHFY_E2E_BASE_URL ?? "http://127.0.0.1:4317/sketchfy",
      supabaseUrl: config.url,
      publishableKey: config.publishableKey,
      users,
      roomId: null,
      roomCode: null,
      artifactDir: null,
      phase: process.argv[2] ?? "phase-a",
    };
    if (persistSession) {
      await updateSession(session, sessionPath);
    }
    return { admin: createAdminClient(config), session };
  } catch (error) {
    for (const userId of createdIds.reverse()) {
      await deleteAdminUser(config, userId).catch(() => undefined);
    }
    await rm(sessionPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

async function main() {
  const config = await readAdminConfig();
  const { session } = await createTempUsers(config);
  process.stdout.write(`Temporary users created for run ${session.runId}; credentials stored in ignored temporary state.\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`Temporary user creation failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}
