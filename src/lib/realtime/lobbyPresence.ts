import type { RealtimeChannel } from "@supabase/supabase-js";
import type { AppLanguage } from "../../utils/language";
import { supabase } from "../supabase/client";

export type LobbyPerson = {
  userId: string;
  nickname: string;
  avatarSeed: string | null;
  language: AppLanguage;
};

export type LobbyInvite = {
  recipientId: string;
  roomId: string;
  roomCode: string;
  roomName: string;
  senderName: string;
};

function isLobbyPerson(value: unknown): value is LobbyPerson {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.userId === "string"
    && typeof candidate.nickname === "string"
    && typeof candidate.language === "string";
}

function isLobbyInvite(value: unknown): value is LobbyInvite {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return ["recipientId", "roomId", "roomCode", "roomName", "senderName"].every((key) => typeof candidate[key] === "string");
}

export function createLobbyPresenceChannel(
  identity: LobbyPerson,
  callbacks: {
    onPeople: (people: LobbyPerson[]) => void;
    onInvite?: (invite: LobbyInvite) => void;
    onStatus?: (status: string) => void;
  },
) {
  let channel: RealtimeChannel | null = null;

  const publishPeople = () => {
    if (!channel) return;
    const seen = new Set<string>();
    const people = (Object.values(channel.presenceState()) as unknown[][])
      .flat()
      .filter(isLobbyPerson)
      .filter((person) => {
        if (seen.has(person.userId)) return false;
        seen.add(person.userId);
        return true;
      })
      .sort((left, right) => left.nickname.localeCompare(right.nickname));
    callbacks.onPeople(people);
  };

  return {
    connect: () => {
      channel = supabase
        .channel("sketchfy:lobby:presence", { config: { presence: { key: identity.userId } } })
        .on("presence", { event: "sync" }, publishPeople)
        .on("broadcast", { event: "room_invite" }, ({ payload }) => {
          if (!isLobbyInvite(payload) || payload.recipientId !== identity.userId) return;
          callbacks.onInvite?.(payload);
        });
      channel.subscribe((status) => {
        callbacks.onStatus?.(status);
        if (status === "SUBSCRIBED") void channel?.track(identity);
      });
      return channel;
    },
    invite: async (invite: LobbyInvite) => {
      if (!channel) return "error";
      return channel.send({ type: "broadcast", event: "room_invite", payload: invite });
    },
    close: async () => {
      if (!channel) return;
      const current = channel;
      channel = null;
      await supabase.removeChannel(current);
    },
  };
}
