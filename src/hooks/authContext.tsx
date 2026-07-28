import type { Session, User } from "@supabase/supabase-js";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getMyProfile } from "../lib/supabase/api";
import { supabase } from "../lib/supabase/client";
import type { RoomProfile } from "../types/domain";
import { deriveUserState } from "../utils/authState";

export type UserState =
  | "authLoading"
  | "profileLoading"
  | "anonymous"
  | "authenticatedWithoutProfile"
  | "ready";

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  profile: RoomProfile | null;
  state: UserState;
  authLoading: boolean;
  profileLoading: boolean;
  loading: boolean;
  refreshProfile: () => Promise<RoomProfile | null>;
  adoptProfile: (profile: RoomProfile) => void;
  clearClientAuthState: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<RoomProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const profileRequestRef = useRef(0);
  const sessionRef = useRef<Session | null>(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const adoptProfile = useCallback((nextProfile: RoomProfile) => {
    profileRequestRef.current += 1;
    setProfile(nextProfile);
    setProfileLoading(false);
  }, []);

  const clearClientAuthState = useCallback(() => {
    profileRequestRef.current += 1;
    sessionRef.current = null;
    setSession(null);
    setProfile(null);
    setAuthLoading(false);
    setProfileLoading(false);
  }, []);

  const refreshProfile = useCallback(async () => {
    const userId = sessionRef.current?.user.id;
    if (!userId) {
      setProfile(null);
      setProfileLoading(false);
      return null;
    }
    const requestId = ++profileRequestRef.current;
    setProfileLoading(true);
    try {
      const result = await getMyProfile();
      if (requestId !== profileRequestRef.current || sessionRef.current?.user.id !== userId) {
        return null;
      }
      if (result.error) return null;
      setProfile(result.data);
      return result.data;
    } finally {
      if (requestId === profileRequestRef.current) setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      sessionRef.current = data.session;
      setSession(data.session);
      setProfileLoading(Boolean(data.session?.user));
      setAuthLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (!active) return;
      const previousUserId = sessionRef.current?.user.id ?? null;
      const nextUserId = next?.user.id ?? null;
      sessionRef.current = next;
      setSession(next);
      setAuthLoading(false);
      if (event === "SIGNED_OUT" || !nextUserId) {
        profileRequestRef.current += 1;
        setProfile(null);
        setProfileLoading(false);
      } else if (previousUserId !== nextUserId) {
        profileRequestRef.current += 1;
        setProfile(null);
        setProfileLoading(true);
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!session?.user) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }
    void refreshProfile();
  }, [authLoading, session?.user.id, refreshProfile]);

  const state = deriveUserState({
    authLoading,
    profileLoading,
    hasUser: Boolean(session?.user),
    hasProfile: Boolean(profile),
  });

  const value = useMemo<AuthContextValue>(() => ({
    session,
    user: session?.user ?? null,
    profile,
    state,
    authLoading,
    profileLoading,
    loading: authLoading || profileLoading,
    refreshProfile,
    adoptProfile,
    clearClientAuthState,
  }), [session, profile, state, authLoading, profileLoading, refreshProfile, adoptProfile, clearClientAuthState]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("AuthProvider is required");
  return context;
}
