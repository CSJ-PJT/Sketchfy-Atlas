import { createClient } from "@supabase/supabase-js";
import { createTempUsers, readAdminConfig } from "./create-temp-users.mjs";
import { cleanupTempUsers } from "./cleanup-temp-users.mjs";

function assert(condition, code) {
  if (!condition) throw new Error(code);
}

function clientFor(config) {
  return createClient(config.url, config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function rpc(client, name, args) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(`${name}:${error.message}`);
  return data ?? [];
}

async function main() {
  const config = await readAdminConfig({ removeAfterRead: false });
  let session = null;
  let primaryError = null;
  const report = { status: "FAIL", supportLocale: null, activities: null, correct: null, reviewQueue: false, sessionBound: false };

  try {
    const created = await createTempUsers(config, undefined, { persistSession: false });
    session = created.session;
    const learner = clientFor(config);
    const signIn = await learner.auth.signInWithPassword({
      email: session.users[0].email,
      password: session.users[0].password,
    });
    assert(!signIn.error && signIn.data.user, "LEARNER_SIGN_IN_FAILED");

    await rpc(learner, "sketchfy_create_profile", {
      p_nickname: "Learning QA",
      p_avatar_seed: null,
      p_country_code: null,
      p_preferred_language: "ko",
      p_timezone: "Asia/Seoul",
      p_native_language: "ja",
      p_learning_language: "ko",
      p_korean_level: "beginner",
    });

    const rows = await rpc(learner, "sketchfy_start_learning_session", { p_support_locale: "ja" });
    assert(rows.length === 5, "SESSION_NOT_FIVE_WORDS");
    const sessionId = rows[0]?.session_id;
    assert(sessionId && rows.every((row) => row.session_id === sessionId), "SESSION_ID_NOT_BOUND");
    assert(rows.every((row) => row.support_locale === "ja" && row.support_meaning && row.support_meaning !== row.word_ko), "JAPANESE_SUPPORT_CONTENT_INVALID");
    assert(new Set(rows.map((row) => row.word_id)).size === 5, "SESSION_WORDS_NOT_UNIQUE");
    assert(new Set(rows.map((row) => row.support_meaning)).size === 5, "DUPLICATE_SUPPORT_MEANINGS");

    const byKorean = new Map(rows.map((row) => [row.word_ko, row]));
    const distance = byKorean.get("거리");
    const noodles = byKorean.get("국수");
    const custom = byKorean.get("관습");
    const thatDay = byKorean.get("그날");
    const pottery = byKorean.get("도자기");
    assert(distance && noodles && custom && thatDay && pottery, "CURATED_FIVE_WORDS_MISSING");
    assert(!thatDay.example_ko.includes("이것은") && thatDay.example_ko.includes("그날"), "GENERIC_SENTENCE_PRESENT");

    const attempts = [
      { word_id: distance.word_id, activity_type: "typing", answer: distance.word_ko, hint_stage: 0, response_ms: 400, revealed: false },
      { word_id: noodles.word_id, activity_type: "typing", answer: noodles.word_ko, hint_stage: 0, response_ms: 450, revealed: false },
      { word_id: custom.word_id, activity_type: "typing", answer: custom.word_ko, hint_stage: 0, response_ms: 500, revealed: false },
      { word_id: thatDay.word_id, activity_type: "sentence", answer: "오답", hint_stage: 1, response_ms: 520, revealed: false },
      { word_id: pottery.word_id, activity_type: "typing", answer: pottery.word_ko, hint_stage: 0, response_ms: 460, revealed: false },
      { word_id: pottery.word_id, activity_type: "syllables", answer: "기자도", hint_stage: 0, response_ms: 430, revealed: false },
    ];
    const completionRows = await rpc(learner, "sketchfy_complete_learning_session", {
      p_session_id: sessionId,
      p_support_locale: "ja",
      p_attempts: attempts,
    });
    const completion = completionRows[0];
    assert(completion?.completed_activities === 6, "COMPLETED_COUNT_INVALID");
    assert(completion?.correct_activities === 4 && completion?.incorrect_activities === 2, "CORRECT_COUNT_INVALID");
    assert(completion.unique_words === 5, "UNIQUE_WORD_COUNT_INVALID");
    assert(completion.review_word_ids.includes(thatDay.word_id) && completion.review_word_ids.includes(pottery.word_id), "REVIEW_WORDS_MISSING");
    assert(!completion.remembered_word_ids.includes(thatDay.word_id) && !completion.remembered_word_ids.includes(pottery.word_id), "REMEMBERED_REVIEW_CONFLICT");
    assert(new Set([...completion.remembered_word_ids, ...completion.review_word_ids]).size === 5, "RESULT_WORDS_NOT_DEDUPED");

    const reviewQueue = await rpc(learner, "sketchfy_get_learning_review_queue", { p_support_locale: "ja", p_limit: 10 });
    assert(reviewQueue.some((word) => word.word_id === thatDay.word_id) && reviewQueue.some((word) => word.word_id === pottery.word_id), "PERSISTED_REVIEW_QUEUE_MISSING");

    const followUp = await rpc(learner, "sketchfy_start_learning_session", { p_support_locale: "ja" });
    assert(followUp.length === 5, "SCHEDULED_FOLLOW_UP_SESSION_NOT_READY");
    assert(new Set(followUp.map((word) => word.word_id)).size === 5, "FOLLOW_UP_SESSION_WORDS_NOT_UNIQUE");

    report.status = "PASS";
    report.supportLocale = "ja";
    report.activities = completion.completed_activities;
    report.correct = completion.correct_activities;
    report.reviewQueue = true;
    report.sessionBound = true;
  } catch (error) {
    primaryError = error;
  } finally {
    if (session) {
      try {
        await cleanupTempUsers(config, session);
      } catch (cleanupError) {
        if (!primaryError) primaryError = cleanupError;
      }
    }
  }

  process.stdout.write(`${JSON.stringify(report)}\n`);
  if (primaryError) {
    process.stderr.write(`Learning acceptance failed: ${primaryError.message}\n`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  process.stderr.write(`Learning acceptance failed: ${error.message}\n`);
  process.exitCode = 1;
});
