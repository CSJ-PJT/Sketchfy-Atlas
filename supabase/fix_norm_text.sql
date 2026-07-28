CREATE OR REPLACE FUNCTION public.sketchfy_norm_text(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(
    regexp_replace(
      regexp_replace(lower(coalesce(p_value, '')), E'[[:space:]]+', ' ', 'g'),
      E'[^a-z0-9\uAC00-\uD7A3 ]',
      '',
      'g'
    )
  );
$$;
