BEGIN;

-- The latest 14-arg room creation RPC must execute with owner privileges to avoid
-- recursive policy evaluation during active-room setup on RLS tables.
ALTER FUNCTION public.sketchfy_create_room(
  text,
  text,
  text,
  integer,
  integer,
  integer,
  text,
  text,
  text,
  boolean,
  text,
  text,
  boolean,
  text
)
  SECURITY DEFINER;

COMMIT;
