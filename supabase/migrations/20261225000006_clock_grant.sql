-- Signed-in users update a few of their own rows directly (profile, auto top-up, invites, preferences).
-- Those tables stamp their rows with app.now(), so the caller needs to be able to read the clock.
-- Reading is all this allows: the override inside app.now() only applies to direct postgres sessions.
grant execute on function app.now() to authenticated, service_role;
