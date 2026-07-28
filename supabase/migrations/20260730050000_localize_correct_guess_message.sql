-- Keep the correct-guess system message aligned with the UI's localized
-- message code contract. The message type remains `correct`.

begin;

do $$
declare
  function_definition text;
begin
  select pg_get_functiondef('public.sketchfy_submit_guess(uuid, uuid, text, text, integer)'::regprocedure)
    into function_definition;

  if position('''correct'', ''correct'', true' in function_definition) = 0 then
    raise exception 'Expected correct-guess message fragment was not found';
  end if;

  function_definition := replace(
    function_definition,
    '''correct'', ''correct'', true',
    '''correct'', ''CORRECT'', true'
  );
  execute function_definition;
end;
$$;

commit;
