-- Keep the actual accepted guess in the room transcript once the server has
-- already confirmed it. The RPC response remains the opaque `CORRECT` code,
-- so the answer is not exposed before a successful submission.

begin;

do $$
declare
  function_definition text;
begin
  select pg_get_functiondef('public.sketchfy_submit_guess(uuid, uuid, text, text, integer)'::regprocedure)
    into function_definition;

  if position('''correct'', ''correct'', true' in function_definition) = 0 then
    raise exception 'Expected correct-guess transcript fragment was not found';
  end if;

  function_definition := replace(
    function_definition,
    '''correct'', ''correct'', true',
    '''correct'', left(trim(p_guess), 100), true'
  );
  execute function_definition;
end;
$$;

commit;
