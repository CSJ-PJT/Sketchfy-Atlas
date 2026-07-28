BEGIN;

ALTER FUNCTION public.sketchfy_join_room(
  text,
  text,
  text
)
  SECURITY DEFINER;

COMMIT;
