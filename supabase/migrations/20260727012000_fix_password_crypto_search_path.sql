-- pgcrypto is installed in the extensions schema on hosted Supabase.
-- Keep a fixed search_path while allowing the two password-aware RPCs to
-- resolve crypt() and gen_salt(). No function body or SECURITY mode changes.

alter function public.sketchfy_create_room(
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
) set search_path = pg_catalog, extensions, public, auth;

alter function public.sketchfy_join_room(
  text,
  text,
  text
) set search_path = pg_catalog, extensions, public, auth;
