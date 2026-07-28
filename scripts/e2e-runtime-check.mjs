import fs from 'fs';
import path from 'path';
import process from 'process';
import { createClient } from '@supabase/supabase-js';

function readEnv(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const values = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx < 0) continue;
    const key = trimmed.slice(0, idx);
    const value = trimmed.slice(idx + 1);
    values[key] = value;
  }
  return values;
}

const envFile = path.join(process.cwd(), '.env.local');
const fileEnv = fs.existsSync(envFile) ? readEnv(envFile) : {};
const env = { ...process.env, ...fileEnv };

const url = env.VITE_SUPABASE_URL;
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY');
}

const random = Math.random().toString(36).slice(2, 9);
const suffix = `${Date.now().toString(36)}${random}`.slice(0, 12);
const userA = env.E2E_USER_A;
const userB = env.E2E_USER_B;
const passwordA = env.E2E_PASSWORD_A || env.E2E_TEST_PASSWORD;
const passwordB = env.E2E_PASSWORD_B || env.E2E_TEST_PASSWORD;
if (!userA || !userB || !passwordA || !passwordB) {
  throw new Error('Existing E2E_USER_A/E2E_USER_B and E2E_PASSWORD_A/E2E_PASSWORD_B are required');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function signInExisting(client, email, password) {
  const signin = await client.auth.signInWithPassword({ email, password });
  if (signin.error) return { error: signin.error, steps: ['signin_failed'] };
  return { user: signin.data.user, session: signin.data.session, steps: ['signin_ok'] };
}

async function rpc(client, fn, args) {
  const r = await client.rpc(fn, args);
  return { data: r.data, error: r.error ? r.error.message : null };
}

async function run() {
  const report = {
    timestamp: new Date().toISOString(),
    steps: [],
    users: { a: {}, b: {} },
  };

  const clientA = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const clientB = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });

  const authA = await signInExisting(clientA, userA, passwordA);
  const authB = await signInExisting(clientB, userB, passwordB);
  report.steps.push('AUTH');

  if (authA.error || authB.error) {
    throw new Error(`AUTH_ERROR:${authA.error?.message ?? authB.error?.message}`);
  }
  const [profileA, profileB] = await Promise.all([
    clientA.from('sketchfy_profiles').select('id').eq('id', authA.user.id).maybeSingle(),
    clientB.from('sketchfy_profiles').select('id').eq('id', authB.user.id).maybeSingle(),
  ]);
  if (profileA.error || !profileA.data || profileB.error || !profileB.data) {
    throw new Error('EXISTING_E2E_PROFILE_REQUIRED');
  }
  report.steps.push('PROFILES_CONFIRMED');

  const room = await rpc(clientA, 'sketchfy_create_room', {
    p_name: `e2e-room-${suffix}`,
    p_visibility: 'public',
    p_password: null,
    p_max_players: 8,
    p_rounds_total: 2,
    p_round_seconds: 90,
    p_category: 'daily',
    p_language: 'global',
    p_region: 'global',
    p_quick_match: false,
    p_game_mode: 'classic',
    p_learning_level: null,
    p_allow_translation_answer: false,
    p_hint_mode: 'progressive',
  });
  if (room.error) throw new Error(`CREATE_ROOM_ERROR:${room.error}`);
  report.steps.push('ROOM_CREATED');
  report.roomId = room.data;

  const roomRows = await clientA.from('sketchfy_rooms').select('id,code,host_id,current_drawer_id,status').eq('id', room.data).single();
  if (roomRows.error) throw new Error(`ROOM_ROW_FETCH:${roomRows.error.message}`);
  const roomCode = roomRows.data.code;
  report.roomCode = roomCode;

  const join = await rpc(clientB, 'sketchfy_join_room', { p_code: roomCode, p_password: null, p_language: 'global' });
  if (join.error) throw new Error(`JOIN_ROOM_ERROR:${join.error}`);
  report.steps.push('ROOM_JOINED');

  await sleep(500);
  report.ready = {
    a: (await rpc(clientA, 'sketchfy_set_ready', { p_room_id: room.data, p_ready: true })).error,
    b: (await rpc(clientB, 'sketchfy_set_ready', { p_room_id: room.data, p_ready: true })).error,
  };

  const start = await rpc(clientA, 'sketchfy_start_game', { p_room_id: room.data });
  if (start.error) throw new Error(`START_GAME:${start.error}`);
  report.steps.push('GAME_STARTED');

  const roomNow = await clientA.from('sketchfy_rooms').select('current_round_id,current_drawer_id').eq('id', room.data).single();
  if (roomNow.error) throw new Error(`ROOM_NOW:${roomNow.error.message}`);
  report.currentDrawerId = roomNow.data.current_drawer_id;
  const guesserId = roomNow.data.current_drawer_id === report.users.a.id ? report.users.b.id : report.users.a.id;
  report.guesserId = guesserId;

  const roundNow = await clientA.from('sketchfy_rounds').select('id,word_id,status').eq('id', roomNow.data.current_round_id).single();
  if (roundNow.error) throw new Error(`ROUND_NOW:${roundNow.error.message}`);
  const roundId = roundNow.data.id;
  const wordId = roundNow.data.word_id;
  report.currentRoundId = roundId;
  report.roundWordId = wordId;

  const aCurrent = await rpc(clientA, 'sketchfy_get_current_word', { p_room_id: room.data, p_language: 'global' });
  const bCurrent = await rpc(clientB, 'sketchfy_get_current_word', { p_room_id: room.data, p_language: 'global' });

  report.currentWordVisibility = {
    drawerHasWord: !!aCurrent.data?.[0]?.word,
    guesserHasWord: !!bCurrent.data?.[0]?.word,
    guesserHasWordKo: !!bCurrent.data?.[0]?.word_ko,
    guesserHasWordEn: !!bCurrent.data?.[0]?.word_en,
  };

  const hint = await rpc(clientA, 'sketchfy_get_learning_hint', { p_room_id: room.data, p_round_id: roundId });
  report.learningHint = hint.error ? `error:${hint.error}` : `ok:${(hint.data ?? []).length}`;

  const before = await clientA.from('sketchfy_room_members').select('user_id,score').eq('room_id', room.data).in('user_id', [report.users.a.id, report.users.b.id]);
  const beforeScore = new Map((before.data ?? []).map((r) => [r.user_id, Number(r.score || 0)]));

  const beforeEvents = await clientA.from('sketchfy_learning_events').select('id', { count: 'exact' }).eq('user_id', guesserId).in('event_type', ['guessed_wrong', 'guessed_correct', 'saved_to_vocabulary', 'marked_easy', 'marked_hard']);

  const wrongClient = guesserId === report.users.a.id ? clientA : clientB;
  const correctClient = guesserId === report.users.a.id ? clientA : clientB;
  const visibleAnswer = (aCurrent.data?.[0]?.word_en || aCurrent.data?.[0]?.word_ko || aCurrent.data?.[0]?.word || '').split('/')[0].trim();

  report.guessWrong = await rpc(wrongClient, 'sketchfy_submit_guess', {
    p_room_id: room.data,
    p_round_id: roundId,
    p_guess: `wrong_${random}`,
    p_language: 'global',
  });

  report.guessCorrect = await rpc(correctClient, 'sketchfy_submit_guess', {
    p_room_id: room.data,
    p_round_id: roundId,
    p_guess: visibleAnswer || 'fallback',
    p_language: 'global',
  });

  await sleep(500);

  const after = await clientA.from('sketchfy_room_members').select('user_id,score').eq('room_id', room.data).in('user_id', [report.users.a.id, report.users.b.id]);
  const afterScore = new Map((after.data ?? []).map((r) => [r.user_id, Number(r.score || 0)]));
  report.scoreDelta = {
    a: (afterScore.get(report.users.a.id) || 0) - (beforeScore.get(report.users.a.id) || 0),
    b: (afterScore.get(report.users.b.id) || 0) - (beforeScore.get(report.users.b.id) || 0),
  };

  report.saveVocabulary = await rpc(correctClient, 'sketchfy_save_vocabulary', {
    p_room_id: room.data,
    p_round_id: roundId,
    p_word_id: wordId,
  });

  report.markWordDifficulty = await rpc(correctClient, 'sketchfy_mark_word_difficulty', {
    p_room_id: room.data,
    p_round_id: roundId,
    p_word_id: wordId,
    p_mark: 'easy',
  });

  report.learningProgress = await rpc(correctClient, 'sketchfy_get_learning_progress', { p_user_id: guesserId });
  report.learningSummary = await rpc(correctClient, 'sketchfy_get_round_learning_summary', { p_room_id: room.data, p_round_id: roundId });

  const nextRound = await rpc(clientA, 'sketchfy_start_next_round', { p_room_id: room.data });
  report.startNextRound = nextRound.error || 'ok';

  const newDrawerTarget = report.users.a.id;
  const transfer = await rpc(clientA, 'sketchfy_transfer_host', { p_room_id: room.data, p_user_id: newDrawerTarget });
  report.transferHost = transfer.error || 'ok';

  report.finishRound = await rpc(clientA, 'sketchfy_finish_round', { p_room_id: room.data }).then((r) => r.error || 'ok');
  report.finishGame = await rpc(clientA, 'sketchfy_finish_game', { p_room_id: room.data }).then((r) => r.error || 'ok');

  report.leave = {
    a: await rpc(clientA, 'sketchfy_leave_room', { p_room_id: room.data }),
    b: await rpc(clientB, 'sketchfy_leave_room', { p_room_id: room.data }),
  };

  report.realtime = { strokeToA: false, undoToA: false, clearToA: false, connectError: null };
  try {
    const rtA = clientA.channel(`sketchfy:room:${room.data}`, { config: { presence: { key: report.users.a.id } } });
    const rtB = clientB.channel(`sketchfy:room:${room.data}`, { config: { presence: { key: report.users.b.id } } });

    rtA.on('presence', { event: 'sync' }, () => {});
    rtA.on('broadcast', { event: 'stroke' }, () => {
      report.realtime.strokeToA = true;
    });
    rtA.on('broadcast', { event: 'undo' }, () => {
      report.realtime.undoToA = true;
    });
    rtA.on('broadcast', { event: 'clear' }, () => {
      report.realtime.clearToA = true;
    });

    const waitSubscribe = async (channel) => {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('realtime_subscribe_timeout')), 15000);
        channel.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            clearTimeout(timer);
            resolve(true);
          }
          if (status === 'CLOSED') {
            clearTimeout(timer);
            reject(new Error('realtime_closed'));
          }
        });
      });
    };

    await Promise.all([waitSubscribe(rtA), waitSubscribe(rtB)]);

    await rtB.send({ type: 'broadcast', event: 'stroke', payload: { userId: report.users.b.id, points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] } });
    await rtB.send({ type: 'broadcast', event: 'undo', payload: { userId: report.users.b.id } });
    await rtB.send({ type: 'broadcast', event: 'clear', payload: { userId: report.users.b.id } });
    await sleep(700);

    await rtA.unsubscribe();
    await rtB.unsubscribe();
  } catch (err) {
    report.realtime.connectError = err.message;
  }

  const afterEvents = await clientA.from('sketchfy_learning_events').select('id', { count: 'exact' }).eq('user_id', guesserId).in('event_type', ['guessed_wrong', 'guessed_correct', 'saved_to_vocabulary', 'marked_easy', 'marked_hard']);
  report.learningEvents = {
    before: Number(beforeEvents.count || 0),
    after: Number(afterEvents.count || 0),
  };

  return report;
}

run().then((result) => {
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}).catch((err) => {
  process.stdout.write(JSON.stringify({ timestamp: new Date().toISOString(), success: false, error: err.message }) + '\n');
  process.exit(1);
});
