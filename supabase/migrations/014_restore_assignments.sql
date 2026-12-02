begin;
-- Recover only the last recorded owner, never a currently assigned task.
create index if not exists audit_task_owner_history_idx on public.audit_log(organization_id,entity_id,id desc) where entity_type='tasks' and action='UPDATE' and (old_data->>'assigned_to') is distinct from (new_data->>'assigned_to');
create or replace function public.restore_member_tasks(p_org uuid,p_user uuid)
returns integer language plpgsql security invoker set search_path='' as $$
declare restored integer;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 if not exists(select 1 from public.organization_members where organization_id=p_org and user_id=p_user) then raise exception 'El socio no pertenece a la organización'; end if;
 update public.tasks t set assigned_to=p_user
 where t.organization_id=p_org and t.assigned_to is null and t.status<>'done'
 and exists(select 1 from public.audit_log d where d.organization_id=p_org and d.entity_type='organization_members' and d.action='DELETE' and d.old_data->>'user_id'=p_user::text)
 and p_user::text=(select a.old_data->>'assigned_to' from public.audit_log a
 where a.organization_id=p_org and a.entity_type='tasks' and a.entity_id=t.id::text and a.action='UPDATE'
 and (a.old_data->>'assigned_to') is distinct from (a.new_data->>'assigned_to')
 order by a.id desc limit 1);
 get diagnostics restored=row_count;
 return restored;
end $$;
revoke all on function public.restore_member_tasks(uuid,uuid) from public,anon,authenticated;
grant execute on function public.restore_member_tasks(uuid,uuid) to service_role;
grant select on public.audit_log to service_role;
grant select,update on public.tasks to service_role;
-- Atomic membership creation and recovery, callable only by the authorized server.
create or replace function public.add_member_and_restore(p_org uuid,p_user uuid)
returns integer language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 insert into public.organization_members(organization_id,user_id,role,weekly_capacity_hours) values(p_org,p_user,'partner',5);
 return public.restore_member_tasks(p_org,p_user);
end $$;
revoke all on function public.add_member_and_restore(uuid,uuid) from public,anon,authenticated;
grant execute on function public.add_member_and_restore(uuid,uuid) to service_role;
-- Repair already reincorporated members, using only documented ownership changes.
do $$ declare m record; begin
 for m in select organization_id,user_id from public.organization_members order by organization_id,user_id loop
 perform public.restore_member_tasks(m.organization_id,m.user_id);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
