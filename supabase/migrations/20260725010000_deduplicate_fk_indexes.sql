BEGIN;

-- Remove duplicate indexes created by newer naming while preserving existing validated indexes.
DROP INDEX IF EXISTS public.sketchfy_game_results_room_id_idx;
DROP INDEX IF EXISTS public.sketchfy_game_results_winner_id_idx;

DROP INDEX IF EXISTS public.sketchfy_learning_events_room_id_idx;
DROP INDEX IF EXISTS public.sketchfy_learning_events_round_id_idx;
DROP INDEX IF EXISTS public.sketchfy_learning_events_user_id_idx;
DROP INDEX IF EXISTS public.sketchfy_learning_events_word_id_idx;

DROP INDEX IF EXISTS public.sketchfy_messages_user_id_idx;

DROP INDEX IF EXISTS public.sketchfy_room_members_user_id_idx;

DROP INDEX IF EXISTS public.sketchfy_rooms_host_id_idx;

DROP INDEX IF EXISTS public.sketchfy_rounds_drawer_id_idx;
DROP INDEX IF EXISTS public.sketchfy_rounds_word_id_idx;

DROP INDEX IF EXISTS public.sketchfy_word_mastery_word_id_idx;

COMMIT;
