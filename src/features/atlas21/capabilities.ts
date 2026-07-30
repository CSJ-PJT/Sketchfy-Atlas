import { getGameAlbum } from "../../lib/supabase/api";

export type Atlas21Capabilities = {
  gameAlbumAvailable: boolean;
  replayWriteAvailable: boolean;
  socialAvailable: boolean;
  relayAvailable: boolean;
  listeningPersistenceAvailable: boolean;
  weeklyAvailable: boolean;
};

const unavailable: Atlas21Capabilities = { gameAlbumAvailable: false, replayWriteAvailable: false, socialAvailable: false, relayAvailable: false, listeningPersistenceAvailable: false, weeklyAvailable: false };
let cached: Promise<Atlas21Capabilities> | null = null;

function isMissingFunction(error: { code?: string; message?: string } | null) {
  const text = `${error?.code ?? ""} ${error?.message ?? ""}`.toLowerCase();
  return text.includes("pgrst202") || text.includes("42883") || text.includes("function") || text.includes("schema cache");
}

/** One safe session probe. It does not write, expose details, or retry in a loop. */
export function getAtlas21Capabilities(): Promise<Atlas21Capabilities> {
  if (cached) return cached;
  cached = (async () => {
    try {
      const result = await getGameAlbum("00000000-0000-0000-0000-000000000000");
      if (isMissingFunction(result.error)) return unavailable;
      return { ...unavailable, gameAlbumAvailable: !result.error, replayWriteAvailable: !result.error };
    } catch { return unavailable; }
  })();
  return cached;
}

export function resetAtlas21CapabilitiesForTests() { cached = null; }
