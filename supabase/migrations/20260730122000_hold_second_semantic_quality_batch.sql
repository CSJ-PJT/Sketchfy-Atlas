-- Second read-only semantic QA batch: remove only confirmed failures from
-- the random drawing pool. Ambiguous-but-plausible translations remain in the
-- manual review queue until an editorial decision is made.
begin;

update public.sketchfy_words
set enabled = false
where id in (806,868,886,934,983,997,998,1005,1006);

commit;
