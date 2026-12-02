begin;
alter table public.tasks add column if not exists former_assignee_name text;
-- Disable the old destructive endpoint, including cached clients.
revoke all on function public.remove_team_member(uuid,uuid) from public,anon,authenticated;
create or replace function public.transfer_and_remove_member(p_org uuid,p_user uuid,p_target uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare moved integer; old_name text; old_member jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 if auth.uid() is null or not public.is_org_admin(p_org) or p_user=auth.uid() or p_user=p_target or p_target is null then raise exception 'Operación no autorizada'; end if;
 -- Serialize against concurrent task writes during removal.
 lock table public.tasks in share row exclusive mode;
 select to_jsonb(m),concat_ws(' — ',m.partner_label,coalesce(nullif(p.display_name,''),nullif(u.raw_user_meta_data->>'full_name',''),u.email)) into old_member,old_name
 from public.organization_members m join auth.users u on u.id=m.user_id left join public.profiles p on p.id=m.user_id where m.organization_id=p_org and m.user_id=p_user for update of m;
 if not found then raise exception 'Socio no encontrado'; end if;
 perform 1 from public.organization_members m join auth.users u on u.id=m.user_id where m.organization_id=p_org and m.user_id=p_target and u.email_confirmed_at is not null for update of m;
 if not found then raise exception 'Selecciona un socio activo de la organización'; end if;
 update public.tasks set assigned_to=p_target,former_assignee_name=null where organization_id=p_org and assigned_to=p_user and status<>'done';
 get diagnostics moved=row_count;
 update public.tasks set former_assignee_name=old_name where organization_id=p_org and assigned_to=p_user and status='done';
 delete from public.organization_members where organization_id=p_org and user_id=p_user;
 insert into public.audit_log(organization_id,actor_id,entity_type,entity_id,action,old_data,new_data) values(p_org,auth.uid(),'organization_members',p_user::text,'transfer_and_remove',old_member,jsonb_build_object('target',p_target,'tasks_transferred',moved));
 return moved;
end $$;
revoke all on function public.transfer_and_remove_member(uuid,uuid,uuid) from public,anon;
grant execute on function public.transfer_and_remove_member(uuid,uuid,uuid) to authenticated;
-- Permit edits to historical completed tasks without reactivating the former assignee.
drop policy if exists "tasks update" on public.tasks;
create policy "tasks update" on public.tasks for update to authenticated using(public.is_org_member(organization_id)) with check(public.is_org_member(organization_id) and (assigned_to is null or exists(select 1 from public.organization_members m where m.organization_id=tasks.organization_id and m.user_id=tasks.assigned_to) or (status='done' and former_assignee_name is not null)));
-- Prevent forged historical assignments and reopening with a departed owner.
create or replace function public.guard_historical_assignment() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user in ('authenticated','anon') then
  if new.former_assignee_name is distinct from old.former_assignee_name then raise exception 'El histórico no se puede modificar'; end if;
  if new.former_assignee_name is not null and (new.assigned_to is distinct from old.assigned_to or new.status<>'done') then raise exception 'La tarea histórica debe permanecer completada con su responsable original'; end if;
 end if;
 return new;
end $$;
drop trigger if exists guard_historical_assignment on public.tasks;
create trigger guard_historical_assignment before update on public.tasks for each row execute function public.guard_historical_assignment();
notify pgrst,'reload schema';
commit;
