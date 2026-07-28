-- The 2v2 room RPC definitions replace the prior function bodies, so restore
-- the hosted Supabase pgcrypto schema to their fixed search path.
alter function public.sketchfy_create_room(
  text, text, text, integer, integer, integer, text, text, text,
  boolean, text, text, boolean, text
) set search_path = pg_catalog, extensions, public, auth;

alter function public.sketchfy_join_room(text, text, text)
  set search_path = pg_catalog, extensions, public, auth;
