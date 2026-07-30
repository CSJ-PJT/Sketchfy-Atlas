export type FriendshipStatus = "pending" | "accepted" | "declined" | "blocked";
export type RecentPlayer = { profileId: string; nickname: string; avatarSeed: string | null; lastPlayedAt: string; gameMode: string; gamesTogether: number };
export function normalizedPair(a: string, b: string) { return a < b ? [a, b] as const : [b, a] as const; }
export function canSendFriendRequest(selfId: string, targetId: string, status?: FriendshipStatus) { return selfId !== targetId && status !== "blocked" && status !== "accepted" && status !== "pending"; }
export function canRespondToRequest(actorId: string, addresseeId: string, status: FriendshipStatus) { return actorId === addresseeId && status === "pending"; }
export function isSafeInvitePolicy(roomStatus: "waiting" | "playing" | "finished" | "closed", uses: number, maxUses: number) { return roomStatus === "waiting" && uses >= 0 && maxUses >= 1 && uses < maxUses; }
