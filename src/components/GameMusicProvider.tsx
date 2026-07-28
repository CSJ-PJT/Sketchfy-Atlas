import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";

type GameMusicContextValue = {
  setGameplayActive: (active: boolean) => void;
};

const GameMusicContext = createContext<GameMusicContextValue | null>(null);
const base = import.meta.env.BASE_URL;
const openingTrack = `${base}audio/opening.mp3`;
const gameTracks = Array.from({ length: 7 }, (_, index) => `${base}audio/game-${index + 1}.mp3`);

export function GameMusicProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const modeRef = useRef<"opening" | "game">("opening");
  const lastGameTrackRef = useRef(-1);
  const gameQueueRef = useRef<number[]>([]);
  const [gameplayActive, setGameplayRequested] = useState(false);

  const start = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    void audio.play().catch(() => {
      // Browsers require a user gesture before audible playback. The global gesture listener retries.
    });
  }, []);

  const nextGameTrackIndex = useCallback(() => {
    if (gameQueueRef.current.length === 0) {
      const shuffled = Array.from({ length: gameTracks.length }, (_, index) => index);
      for (let index = shuffled.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
      }
      if (shuffled.length > 1 && shuffled[0] === lastGameTrackRef.current) {
        [shuffled[0], shuffled[1]] = [shuffled[1], shuffled[0]];
      }
      gameQueueRef.current = shuffled;
    }

    const nextIndex = gameQueueRef.current.shift() ?? 0;
    lastGameTrackRef.current = nextIndex;
    return nextIndex;
  }, []);

  const playNextGameTrack = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || modeRef.current !== "game") return;

    const nextTrack = gameTracks[nextGameTrackIndex()];
    audio.pause();
    audio.src = nextTrack;
    audio.loop = false;
    audio.volume = 0.24;
    audio.currentTime = 0;
    start();
  }, [nextGameTrackIndex, start]);

  const switchTo = useCallback((mode: "opening" | "game") => {
    const audio = audioRef.current;
    if (!audio || modeRef.current === mode) return;
    modeRef.current = mode;
    if (mode === "game") {
      playNextGameTrack();
      return;
    }
    audio.pause();
    audio.src = openingTrack;
    audio.loop = true;
    audio.volume = 0.3;
    audio.currentTime = 0;
    start();
  }, [playNextGameTrack, start]);

  useEffect(() => {
    const audio = new globalThis.Audio(openingTrack);
    audio.loop = true;
    audio.volume = 0.3;
    audio.preload = "auto";
    audioRef.current = audio;
    start();
    const playFollowingGameTrack = () => playNextGameTrack();
    audio.addEventListener("ended", playFollowingGameTrack);
    const resume = () => start();
    globalThis.addEventListener("pointerdown", resume, { passive: true });
    globalThis.addEventListener("keydown", resume);
    globalThis.addEventListener("touchstart", resume, { passive: true });
    return () => {
      globalThis.removeEventListener("pointerdown", resume);
      globalThis.removeEventListener("keydown", resume);
      globalThis.removeEventListener("touchstart", resume);
      audio.removeEventListener("ended", playFollowingGameTrack);
      audio.pause();
      audio.src = "";
      audioRef.current = null;
    };
  }, [playNextGameTrack, start]);

  useEffect(() => {
    switchTo(gameplayActive ? "game" : "opening");
  }, [gameplayActive, switchTo]);

  const setGameplayActive = useCallback((active: boolean) => {
    setGameplayRequested((current) => current === active ? current : active);
  }, []);

  return <GameMusicContext.Provider value={{ setGameplayActive }}>{children}</GameMusicContext.Provider>;
}

export function useGameMusic() {
  const context = useContext(GameMusicContext);
  return context ?? { setGameplayActive: () => undefined };
}
