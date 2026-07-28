BEGIN;

ALTER FUNCTION public.sketchfy_learning_review_queue(p_limit integer)
  SET search_path = pg_catalog, public, auth;

GRANT EXECUTE ON FUNCTION public.sketchfy_get_learning_summary_events(uuid)
  TO authenticated;

REVOKE EXECUTE ON FUNCTION public.sketchfy_get_learning_summary_events(uuid)
  FROM PUBLIC, anon;

COMMIT;
