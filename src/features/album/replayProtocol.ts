import type { PointerEventData } from "../../types/domain";

export const REPLAY_PROTOCOL_VERSION = 1;
export const MAX_REPLAY_BYTES = 180_000;
export const MAX_REPLAY_COMMANDS = 1_200;
export const REPLAY_COLORS = new Set(["#111827", "#ffffff", "#ef4444", "#f97316", "#facc15", "#22c55e", "#14b8a6", "#3b82f6", "#6366f1", "#8b5cf6", "#ec4899", "#92400e"]);

export type ReplayCommand =
  | { type: "stroke"; points: PointerEventData[] }
  | { type: "undo" }
  | { type: "clear" };

export type ReplayPayload = {
  protocolVersion: number;
  width: number;
  height: number;
  durationMs: number;
  commands: ReplayCommand[];
};

function byteLength(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

export function validateReplayPayload(value: unknown): ReplayPayload | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<ReplayPayload>;
  if (Object.keys(candidate).some((key) => !["protocolVersion", "width", "height", "durationMs", "commands"].includes(key))) return null;
  if (candidate.protocolVersion !== REPLAY_PROTOCOL_VERSION || !Array.isArray(candidate.commands)) return null;
  const { width, height, durationMs } = candidate;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width === undefined || height === undefined || width < 100 || width > 4096 || height < 100 || height > 4096) return null;
  if (!Number.isInteger(durationMs) || durationMs === undefined || durationMs < 0 || durationMs > 1_800_000) return null;
  if (candidate.commands.length > MAX_REPLAY_COMMANDS || byteLength(candidate) > MAX_REPLAY_BYTES) return null;
  for (const command of candidate.commands) {
    if (!command || typeof command !== "object" || !("type" in command)) return null;
    if (Object.keys(command).some((key) => key !== "type" && key !== "points")) return null;
    if (command.type === "undo" || command.type === "clear") continue;
    if (command.type !== "stroke" || !Array.isArray(command.points) || command.points.length < 2 || command.points.length > 400) return null;
    for (const point of command.points) {
      if (!point || typeof point !== "object" || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.pressure) || !Number.isFinite(point.size)) return null;
      if (Object.keys(point).some((key) => !["x", "y", "pressure", "color", "size", "tool"].includes(key))) return null;
      if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1 || point.pressure < 0 || point.pressure > 1 || point.size < 1 || point.size > 64) return null;
      if ((point.tool !== "pen" && point.tool !== "brush" && point.tool !== "eraser") || !REPLAY_COLORS.has(point.color)) return null;
    }
  }
  return candidate as ReplayPayload;
}

export function replayPayloadFromHistory(history: PointerEventData[][], width: number, height: number, durationMs: number): ReplayPayload {
  return { protocolVersion: REPLAY_PROTOCOL_VERSION, width, height, durationMs, commands: history.filter((points) => points.length > 1).map((points) => ({ type: "stroke", points })) };
}
