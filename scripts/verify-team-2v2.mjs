import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";

const keyFile = process.env.SKETCHFY_SUPABASE_INFO_PATH ?? "C:/Users/dan18/OneDrive/바탕 화면/Keys/Supabase Info.txt";
const raw = await readFile(keyFile, "utf8");
const setting = (names) => names.map((name) => raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"))?.[1]?.trim()).find(Boolean) ?? null;
const url = setting(["SUPABASE_URL"]);
const publishableKey = setting(["SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]);
const serviceKey = setting(["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"]);
if (!url || !publishableKey || !serviceKey) throw new Error("TEAM_TEST_CONFIGURATION_UNAVAILABLE");

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const stamp = `${Date.now()}-${randomBytes(4).toString("hex")}`;
const password = `${randomBytes(24).toString("base64url")}Aa1!`;
const users = [];
let roomId = null;

async function cleanupOrphanedVerificationUsers() {
  let page = 1;
  for (;;) {
    const listed = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (listed.error) throw new Error("TEAM_TEST_RESIDUE_AUDIT_FAILED");
    const matches = (listed.data.users ?? []).filter((user) => /^sketchfy_team_verify_[0-9]+-[a-f0-9]+_[0-3]@example\.test$/i.test(user.email ?? ""));
    for (const user of matches) {
      await admin.from("sketchfy_profiles").delete().eq("id", user.id);
      const removed = await admin.auth.admin.deleteUser(user.id);
      if (removed.error) throw new Error("TEAM_TEST_RESIDUE_DELETE_FAILED");
    }
    if ((listed.data.users ?? []).length < 200) return;
    page += 1;
  }
}

async function cleanup() {
  if (roomId) {
    const roomRemoval = await admin.from("sketchfy_rooms").delete().eq("id", roomId);
    if (roomRemoval.error) throw new Error("TEAM_TEST_ROOM_CLEANUP_FAILED");
  }
  for (const user of users) {
    const profileRemoval = await admin.from("sketchfy_profiles").delete().eq("id", user.id);
    if (profileRemoval.error) throw new Error("TEAM_TEST_PROFILE_CLEANUP_FAILED");
    const userRemoval = await admin.auth.admin.deleteUser(user.id);
    if (userRemoval.error) throw new Error("TEAM_TEST_USER_CLEANUP_FAILED");
  }
}

try {
  await cleanupOrphanedVerificationUsers();
  for (let index = 0; index < 4; index += 1) {
    const email = `sketchfy_team_verify_${stamp}_${index}@example.test`;
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { is_test: true } });
    if (created.error || !created.data.user) throw new Error(`TEAM_TEST_CREATE_USER_${index}`);
    const id = created.data.user.id;
    const testUser = { id, client: null };
    users.push(testUser);
    const nickname = `Team${index + 1}`;
    const profile = await admin.from("sketchfy_profiles").insert({
      id,
      nickname,
      nickname_normalized: nickname.toLowerCase(),
      preferred_language: "ko",
      native_language: "ko",
    });
    if (profile.error) throw new Error(`TEAM_TEST_PROFILE_${index}`);
    const client = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const signedIn = await client.auth.signInWithPassword({ email, password });
    if (signedIn.error || !signedIn.data.session) throw new Error(`TEAM_TEST_SIGNIN_${index}`);
    testUser.client = client;
  }

  const host = users[0];
  const createdRoom = await host.client.rpc("sketchfy_create_room", {
    p_name: `Team Verify ${stamp}`,
    p_visibility: "private",
    p_password: "team-test-pass",
    p_max_players: 4,
    p_rounds_total: 2,
    p_round_seconds: 60,
    p_category: "all",
    p_language: "global",
    p_region: "global",
    p_quick_match: false,
    p_game_mode: "team",
    p_learning_level: null,
    p_allow_translation_answer: false,
    p_hint_mode: "progressive",
  });
  if (createdRoom.error || !createdRoom.data) throw new Error(`TEAM_TEST_CREATE_ROOM:${createdRoom.error?.message ?? "EMPTY"}`);
  roomId = createdRoom.data;
  const roomRead = await admin.from("sketchfy_rooms").select("code").eq("id", roomId).single();
  if (roomRead.error || !roomRead.data) throw new Error("TEAM_TEST_ROOM_READ");
  for (const participant of users.slice(1)) {
    const joined = await participant.client.rpc("sketchfy_join_room", { p_code: roomRead.data.code, p_password: "team-test-pass", p_language: "global" });
    if (joined.error) throw new Error("TEAM_TEST_JOIN");
  }
  const roster = await admin.from("sketchfy_room_members").select("user_id,team_key").eq("room_id", roomId).is("left_at", null);
  if (roster.error || roster.data?.filter((member) => member.team_key === "red").length !== 2 || roster.data?.filter((member) => member.team_key === "blue").length !== 2) throw new Error("TEAM_TEST_BALANCE");
  for (const participant of users.slice(1)) {
    const ready = await participant.client.rpc("sketchfy_set_ready", { p_room_id: roomId, p_ready: true });
    if (ready.error) throw new Error("TEAM_TEST_READY");
  }
  const started = await host.client.rpc("sketchfy_start_game", { p_room_id: roomId });
  if (started.error || !started.data) throw new Error("TEAM_TEST_START");
  let activeRoom = await admin.from("sketchfy_rooms").select("status,current_round_id,current_drawer_id").eq("id", roomId).single();
  if (activeRoom.error || activeRoom.data?.status !== "playing" || !activeRoom.data.current_round_id || !activeRoom.data.current_drawer_id) throw new Error("TEAM_TEST_PLAYING");
  const round = await admin.from("sketchfy_rounds").select("id,word_id,drawer_id,status").eq("id", activeRoom.data.current_round_id).single();
  const word = await admin.from("sketchfy_words").select("word_ko").eq("id", round.data?.word_id ?? -1).single();
  const guesser = users.find((participant) => participant.id !== round.data?.drawer_id);
  if (!round.data || !word.data || !guesser) throw new Error("TEAM_TEST_ROUND_DATA");
  const guess = await guesser.client.rpc("sketchfy_submit_guess", { p_room_id: roomId, p_round_id: round.data.id, p_guess: word.data.word_ko, p_language: "ko", p_hint_stage: 0 });
  if (guess.error || !guess.data?.[0]?.is_correct) throw new Error(`TEAM_TEST_CORRECT_GUESS:${guess.error?.message ?? guess.data?.[0]?.message ?? "EMPTY"}`);
  const finishedRound = await admin.from("sketchfy_rounds").select("status").eq("id", round.data.id).single();
  if (finishedRound.data?.status !== "finished") throw new Error("TEAM_TEST_FIRST_CORRECT_ENDS_ROUND");
  const next = await host.client.rpc("sketchfy_start_next_round", { p_room_id: roomId });
  if (next.error || !next.data) throw new Error("TEAM_TEST_NEXT_ROUND");
  activeRoom = await admin.from("sketchfy_rooms").select("current_drawer_id").eq("id", roomId).single();
  const drawerTeams = await admin.from("sketchfy_room_members").select("user_id,team_key").eq("room_id", roomId);
  const firstTeam = roster.data.find((member) => member.user_id === round.data.drawer_id)?.team_key;
  const secondTeam = drawerTeams.data?.find((member) => member.user_id === activeRoom.data?.current_drawer_id)?.team_key;
  if (!firstTeam || !secondTeam || firstTeam === secondTeam) throw new Error("TEAM_TEST_ALTERNATING_DRAWER_TEAM");
  process.stdout.write("2v2 verification passed: balance, start gate, first correct end, and alternating drawer teams.\n");
} finally {
  await cleanup();
}
