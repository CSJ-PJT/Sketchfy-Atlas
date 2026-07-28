export function pickNextDrawerIndex(currentDrawerId: string | null, members: string[]): number {
  if (members.length === 0) return 0;
  if (!currentDrawerId) return 0;
  const index = members.indexOf(currentDrawerId);
  if (index < 0) return 0;
  return (index + 1) % members.length;
}

export function pickNextDrawer(currentDrawerId: string | null, members: string[]): string {
  if (members.length === 0) {
    return "";
  }
  const idx = pickNextDrawerIndex(currentDrawerId, members);
  return members[idx];
}

export function canHostStartGame(
  hostId: string,
  viewerId: string,
  members: { user_id: string; is_ready: boolean; team_key?: "red" | "blue" | null }[],
  gameMode?: string,
): boolean {
  if (hostId !== viewerId) return false;
  if (gameMode === "team") {
    const red = members.filter((member) => member.team_key === "red").length;
    const blue = members.filter((member) => member.team_key === "blue").length;
    if (members.length !== 4 || red !== 2 || blue !== 2) return false;
  } else if (members.length < 2) return false;
  return members
    .filter((member) => member.user_id !== hostId)
    .every((member) => member.is_ready);
}
