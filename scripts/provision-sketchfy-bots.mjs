import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!url || !secretKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY are required in the server-side process");
}

const bots = [
  { key: "atlas", email: "atlas-practice-bot@sketchfy.internal", nickname: "Atlas Bot", avatarSeed: "atlas-bot" },
  { key: "momo", email: "momo-practice-bot@sketchfy.internal", nickname: "Momo Bot", avatarSeed: "momo-bot" },
];

const admin = createClient(url, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function findOrCreateBot(bot) {
  let user;
  for (let page = 1; page <= 100; page += 1) {
    const { data: listed, error: listError } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (listError) throw new Error(`BOT_USER_LIST_FAILED:${listError.message}`);
    user = listed.users.find((candidate) => (
      candidate.user_metadata?.sketchfy_system_bot_key === bot.key
      || candidate.email?.toLowerCase() === bot.email
    ));
    if (user || listed.users.length < 1000) break;
  }
  if (!user) {
    const password = `${randomBytes(32).toString("base64url")}Aa1!`;
    const { data, error } = await admin.auth.admin.createUser({
      email: bot.email,
      password,
      email_confirm: true,
      user_metadata: { sketchfy_system_bot_key: bot.key, sketchfy_system_bot: true },
    });
    if (error || !data.user) {
      throw new Error(`BOT_USER_CREATE_FAILED:${bot.key}:${error?.status ?? "unknown"}`);
    }
    user = data.user;
  }

  const { error: metadataError } = await admin.auth.admin.updateUserById(user.id, {
    user_metadata: { ...user.user_metadata, sketchfy_system_bot_key: bot.key, sketchfy_system_bot: true },
  });
  if (metadataError) throw new Error(`BOT_USER_METADATA_FAILED:${bot.key}:${metadataError.status ?? "unknown"}`);

  const normalized = bot.nickname.toLowerCase();
  const { error: profileError } = await admin.from("sketchfy_profiles").upsert({
    id: user.id,
    nickname: bot.nickname,
    nickname_normalized: normalized,
    avatar_seed: bot.avatarSeed,
    preferred_language: "en",
    native_language: "en",
    timezone: "UTC",
    updated_at: new Date().toISOString(),
  }, { onConflict: "id" });
  if (profileError) throw new Error(`BOT_PROFILE_UPSERT_FAILED:${bot.key}`);

  const { error: identityError } = await admin.from("sketchfy_bot_identities").upsert({
    bot_key: bot.key,
    user_id: user.id,
    display_name: bot.nickname,
    avatar_seed: bot.avatarSeed,
    enabled: true,
    updated_at: new Date().toISOString(),
  }, { onConflict: "bot_key" });
  if (identityError) throw new Error(`BOT_IDENTITY_UPSERT_FAILED:${bot.key}`);
}

for (const bot of bots) {
  await findOrCreateBot(bot);
}

process.stdout.write(`Provisioned ${bots.length} labelled Sketchfy practice bots.\n`);
