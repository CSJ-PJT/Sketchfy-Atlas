BEGIN;

-- Revoke authenticated on legacy/ambiguous signatures after exact-signature hardening.
REVOKE EXECUTE ON FUNCTION public.sketchfy_create_profile(text, text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.sketchfy_create_room(text, text, text, integer, integer, integer, text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.sketchfy_create_room(text, text, text, integer, integer, integer, text, text, text, boolean) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.sketchfy_join_room(text, text) FROM authenticated;

-- Keep only these exact signatures callable from authenticated clients.
GRANT EXECUTE ON FUNCTION public.sketchfy_create_profile(text, text, text, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_create_room(text, text, text, integer, integer, integer, text, text, text, boolean, text, text, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_join_room(text, text, text) TO authenticated;

-- Explicitly deny direct record insertion/update helper from client execution.
REVOKE EXECUTE ON FUNCTION public.sketchfy_record_learning_result(uuid, uuid, bigint, boolean, text, integer, integer, text, jsonb) FROM authenticated;

COMMIT;
