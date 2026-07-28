import type { UserState } from "../hooks/authContext";

export function deriveUserState(input: {
  authLoading: boolean;
  profileLoading: boolean;
  hasUser: boolean;
  hasProfile: boolean;
}): UserState {
  if (input.authLoading) return "authLoading";
  if (input.profileLoading) return "profileLoading";
  if (!input.hasUser) return "anonymous";
  return input.hasProfile ? "ready" : "authenticatedWithoutProfile";
}
