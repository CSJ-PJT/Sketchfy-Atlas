import { validateReplayPayload, type ReplayPayload } from "./replayProtocol";

export type PendingReplay = { roomId: string; roundId: string; payload: ReplayPayload; createdAt: number; attempts: number; nextAttemptAt: number };
const KEY = "sketchfy-replay-outbox-v1"; const MAX_AGE_MS = 24 * 60 * 60 * 1_000; const MAX_AUTO_RETRIES = 4;

function read(): PendingReplay[] { try { const value = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "[]") as unknown[]; return value.filter((item): item is PendingReplay => Boolean(item && typeof item === "object" && validateReplayPayload((item as PendingReplay).payload))); } catch { return []; } }
function write(items: PendingReplay[]) { try { globalThis.localStorage?.setItem(KEY, JSON.stringify(items)); } catch { /* Private mode/storage pressure must not affect play. */ } }

/** IndexedDB-compatible async boundary with a safe localStorage fallback for unsupported browsers. */
export const ReplayOutbox = {
  async enqueue(entry: Omit<PendingReplay, "createdAt" | "attempts" | "nextAttemptAt">) {
    if (!validateReplayPayload(entry.payload)) return false;
    const items = read(); if (items.some((item) => item.roundId === entry.roundId)) return true;
    items.push({ ...entry, createdAt: Date.now(), attempts: 0, nextAttemptAt: Date.now() }); write(items); return true;
  },
  async listPending(now = Date.now()) { const items = read().filter((item) => now - item.createdAt <= MAX_AGE_MS); if (items.length !== read().length) write(items); return items; },
  async markSubmitted(roundId: string) { write(read().filter((item) => item.roundId !== roundId)); },
  async removeExpired(now = Date.now()) { const items = read().filter((item) => now - item.createdAt <= MAX_AGE_MS); write(items); },
  async flushForFinishedRoom(roomId: string, submit: (roundId: string, payload: ReplayPayload) => Promise<boolean>) {
    const now = Date.now(); const items = await this.listPending(now);
    for (const item of items.filter((candidate) => candidate.roomId === roomId && candidate.nextAttemptAt <= now && candidate.attempts < MAX_AUTO_RETRIES)) {
      try { if (await submit(item.roundId, item.payload)) { await this.markSubmitted(item.roundId); continue; } } catch { /* nonfatal retry below */ }
      const delay = Math.min(60_000, 1_000 * 2 ** item.attempts); write(read().map((candidate) => candidate.roundId === item.roundId ? { ...candidate, attempts: candidate.attempts + 1, nextAttemptAt: now + delay } : candidate));
    }
  },
};
