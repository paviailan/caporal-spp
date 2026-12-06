-- Limit self-service profile updates to the intended public display field.
revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;
