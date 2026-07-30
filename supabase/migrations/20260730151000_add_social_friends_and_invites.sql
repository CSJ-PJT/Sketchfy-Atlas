-- Gate 2 local draft. Do not apply before dedicated RLS/IDOR review.
begin;
create table public.sketchfy_friendships (
  id uuid primary key default gen_random_uuid(), requester_id uuid not null references public.sketchfy_profiles(id) on delete cascade,
  addressee_id uuid not null references public.sketchfy_profiles(id) on delete cascade,
  status text not null check (status in ('pending','accepted','declined','blocked')),
  pair_low uuid generated always as (least(requester_id, addressee_id)) stored,
  pair_high uuid generated always as (greatest(requester_id, addressee_id)) stored,
  created_at timestamptz not null default now(), responded_at timestamptz, updated_at timestamptz not null default now(),
  check (requester_id <> addressee_id), unique(pair_low, pair_high)
);
alter table public.sketchfy_friendships enable row level security;
create policy sketchfy_friendships_party_read on public.sketchfy_friendships for select to authenticated using ((select auth.uid()) in (requester_id, addressee_id));

create table public.sketchfy_room_invites (
  id uuid primary key default gen_random_uuid(), room_id uuid not null references public.sketchfy_rooms(id) on delete cascade,
  created_by uuid not null references public.sketchfy_profiles(id) on delete cascade, token_hash text not null unique,
  expires_at timestamptz not null, max_uses integer not null check (max_uses between 1 and 8), used_count integer not null default 0 check (used_count between 0 and 8),
  revoked_at timestamptz, created_at timestamptz not null default now(), check (expires_at > created_at), check (used_count <= max_uses)
);
alter table public.sketchfy_room_invites enable row level security;
create policy sketchfy_room_invites_host_read on public.sketchfy_room_invites for select to authenticated using (created_by = (select auth.uid()));
-- No direct write policy: RPC-only writes. Token plaintext never reaches this table.
revoke all on table public.sketchfy_friendships, public.sketchfy_room_invites from public, anon;
grant select on table public.sketchfy_friendships, public.sketchfy_room_invites to authenticated;
commit;
