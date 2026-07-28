import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => {
  const callbacks: Record<string, (payload?: unknown) => void> = {};
  const channel: Record<string, ReturnType<typeof vi.fn>> = {};
  channel.on = vi.fn((kind: string, filter: { event: string }, callback: (payload: unknown) => void) => {
    callbacks[`${kind}:${filter.event}`] = callback;
    return channel;
  });
  channel.subscribe = vi.fn((callback: (status: string) => void) => {
    callbacks.subscribe = (status) => callback(String(status));
    return channel;
  });
  channel.presenceState = vi.fn(() => ({
    host: [
      { userId: "host", nickname: "민준", avatarSeed: null, language: "ko" },
      { userId: "host", nickname: "민준", avatarSeed: null, language: "ko" },
    ],
    guest: [{ userId: "guest", nickname: "Alex", avatarSeed: "alex", language: "en" }],
  }));
  channel.track = vi.fn(async () => "ok");
  channel.send = vi.fn(async () => "ok");
  const supabase = {
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(async () => "ok"),
  };
  return { callbacks, channel, supabase };
});

vi.mock("../../supabase/client", () => ({ supabase: mock.supabase }));

import { createLobbyPresenceChannel } from "../lobbyPresence";

describe("lobby Presence invitations", () => {
  beforeEach(() => {
    Object.keys(mock.callbacks).forEach((key) => delete mock.callbacks[key]);
    vi.clearAllMocks();
  });

  it("deduplicates lobby people and only receives the matching direct invitation", async () => {
    const people = vi.fn();
    const invite = vi.fn();
    const realtime = createLobbyPresenceChannel({
      userId: "host",
      nickname: "민준",
      avatarSeed: null,
      language: "ko",
    }, { onPeople: people, onInvite: invite });

    realtime.connect();
    mock.callbacks.subscribe("SUBSCRIBED");
    mock.callbacks["presence:sync"]();
    mock.callbacks["broadcast:room_invite"]({ payload: { recipientId: "other", roomId: "room-a", roomCode: "ABC123", roomName: "Sketch Night", senderName: "Carlos" } });
    mock.callbacks["broadcast:room_invite"]({ payload: { recipientId: "host", roomId: "room-a", roomCode: "ABC123", roomName: "Sketch Night", senderName: "Carlos" } });

    expect(mock.channel.track).toHaveBeenCalledWith(expect.objectContaining({ userId: "host" }));
    expect(people).toHaveBeenCalledTimes(1);
    const visiblePeople = (people.mock.calls[0]?.[0] ?? []) as Array<{ userId: string }>;
    expect(visiblePeople).toHaveLength(2);
    expect(visiblePeople.map((person) => person.userId).sort()).toEqual(["guest", "host"]);
    expect(invite).toHaveBeenCalledTimes(1);
  });

  it("sends the invitation through the shared lobby channel and closes its own channel", async () => {
    const realtime = createLobbyPresenceChannel({ userId: "host", nickname: "민준", avatarSeed: null, language: "ko" }, { onPeople: vi.fn() });
    realtime.connect();
    await expect(realtime.invite({ recipientId: "guest", roomId: "room-a", roomCode: "ABC123", roomName: "Sketch Night", senderName: "민준" })).resolves.toBe("ok");
    await realtime.close();

    expect(mock.channel.send).toHaveBeenCalledWith(expect.objectContaining({ event: "room_invite" }));
    expect(mock.supabase.removeChannel).toHaveBeenCalledWith(mock.channel);
  });
});
