-- =============================================================================
-- BinTrack V1, part 3: explicit privileges for the app's database role.
--
-- Newer Supabase projects don't grant the `authenticated` role access to new
-- tables automatically. Row-level security still decides which rows a user can
-- touch; these grants decide which operations are allowed at all.
-- =============================================================================

begin;

grant usage on schema public to authenticated;

-- Inventory: read, create and edit. No hard deletes (the app soft-deletes).
grant select, insert, update on public.locations, public.categories, public.bins, public.items
  to authenticated;

-- Profile: read; edit only name and picture.
grant select on public.users to authenticated;
grant update (display_name, avatar_url) on public.users to authenticated;

-- Household: read; the owner can rename it.
grant select on public.households to authenticated;
grant update (name) on public.households to authenticated;

-- Membership: read; the owner can remove a member.
grant select, delete on public.household_members to authenticated;

-- Invites: the owner creates them and can revoke them.
grant select, insert on public.household_invites to authenticated;
grant update (status) on public.household_invites to authenticated;

-- Functions used by row-level security policies and by the app.
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.is_owner(uuid) to authenticated;
grant execute on function public.accept_my_invites() to authenticated;

commit;
