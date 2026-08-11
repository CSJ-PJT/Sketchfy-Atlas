import type { RealtimeChannel } from "@supabase/supabase-js";
import type { PointerEventData } from "../../types/domain";
import { supabase } from "../supabase/client";

export type CanvasEvent =
  | { event: "stroke_start"; userId: string; point: PointerEventData }
  | { event: "stroke_points"; userId: string; points: PointerEventData[] }
  | { event: "stroke_end"; userId: string; points: PointerEventData[] }
  | { event: "undo" | "clear" | "sync_request" | "state_changed"; userId: string }
  | { event: "correct_result"; userId: string; roundId: string; answer: string; scoreDelta: number }
  | { event: "sync_snapshot"; userId: string; targetId: string; history: PointerEventData[][]; roundId: string | null };

export function createRoomRealtimeChannel(
  roomId: string,
  callbacks: {
    onCanvasEvent: (payload: CanvasEvent) => void;
    onPresence?: (count: number) => void;
    onSubscribed?: () => void;
    onStatus?: (status: string) => void;
  },
) {
  let channel: RealtimeChannel | null = null;
  const events: CanvasEvent["event"][] = ["stroke_start", "stroke_points", "stroke_end", "undo", "clear", "sync_request", "sync_snapshot", "state_changed", "correct_result"];

  const connect = () => {
    channel = supabase.channel(`sketchfy:canvas:${roomId}`);
    for (const event of events) {
      channel.on("broadcast", { event }, ({ payload }) => {
        if (!payload || typeof payload !== "object") return;
        callbacks.onCanvasEvent({ ...(payload as object), event } as CanvasEvent);
      });
    }
    channel.subscribe((status) => {
      callbacks.onStatus?.(status);
      if (status === "SUBSCRIBED") {
        callbacks.onSubscribed?.();
      }
    });
    return channel;
  };

  return {
    connect,
    send: async (payload: CanvasEvent) => {
      if (!channel) return;
      await channel.send({ type: "broadcast", event: payload.event, payload });
    },
    close: async () => {
      if (!channel) return;
      await supabase.removeChannel(channel);
      channel = null;
    },
  };
}
