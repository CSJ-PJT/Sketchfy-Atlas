BEGIN;

ALTER FUNCTION public.sketchfy_has_active_room(p_user uuid) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_generate_room_code() SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_norm_guess(p_value text) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_learning_hint_stage(total_seconds integer, remaining_seconds integer) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_learning_category_stats(p_user_id uuid) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_norm_text(p_value text) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_updated_at_trigger() SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_words_sync_normals() SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_get_learning_progress(p_user_id uuid) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_learning_dashboard(p_user_id uuid) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_learning_progress_summary(p_user_id uuid) SET search_path = pg_catalog, public, auth;

COMMIT;
