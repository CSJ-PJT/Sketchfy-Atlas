BEGIN;

-- Internal helper functions used by room lifecycle RPCs should not depend on caller RLS
-- so they must run with definer privileges to avoid auth/rls recursion.
ALTER FUNCTION public.sketchfy_generate_room_code()
  SECURITY DEFINER;

ALTER FUNCTION public.sketchfy_has_active_room(uuid)
  SECURITY DEFINER;

-- Internal helpers are not callable from client roles.
REVOKE ALL ON FUNCTION public.sketchfy_generate_room_code() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sketchfy_has_active_room(uuid) FROM PUBLIC, anon;

COMMIT;
