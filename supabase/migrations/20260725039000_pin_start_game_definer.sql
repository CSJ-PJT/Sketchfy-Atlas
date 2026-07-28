BEGIN;

ALTER FUNCTION public.sketchfy_start_game(uuid)
  SECURITY DEFINER;

COMMIT;
