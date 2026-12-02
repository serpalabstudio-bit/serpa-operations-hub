begin;
grant usage on schema public to service_role;
grant select,insert on public.organization_members to service_role;
grant select,insert,update on public.profiles to service_role;
commit;
