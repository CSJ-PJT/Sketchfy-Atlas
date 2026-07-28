import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ADMIN_CONFIG_PATH,
  PROJECT_ROOT,
  SESSION_PATH,
  createAdminClient,
  deleteAdminUser,
  readAdminConfig,
} from "./create-temp-users.mjs";

const CLEANUP_FAILURE_PATH = path.join(PROJECT_ROOT, ".tmp", "sketchfy-e2e-cleanup-failed.json");

async function deleteByRoom(admin, table, roomId) {
  if (!roomId) return;
  const { error } = await admin.from(table).delete().eq("room_id", roomId);
  if (error) throw new Error(`${table}:${error.message}`);
}

async function markQuarantined(admin, roomId) {
  if (!roomId) return;
  await admin
    .from("sketchfy_rooms")
    .update({ is_test: true, status: "closed", updated_at: new Date().toISOString() })
    .eq("id", roomId);
}

export async function cleanupTempUsers(config, session, sessionPath = SESSION_PATH) {
  const admin = createAdminClient(config);
  const failures = [];
  const roomIds = [...new Set([...(session.roomIds ?? []), session.roomId].filter(Boolean))];
  const attempt = async (label, operation) => {
    try {
      await operation();
    } catch (error) {
      failures.push(`${label}:${error.message}`);
    }
  };

  for (const roomId of roomIds) {
    await attempt(`quarantine_${roomId}`, () => markQuarantined(admin, roomId));
    await attempt(`learning_events_${roomId}`, () => deleteByRoom(admin, "sketchfy_learning_events", roomId));
    await attempt(`messages_${roomId}`, () => deleteByRoom(admin, "sketchfy_messages", roomId));
    await attempt(`rounds_${roomId}`, () => deleteByRoom(admin, "sketchfy_rounds", roomId));
    await attempt(`game_results_${roomId}`, () => deleteByRoom(admin, "sketchfy_game_results", roomId));
    await attempt(`room_members_${roomId}`, () => deleteByRoom(admin, "sketchfy_room_members", roomId));
    await attempt(`room_${roomId}`, async () => {
      const { error } = await admin.from("sketchfy_rooms").delete().eq("id", roomId);
      if (error) throw error;
    });
  }

  const userIds = (session.users ?? []).map((user) => user.id).filter(Boolean);
  if (userIds.length) {
    await attempt("word_mastery", async () => {
      const { error } = await admin.from("sketchfy_word_mastery").delete().in("user_id", userIds);
      if (error) throw error;
    });
    await attempt("profiles", async () => {
      const { error } = await admin.from("sketchfy_profiles").delete().in("id", userIds);
      if (error) throw error;
    });
  }

  for (const user of [...(session.users ?? [])].reverse()) {
    if (!user.id) continue;
    await attempt(`auth_user_${user.role}`, async () => {
      const { error } = await deleteAdminUser(config, user.id);
      if (error && !/user not found/i.test(error.message)) throw error;
    });
  }

  await rm(sessionPath, { force: true }).catch(() => undefined);
  await rm(ADMIN_CONFIG_PATH, { force: true }).catch(() => undefined);

  if (failures.length) {
    await mkdir(path.dirname(CLEANUP_FAILURE_PATH), { recursive: true });
    await writeFile(
      CLEANUP_FAILURE_PATH,
      `${JSON.stringify({
        runId: session.runId,
        roomId: session.roomId,
        roomIds,
        userIds,
        failures,
        quarantined: Boolean(session.roomId),
      }, null, 2)}\n`,
      "utf8",
    );
    throw new Error(`Cleanup incomplete (${failures.length} operations)`);
  }

  await rm(CLEANUP_FAILURE_PATH, { force: true }).catch(() => undefined);
}

async function main() {
  const config = await readAdminConfig();
  let session;
  try {
    session = JSON.parse(await readFile(SESSION_PATH, "utf8"));
  } catch {
    const failure = JSON.parse(await readFile(CLEANUP_FAILURE_PATH, "utf8"));
    session = {
      runId: failure.runId,
      roomId: failure.roomId,
      users: (failure.userIds ?? []).map((id, index) => ({ id, role: index === 0 ? "a" : "b" })),
    };
  }
  await cleanupTempUsers(config, session);
  process.stdout.write(`Temporary E2E data cleaned for run ${session.runId}.\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
