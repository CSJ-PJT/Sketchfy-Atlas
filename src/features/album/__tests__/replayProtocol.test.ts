import { describe, expect, it } from "vitest";
import { MAX_REPLAY_COMMANDS, validateReplayPayload } from "../replayProtocol";

const point = { x: .1, y: .2, pressure: 1, color: "#111827", size: 4, tool: "pen" as const };
const valid = () => ({ protocolVersion: 1, width: 640, height: 480, durationMs: 1000, commands: [{ type: "stroke", points: [point, { ...point, x: .2 }] }] });
describe("replay payload validator", () => {
  it("accepts normalized commands", () => expect(validateReplayPayload(valid())).not.toBeNull());
  it("rejects injected colors and coordinates", () => expect(validateReplayPayload({ ...valid(), commands: [{ type: "stroke", points: [{ ...point, x: 2, color: "<script>" }, point] }] })).toBeNull());
  it("rejects command floods", () => expect(validateReplayPayload({ ...valid(), commands: Array.from({ length: MAX_REPLAY_COMMANDS + 1 }, () => ({ type: "clear" })) })).toBeNull());
});
