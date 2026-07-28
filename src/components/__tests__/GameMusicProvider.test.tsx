import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameMusicProvider, useGameMusic } from "../GameMusicProvider";

class FakeAudio extends EventTarget {
  static instances: FakeAudio[] = [];
  src: string;
  loop = false;
  volume = 1;
  preload = "";
  currentTime = 0;
  play = vi.fn(async () => undefined);
  pause = vi.fn();

  constructor(src = "") {
    super();
    this.src = src;
    FakeAudio.instances.push(this);
  }
}

function MusicControls() {
  const { setGameplayActive } = useGameMusic();
  return <><button type="button" onClick={() => setGameplayActive(true)}>game</button><button type="button" onClick={() => setGameplayActive(false)}>opening</button></>;
}

describe("GameMusicProvider", () => {
  beforeEach(() => {
    FakeAudio.instances = [];
    vi.stubGlobal("Audio", FakeAudio);
    vi.spyOn(Math, "random").mockReturnValue(0.2);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("loops opening music and plays every gameplay track once in a shuffled cycle", async () => {
    render(<GameMusicProvider><MusicControls /></GameMusicProvider>);
    const audio = FakeAudio.instances[0];
    expect(audio.src).toContain("audio/opening.mp3");
    expect(audio.loop).toBe(true);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "game" })));
    expect(audio.src).toMatch(/audio\/game-[1-7]\.mp3$/);
    expect(audio.loop).toBe(false);

    const playedTracks = [audio.src];
    for (let index = 0; index < 6; index += 1) {
      await act(async () => audio.dispatchEvent(new Event("ended")));
      playedTracks.push(audio.src);
    }
    expect(new Set(playedTracks).size).toBe(7);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "opening" })));
    expect(audio.src).toContain("audio/opening.mp3");
  });
});
