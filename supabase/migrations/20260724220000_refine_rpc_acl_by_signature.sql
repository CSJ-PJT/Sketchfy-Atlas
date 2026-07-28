BEGIN;

-- Finalize function EXECUTE ACL by exact signature.
-- Keep existing objects, do not modify schema/data model.
DO $$
DECLARE
  r record;
  v_sig text;
BEGIN
  FOR r IN
    SELECT
      p.oid,
      n.nspname::text AS schema_name,
      p.proname,
      p.pronargs,
      pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname LIKE 'sketchfy_%'
      AND p.prokind = 'f'
  LOOP
    v_sig := format('%I.%I(%s)', r.schema_name, r.proname, r.args);

    -- Remove broad execution privileges first.
    BEGIN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_sig);
    EXCEPTION
      WHEN invalid_object_definition OR undefined_function OR undefined_object THEN
        NULL;
    END;

    -- External RPCs callable by authenticated clients only.
    IF (
      (r.proname = 'sketchfy_create_profile') OR
      (r.proname = 'sketchfy_create_room') OR
      (r.proname = 'sketchfy_join_room') OR
      (r.proname = 'sketchfy_leave_room') OR
      (r.proname = 'sketchfy_set_ready') OR
      (r.proname = 'sketchfy_start_game') OR
      (r.proname = 'sketchfy_start_next_round') OR
      (r.proname = 'sketchfy_finish_round') OR
      (r.proname = 'sketchfy_finish_game') OR
      (r.proname = 'sketchfy_get_current_word') OR
      (r.proname = 'sketchfy_submit_guess' AND r.pronargs IN (3, 5)) OR
      (r.proname = 'sketchfy_kick_member') OR
      (r.proname = 'sketchfy_transfer_host') OR
      (r.proname = 'sketchfy_get_learning_hint') OR
      (r.proname = 'sketchfy_get_round_learning_summary') OR
      (r.proname = 'sketchfy_get_learning_progress') OR
      (r.proname = 'sketchfy_get_review_words') OR
      (r.proname = 'sketchfy_save_vocabulary') OR
      (r.proname = 'sketchfy_mark_word_difficulty')
    ) THEN
      BEGIN
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_sig);
      EXCEPTION
        WHEN invalid_object_definition OR undefined_function OR undefined_object THEN
          NULL;
      END;
    END IF;
  END LOOP;
END $$;

-- Ensure all SECURITY DEFINER functions in sketchfy namespace have fixed search_path.
DO $$
DECLARE
  r record;
  v_sig text;
BEGIN
  FOR r IN
    SELECT
      p.oid,
      n.nspname::text AS schema_name,
      p.proname,
      pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname LIKE 'sketchfy_%'
      AND p.prosecdef
  LOOP
    v_sig := format('%I.%I(%s)', r.schema_name, r.proname, r.args);
    BEGIN
      EXECUTE format(
        'ALTER FUNCTION %s SET search_path = pg_catalog, public, auth',
        v_sig
      );
    EXCEPTION
      WHEN invalid_object_definition OR undefined_function OR undefined_object THEN
        NULL;
    END;
  END LOOP;
END $$;

-- Explicitly ensure record learning result is never directly callable by authenticated clients.
DO $$
DECLARE
  r record;
  v_sig text;
BEGIN
  FOR r IN
    SELECT
      p.oid,
      n.nspname::text AS schema_name,
      pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'sketchfy_record_learning_result'
  LOOP
    v_sig := format('%I.%I(%s)', r.schema_name, 'sketchfy_record_learning_result', r.args);
    BEGIN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', v_sig);
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', v_sig);
    EXCEPTION
      WHEN invalid_object_definition OR undefined_function OR undefined_object THEN
        NULL;
    END;
  END LOOP;
END $$;

COMMIT;
