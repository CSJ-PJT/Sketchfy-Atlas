export type RelayPhase = "prompt" | "drawing" | "guess";
export type RelaySessionStatus = "waiting" | "active" | "revealing" | "finished" | "cancelled";
export type RelayEntryStatus = "assigned" | "submitted" | "skipped" | "expired";
export type RelayAssignment = { chainIndex: number; step: number; authorId: string; assignedTo: string; phase: RelayPhase };
export function relayPhase(step: number): RelayPhase { return step % 2 === 0 ? "prompt" : step % 4 === 1 ? "drawing" : "guess"; }
/** Deterministic seat rotation. The seed only offsets chains; it never uses client randomness. */
export function createRelayAssignments(memberIds: string[], seed: number, step: number): RelayAssignment[] {
  if (memberIds.length < 3 || memberIds.length > 8 || new Set(memberIds).size !== memberIds.length) throw new Error("RELAY_MEMBER_ORDER_INVALID");
  const offset = Math.abs(seed) % memberIds.length;
  return memberIds.map((authorId, chainIndex) => ({ chainIndex, step, authorId, assignedTo: memberIds[(chainIndex + step + 1 + offset) % memberIds.length], phase: relayPhase(step) }));
}
export function relayCanSubmit(entry: { assignedTo: string; status: RelayEntryStatus }, actorId: string) { return entry.status === "assigned" && entry.assignedTo === actorId; }
