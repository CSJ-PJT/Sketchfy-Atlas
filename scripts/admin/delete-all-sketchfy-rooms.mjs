import { createClient } from "@supabase/supabase-js";

const required = (value, name) => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Missing ${name}`);
  }
  return value.trim();
};

const config = {
  url: required(process.env.SKETCHFY_E2E_SUPABASE_URL, "SKETCHFY_E2E_SUPABASE_URL"),
  secretKey: required(process.env.SKETCHFY_E2E_SUPABASE_SECRET_KEY, "SKETCHFY_E2E_SUPABASE_SECRET_KEY"),
};

const admin = createClient(config.url, config.secretKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const dependentTables = [
  "sketchfy_learning_events",
  "sketchfy_messages",
  "sketchfy_game_results",
  "sketchfy_rounds",
  "sketchfy_room_members",
];

async function countRows(table, roomIds) {
  if (roomIds.length === 0) return 0;
  const { count, error } = await admin
    .from(table)
    .select("*", { count: "exact", head: true })
    .in("room_id", roomIds);
  if (error) throw new Error(`${table}: ${error.message}`);
  return count ?? 0;
}

async function deleteRows(table, roomIds) {
  if (roomIds.length === 0) return;
  const { error } = await admin.from(table).delete().in("room_id", roomIds);
  if (error) throw new Error(`${table}: ${error.message}`);
}

async function main() {
  const confirm = process.argv.includes("--confirm-all-rooms");
  const { data: rooms, error: roomError } = await admin.from("sketchfy_rooms").select("id");
  if (roomError) throw new Error(`sketchfy_rooms: ${roomError.message}`);

  const roomIds = (rooms ?? []).map((room) => room.id);
  const before = { rooms: roomIds.length };
  for (const table of dependentTables) before[table] = await countRows(table, roomIds);

  if (!confirm) {
    process.stdout.write(`${JSON.stringify({ mode: "preflight", before })}\n`);
    return;
  }

  if (roomIds.length > 0) {
    // Clear room-to-round references before removing the child rounds.
    const { error: prepareError } = await admin
      .from("sketchfy_rooms")
      .update({ current_round_id: null, current_drawer_id: null })
      .in("id", roomIds);
    if (prepareError) throw new Error(`sketchfy_rooms prepare: ${prepareError.message}`);

    for (const table of dependentTables) await deleteRows(table, roomIds);
    const { error: deleteRoomError } = await admin.from("sketchfy_rooms").delete().in("id", roomIds);
    if (deleteRoomError) throw new Error(`sketchfy_rooms delete: ${deleteRoomError.message}`);
  }

  const { count: remainingRooms, error: remainingRoomError } = await admin
    .from("sketchfy_rooms")
    .select("id", { count: "exact", head: true });
  if (remainingRoomError) throw new Error(`sketchfy_rooms verify: ${remainingRoomError.message}`);

  const after = { rooms: remainingRooms ?? 0 };
  for (const table of dependentTables) after[table] = await countRows(table, roomIds);
  if (after.rooms !== 0 || Object.values(after).some((count) => count !== 0)) {
    throw new Error("Verification failed: room records remain");
  }

  process.stdout.write(`${JSON.stringify({ mode: "deleted", before, after })}\n`);
}

main().catch((error) => {
  process.stderr.write(`Room cleanup failed: ${error.message}\n`);
  process.exitCode = 1;
});
