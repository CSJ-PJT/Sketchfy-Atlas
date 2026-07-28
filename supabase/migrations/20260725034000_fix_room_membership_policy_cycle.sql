BEGIN;

CREATE OR REPLACE FUNCTION public.sketchfy_is_room_member(p_room_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO pg_catalog, public, auth
AS $func$
  SELECT EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members rm
    WHERE rm.room_id = p_room_id
      AND rm.user_id = p_user_id
      AND rm.left_at IS NULL
  );
$func$;

CREATE OR REPLACE FUNCTION public.sketchfy_is_room_host(p_room_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO pg_catalog, public, auth
AS $func$
  SELECT EXISTS (
    SELECT 1
    FROM public.sketchfy_rooms r
    WHERE r.id = p_room_id
      AND r.host_id = p_user_id
  );
$func$;

REVOKE ALL ON FUNCTION public.sketchfy_is_room_member(uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sketchfy_is_room_host(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sketchfy_is_room_member(uuid,uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sketchfy_is_room_host(uuid,uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS sketchfy_rooms_select ON public.sketchfy_rooms;
CREATE POLICY sketchfy_rooms_select
ON public.sketchfy_rooms
FOR SELECT
TO authenticated
USING (
  (visibility = 'public'::text)
  OR public.sketchfy_is_room_host(id, (SELECT auth.uid()))
  OR public.sketchfy_is_room_member(id, (SELECT auth.uid()))
);

DROP POLICY IF EXISTS sketchfy_room_members_select ON public.sketchfy_room_members;
CREATE POLICY sketchfy_room_members_select
ON public.sketchfy_room_members
FOR SELECT
TO authenticated
USING (public.sketchfy_is_room_member(room_id, (SELECT auth.uid())));

COMMIT;
