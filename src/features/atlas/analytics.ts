import { recordProductEvent } from "../../lib/supabase/api";

export type ProductEventName =
  | "landing_view" | "signup_started" | "signup_completed" | "profile_completed"
  | "home_view" | "play_view" | "learn_view" | "atlas_view" | "mode_selected" | "room_created" | "room_joined" | "game_started" | "game_completed" | "initial_quiz_started" | "initial_quiz_completed" | "learning_started" | "learning_completed" | "review_completed"
  | "atlas_mission_started" | "atlas_mission_completed" | "passport_stamp_unlocked" | "daily_goal_completed";

/** Analytics must never block gameplay, routing, or a lesson. */
export function trackProductEvent(eventName: ProductEventName, metadata: Record<string, string | number | boolean> = {}) {
  void Promise.resolve(recordProductEvent(eventName, metadata)).catch(() => undefined);
}
