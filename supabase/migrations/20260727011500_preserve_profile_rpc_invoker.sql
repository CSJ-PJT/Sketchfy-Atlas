-- sketchfy_create_profile(8 args) is intentionally SECURITY INVOKER.
-- Preserve its existing RLS-protected insert contract after runtime table ACL
-- hardening without granting profile statistics or unrestricted table writes.

grant insert (
  id,
  nickname,
  nickname_normalized,
  avatar_seed,
  country_code,
  preferred_language,
  timezone,
  native_language,
  learning_language,
  korean_level
) on table public.sketchfy_profiles to authenticated;
