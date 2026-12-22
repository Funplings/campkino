-- Members choose their name when joining. Profile edits only affect the bio and favorites.
revoke update (name) on public.members from authenticated;
