begin;
create or replace function public.sketchfy_get_localized_round_summary(p_room_id uuid,p_round_id uuid,p_locale text)
returns table(word_id bigint,word_ko text,translation_text text,reading text,romanization text,definition text,example text,ui_locale text)
language plpgsql security definer set search_path = pg_catalog, public, auth
as $$
declare v_user uuid := auth.uid(); v_locale text := case when p_locale in ('ko','en','ja','zh-CN','es') then p_locale else 'ko' end;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.sketchfy_is_room_member(p_room_id, v_user) then raise exception 'FORBIDDEN'; end if;
  if not exists (select 1 from public.sketchfy_rounds r join public.sketchfy_rooms room on room.id=r.room_id where r.id=p_round_id and r.room_id=p_room_id and (r.status in ('finished','skipped') or room.status in ('finished','closed'))) then raise exception 'ROUND_NOT_FINISHED'; end if;
  return query select w.id,w.word_ko,tr.translation_text,tr.reading,w.romanization,tr.definition,tr.example,v_locale from public.sketchfy_rounds r join public.sketchfy_words w on w.id=r.word_id join public.sketchfy_word_translations tr on tr.word_id=w.id and tr.locale=v_locale and tr.review_status='approved' where r.id=p_round_id and r.room_id=p_room_id;
end;
$$;
revoke all on function public.sketchfy_get_localized_round_summary(uuid,uuid,text) from public, anon;
grant execute on function public.sketchfy_get_localized_round_summary(uuid,uuid,text) to authenticated;
commit;
