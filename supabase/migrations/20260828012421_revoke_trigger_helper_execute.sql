-- This SECURITY DEFINER function is a trigger implementation, not a public RPC.
-- The trigger owner retains execution; browser roles must not call it directly.
revoke execute on function public.sketchfy_scope_message_to_current_game_session() from public;
revoke execute on function public.sketchfy_scope_message_to_current_game_session() from anon;
revoke execute on function public.sketchfy_scope_message_to_current_game_session() from authenticated;
