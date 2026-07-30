-- Preserve the exact answer text only after the existing server-side matcher
-- has accepted it.  The latest Classic matcher already accepts every approved
-- translation and reading; this keeps the successful answer visible in the
-- room transcript without changing matching, scoring, or access checks.

begin;

do $$
declare
  function_definition text;
begin
  select pg_get_functiondef(
    'public.sketchfy_submit_guess(uuid, uuid, text, text, integer)'::regprocedure
  )
  into function_definition;

  if position('''correct'', ''correct'', true' in function_definition) > 0 then
    function_definition := replace(
      function_definition,
      '''correct'', ''correct'', true',
      '''correct'', left(trim(p_guess), 100), true'
    );
    execute function_definition;
  elsif position('''correct'', left(trim(p_guess), 100), true' in function_definition) = 0 then
    raise exception 'EXPECTED_CORRECT_GUESS_TRANSCRIPT_FRAGMENT_MISSING';
  end if;
end;
$$;

revoke all on function public.sketchfy_submit_guess(uuid, uuid, text, text, integer)
from public, anon;
grant execute on function public.sketchfy_submit_guess(uuid, uuid, text, text, integer)
to authenticated;

commit;
