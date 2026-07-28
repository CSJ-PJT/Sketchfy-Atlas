BEGIN;

ALTER FUNCTION public.sketchfy_set_ready(uuid, boolean) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_get_current_word(uuid, text) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_submit_guess(uuid, uuid, text, text, integer) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_get_learning_hint(uuid, uuid) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_get_learning_progress(uuid) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_get_round_learning_summary(uuid, uuid) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_get_review_words(integer) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_save_vocabulary(uuid, uuid, bigint) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_mark_word_difficulty(uuid, uuid, bigint, text) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_start_next_round(uuid) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_finish_round(uuid) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_finish_game(uuid) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_transfer_host(uuid, uuid) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_kick_member(uuid, uuid) SECURITY DEFINER;
ALTER FUNCTION public.sketchfy_leave_room(uuid) SECURITY DEFINER;

COMMIT;
