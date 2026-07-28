BEGIN;

-- Internal helper functions used by authenticated RPCs should be executable by authenticated role.
GRANT EXECUTE ON FUNCTION public.sketchfy_has_active_room(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_is_room_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_is_room_host(uuid, uuid) TO authenticated;

COMMIT;
