-- The previous guess normalizer removed every Hangul character while stored
-- answers used sketchfy_norm_text(), making valid Korean guesses impossible.
-- Keep one canonical normalizer for both submitted guesses and stored answers.

create or replace function public.sketchfy_norm_guess(p_value text)
returns text
language sql
immutable
set search_path = pg_catalog, public
as $$
  select public.sketchfy_norm_text(p_value);
$$;

revoke execute on function public.sketchfy_norm_guess(text)
  from public, anon, authenticated;
