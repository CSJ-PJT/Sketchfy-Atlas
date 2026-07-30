begin;

create or replace function public.sketchfy_get_atlas_pack_words(
  p_pack_id text,
  p_support_locale text
)
returns table(
  id bigint,
  word_ko text,
  translation_text text,
  reading text,
  romanization text
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_word_ids bigint[];
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_support_locale not in ('ko', 'en', 'ja', 'zh-CN', 'es') then raise exception 'LOCALE_NOT_ALLOWED'; end if;

  v_word_ids := case p_pack_id
    when 'seoul_palace' then array[2145, 935, 1465, 10229, 1420]::bigint[]
    when 'seoul_market' then array[10069, 593, 862, 1502, 1487]::bigint[]
    when 'seoul_subway' then array[10182, 10067, 1054, 1430, 1643]::bigint[]
    when 'seoul_han_river' then array[2132, 10079, 2091, 10107, 10066]::bigint[]
    when 'seoul_namsan' then array[1127, 10078, 2265, 3437, 3432]::bigint[]
    when 'seoul_cafe' then array[10064, 1379, 10040, 10043, 10230]::bigint[]
    else null
  end;
  if v_word_ids is null then raise exception 'PACK_NOT_ALLOWED'; end if;

  return query
  select word.id, word.word_ko, translation.translation_text, translation.reading,
    coalesce(translation.romanization, word.romanization)
  from unnest(v_word_ids) with ordinality as selected_word(id, sort_order)
  join public.sketchfy_words as word on word.id = selected_word.id and word.enabled = true
  left join public.sketchfy_word_translations as translation
    on translation.word_id = word.id
    and translation.locale = p_support_locale
    and translation.review_status = 'approved'
  order by selected_word.sort_order;
end;
$$;

revoke all on function public.sketchfy_get_atlas_pack_words(text, text) from public, anon;
grant execute on function public.sketchfy_get_atlas_pack_words(text, text) to authenticated;

commit;
