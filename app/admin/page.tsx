'use client';
import { useEffect, useState } from 'react';
import { authFeedback, waitSeconds } from '../../lib/auth-feedback';
import Shell from '../../components/shell';
import { useWorkspace } from '../../lib/workspace';
const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
type Log = {
    id: number;
    created_at: string;
    entity_type: string;
    entity_id: string;
    action: string;
    actor_id: string | null;
};
export default function Admin() {
    const w = useWorkspace();
    const [logs, setLogs] = useState<Log[]>([]);
    const [role, setRole] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState('');
    const [planStart, setPlanStart] = useState('');
    const [planDays, setPlanDays] = useState('');
    const [capacityDraft, setCapacityDraft] = useState<Record<string, string>>({});
    const [emails, setEmails] = useState<Record<string, string>>({});
    const [emailsLoading, setEmailsLoading] = useState(true);
    const [emailsError, setEmailsError] = useState('');
    const [emailDraft, setEmailDraft] = useState<Record<string, string>>({});
    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteFirstName, setInviteFirstName] = useState('');
    const [inviteLastName, setInviteLastName] = useState('');
    const [names, setNames] = useState<Record<string, {
        firstName: string;
        lastName: string;
    }>>({});
    const [userMessage, setUserMessage] = useState('');
    const [cooldowns, setCooldowns] = useState<Record<string, number>>({});
    const [clock, setClock] = useState(0);
    useEffect(() => { const t = setInterval(() => setClock(Date.now()), 1000); return () => clearInterval(t); }, []);
    const remaining = (key: string) => Math.max(0, Math.ceil(((cooldowns[key] || 0) - clock) / 1000));
    const cooldown = (key: string, seconds: number) => { setClock(Date.now()); setCooldowns(v => ({ ...v, [key]: Date.now() + seconds * 1000 })); };
    useEffect(() => { if (!w.org || !w.isAdmin)
        return; w.client.from('audit_log').select('id,created_at,entity_type,entity_id,action,actor_id').eq('organization_id', w.org).order('created_at', { ascending: false }).limit(100).then(({ data, error }) => { if (error)
        w.setError(error.message);
    else
        setLogs((data || []) as Log[]); }); }, [w.org, w.isAdmin, w.client, w.setError]);
    useEffect(() => { setPlanStart(w.settings.plan_start_date); setPlanDays(String(w.settings.plan_duration_days)); }, [w.settings.plan_start_date, w.settings.plan_duration_days]);
    async function userApi(body?: Record<string, string>) { const { data: { session } } = await w.client.auth.getSession(); if (!session)
        throw new Error('Vuelve a iniciar sesión.'); const response = await fetch('/api/admin/users', { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${session.access_token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); const result = await response.json(); if (!response.ok)
        throw new Error(result.error || 'No se pudo completar la operación.'); return result; }
    useEffect(() => { if (!w.org || !w.isAdmin)
        return; let active = true; setEmailsLoading(true); setEmailsError(''); (async () => { try {
        const result = await userApi();
        if (!active)
            return;
        const mapped: Record<string, string> = Object.fromEntries((result.users || []).map((u: {
            user_id: string;
            email: string;
        }) => [u.user_id, u.email || '']));
        setEmails(mapped);
        setNames(Object.fromEntries((result.users || []).map((u: {
            user_id: string;
            first_name: string;
            last_name: string;
        }) => [u.user_id, { firstName: u.first_name || '', lastName: u.last_name || '' }])));
        setEmailDraft(previous => { const next = { ...previous }; for (const [id, email] of Object.entries(mapped)) {
            if (!next[id])
                next[id] = email;
        } return next; });
    }
    catch (e) {
        if (active)
            setEmailsError(e instanceof Error ? e.message : 'No se pudieron consultar los correos.');
    }
    finally {
        if (active)
            setEmailsLoading(false);
    } })(); return () => { active = false; }; }, [w.org, w.isAdmin]);
    useEffect(() => { if (!w.isAdmin || !w.userId)
        return; w.client.auth.getUser().then(({ data }) => { const email = data.user?.email; if (!email)
        return; setEmails(prev => ({ ...prev, [w.userId]: prev[w.userId] || email })); setEmailDraft(prev => ({ ...prev, [w.userId]: prev[w.userId] || email })); }); }, [w.isAdmin, w.userId, w.client]);
    const [removal,setRemoval]=useState('');
    const [target,setTarget]=useState('');
    async function removeMember(){if(!removal||!target||busy)return;setBusy(removal);try{const {data,error}=await w.client.rpc('transfer_and_remove_member',{p_org:w.org,p_user:removal,p_target:target});if(error)throw error;setRemoval('');setTarget('');await w.refreshMembers(w.org);await w.refresh();setUserMessage(`Socio retirado. ${data} tareas activas transferidas.`);}catch(e){w.setError(e instanceof Error?e.message:String((e as {message?:string}).message||e));}finally{setBusy('');}}

    async function manageUser(action: string, userId?: string) { if (action === 'change_email' && !confirm('¿Confirmas el cambio de correo electrónico? El usuario deberá utilizar el nuevo correo para acceder.'))
        return; if (action === 'reset_password' && !confirm('¿Enviar un correo de restablecimiento de contraseña a este usuario?'))
        return; setBusy(action + (userId || '')); setUserMessage(''); try {
        const result = await userApi({ action, ...(userId ? { userId } : {}), ...(action === 'invite' ? { email: inviteEmail, firstName: inviteFirstName, lastName: inviteLastName } : {}), ...(action === 'change_email' ? { email: emailDraft[userId || ''] || '' } : {}), ...(action === 'change_name' ? { firstName: names[userId || '']?.firstName || '', lastName: names[userId || '']?.lastName || '' } : {}) });
        setUserMessage(result.message || 'Operación realizada.');
        if (action === 'invite' || action === 'reset_password')
            cooldown(action + (userId || ''), 60);
        if (action === 'reset_password')
            return;
        const updated = await userApi();
        const mapped = Object.fromEntries((updated.users || []).map((u: {
            user_id: string;
            email: string;
        }) => [u.user_id, u.email]));
        setEmails(mapped);
        setNames(Object.fromEntries((updated.users || []).map((u: {
            user_id: string;
            first_name: string;
            last_name: string;
        }) => [u.user_id, { firstName: u.first_name || '', lastName: u.last_name || '' }])));
        setEmailDraft(previous => ({ ...previous, ...(userId && mapped[userId] ? { [userId]: mapped[userId] } : {}) }));
        setEmailsError('');
        if (action === 'change_name'){await w.refreshMembers(w.org);window.dispatchEvent(new Event('serpa-plan-updated'));}
        if (action === 'invite') {
            setInviteEmail('');
            setInviteFirstName('');
            setInviteLastName('');
            await w.refreshMembers(w.org);
        }
    }
    catch (e) {
        const msg = e instanceof Error ? e.message : 'Error inesperado';
        const seconds = waitSeconds(msg);
        if (seconds)
            cooldown(action + (userId || ''), seconds);
        setUserMessage(authFeedback(msg));
    }
    finally {
        setBusy('');
    } }
    async function savePlan() { const days = Number(planDays); if (!/^\d+$/.test(planDays) || days < 1 || days > 730 || !/^\d{4}-\d{2}-\d{2}$/.test(planStart) || Number.isNaN(new Date(planStart + 'T12:00:00').getTime())) {
        w.setError('Indica una fecha válida y una duración de 1 a 730 días.');
        return;
    } setBusy('plan'); const { error } = await w.client.from('organization_settings').upsert({ organization_id: w.org, plan_start_date: planStart, plan_duration_days: days, updated_at: new Date().toISOString(), updated_by: w.userId }, { onConflict: 'organization_id' }); if (error)
        w.setError(error.message);
    else {
        await w.refreshSettings(w.org);
        window.dispatchEvent(new Event('serpa-plan-updated'));
        w.setError('');
    } setBusy(''); }
    async function saveCapacity(id: string) { const raw = capacityDraft[id] ?? String(w.members.find(m => m.user_id === id)?.weekly_capacity_hours ?? 5); const value = Number(raw); if (raw.trim() === '' || !Number.isFinite(value) || value < 0 || value > 168) {
        w.setError('La capacidad debe estar entre 0 y 168 horas.');
        return;
    } setBusy(id); const { error } = await w.client.from('organization_members').update({ weekly_capacity_hours: value }).eq('organization_id', w.org).eq('user_id', id); if (error)
        w.setError(error.message);
    else {
        await w.refreshMembers(w.org);
        w.setError('');
    } setBusy(''); }
    async function updateRole(id: string) { const newRole = role[id]; if (!newRole)
        return; if (id === w.userId && newRole !== 'admin') {
        w.setError('No puedes retirarte tu propio rol de administrador desde esta pantalla.');
        return;
    } setBusy(id); const { error } = await w.client.from('organization_members').update({ role: newRole }).eq('organization_id', w.org).eq('user_id', id); if (error)
        w.setError(error.message);
    else
        await w.refreshMembers(w.org); setBusy(''); }
    return <Shell><p className="eyebrow">GOBIERNO</p><h1>Administración y auditoría</h1>{w.loading ? <p>Cargando…</p> : !w.isAdmin ? <div className="panel"><p>Acceso reservado a administradores de la organización.</p></div> : <><p className="muted">Gestiona los roles y consulta los últimos 100 eventos registrados. Los correos y las invitaciones se gestionan de forma segura mediante Supabase Auth.</p>{w.error && <p className="error">{w.error}</p>}<section className="panel"><h2>Configuración del plan</h2><p className="muted">Ajusta la fecha de inicio y la duración del horizonte de planificación para toda la organización.</p><div className="toolbar"><label>Inicio del plan<input type="date" value={planStart} onChange={e => setPlanStart(e.target.value)}/></label><label>Duración (días)<input type="number" min="1" max="730" step="1" value={planDays} onChange={e => setPlanDays(e.target.value)}/></label><button disabled={busy === 'plan'} onClick={() => void savePlan()}>Guardar planificación</button></div></section><section className="panel"><h2>Invitar a un nuevo miembro</h2><p className="muted">Se enviará una invitación al correo indicado y se añadirá el usuario a esta organización.</p><div className="admin-invite-grid"><label>Nombre<input required maxLength={100} value={inviteFirstName} onChange={e => setInviteFirstName(e.target.value)} placeholder="Nombre"/></label><label>Apellidos<input required maxLength={100} value={inviteLastName} onChange={e => setInviteLastName(e.target.value)} placeholder="Apellidos"/></label><label>Correo electrónico<input type="email" placeholder="socio@empresa.com" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)}/></label><div className="admin-invite-defaults"><span>Permisos: <strong>Socio</strong></span><span>Dedicación: <strong>5 h/semana</strong></span></div><button disabled={!!busy || remaining('invite') > 0 || !inviteEmail.trim() || !inviteFirstName.trim() || !inviteLastName.trim()} onClick={() => void manageUser('invite')}>{busy === 'invite' ? 'Enviando…' : remaining('invite') > 0 ? `Reenviar en ${remaining('invite')} s` : 'Enviar invitación'}</button></div>{userMessage && <p role="status" className="muted">{userMessage}</p>}</section><section className="panel admin-members-panel"><div className="admin-section-heading"><div><h2>Miembros, dedicación y permisos</h2><p className="muted">Gestiona el correo de acceso, la dedicación semanal y el rol de cada persona.</p></div><span className="admin-members-count">{w.members.length} miembros</span></div>{emailsError && <p role="alert" className="error">No se han podido cargar los correos de todos los miembros: {emailsError}. Comprueba el detalle del error anterior y la configuración de usuarios de Supabase. El correo de tu propia sesión puede mostrarse aunque la consulta administrativa falle.</p>}{removal&&<section className="panel" role="dialog" aria-label="Retirar socio"><h3>Retirar {w.name(removal)}</h3><p>{w.tasks.filter(t=>t.assigned_to===removal&&t.status!=='done').length} tareas activas se transferirán. {w.tasks.filter(t=>t.assigned_to===removal&&t.status==='done').length} completadas conservarán su responsable.</p><label>Nuevo responsable<select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Seleccionar socio activo</option>{w.members.filter(m=>m.user_id!==removal).map(m=><option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}</select></label><p className="muted">Se retirará el acceso y la capacidad del socio. El servidor comprobará que el destinatario esté activado.</p><button disabled={!!busy||!target} onClick={()=>void removeMember()}>Confirmar baja y transferencia</button> <button className="btn-secondary" disabled={!!busy} onClick={()=>setRemoval('')}>Cancelar</button></section>}<div className="admin-members-list">{w.members.map(m => { const currentEmail = emails[m.user_id] || ''; const draft = emailDraft[m.user_id] ?? currentEmail; const changed = !!draft.trim() && draft.trim().toLowerCase() !== currentEmail.trim().toLowerCase(); const capacity = capacityDraft[m.user_id] ?? String(m.weekly_capacity_hours); const capacityChanged = Number(capacity) !== Number(m.weekly_capacity_hours); const selectedRole = role[m.user_id] || m.role; return <article className="admin-member-card" key={m.user_id}><div className="admin-member-header"><div><h3>{m.display_name}</h3><p className="muted">ID: {m.user_id.slice(0, 8)}…</p></div><span className="admin-role-tag">{m.role === 'admin' ? 'Administrador' : m.role === 'partner' ? 'Socio' : 'Colaborador'}</span>{m.user_id!==w.userId&&<button className="btn-secondary task-delete" disabled={!!busy} onClick={()=>{setRemoval(m.user_id);setTarget('');}}>Retirar socio</button>}</div><div className="admin-member-name"><label>Nombre<input value={names[m.user_id]?.firstName || ''} onChange={e => setNames(v => ({ ...v, [m.user_id]: { firstName: e.target.value, lastName: v[m.user_id]?.lastName || '' } }))}/></label><label>Apellidos<input value={names[m.user_id]?.lastName || ''} onChange={e => setNames(v => ({ ...v, [m.user_id]: { firstName: v[m.user_id]?.firstName || '', lastName: e.target.value } }))}/></label><button type="button" disabled={!!busy || !names[m.user_id]?.firstName.trim() || !names[m.user_id]?.lastName.trim()} onClick={() => void manageUser('change_name', m.user_id)}>Guardar nombre</button></div><div className="admin-member-grid"><div className="admin-member-field admin-email-field"><label htmlFor={'member-email-' + m.user_id}>Correo electrónico asociado</label>{!currentEmail && !emailsLoading && <p className="muted" style={{ fontSize: 12, margin: 0 }}>No se ha podido recuperar el correo actual de este miembro.</p>}<div className="admin-inline-control"><input id={'member-email-' + m.user_id} type="email" autoComplete="off" placeholder={emailsLoading ? 'Cargando correo…' : 'Introduce el correo actual o uno nuevo'} value={draft} onChange={e => setEmailDraft(v => ({ ...v, [m.user_id]: e.target.value }))} disabled={!!busy}/><button type="button" disabled={!!busy || !changed || !isValidEmail(draft)} onClick={() => void manageUser('change_email', m.user_id)}>Guardar email</button></div><button type="button" className="admin-link-action" disabled={!!busy || !currentEmail || remaining('reset_password' + m.user_id) > 0} onClick={() => void manageUser('reset_password', m.user_id)}>{busy === 'reset_password' + m.user_id ? 'Enviando…' : remaining('reset_password' + m.user_id) > 0 ? `Reenviar en ${remaining('reset_password' + m.user_id)} s` : 'Enviar enlace para restablecer contraseña'}</button>{userMessage && <p role="status" className="muted">{userMessage}</p>}</div><div className="admin-member-field"><label htmlFor={'member-hours-' + m.user_id}>Horas por semana</label><div className="admin-inline-control"><input id={'member-hours-' + m.user_id} type="number" min="0" max="168" step="0.5" value={capacity} onChange={e => setCapacityDraft(v => ({ ...v, [m.user_id]: e.target.value }))}/><button type="button" disabled={!!busy || !capacityChanged} onClick={() => void saveCapacity(m.user_id)}>Guardar</button></div></div><div className="admin-member-field"><label htmlFor={'member-role-' + m.user_id}>Permisos</label><div className="admin-inline-control"><select id={'member-role-' + m.user_id} value={selectedRole} onChange={e => setRole(v => ({ ...v, [m.user_id]: e.target.value }))}><option value="admin">Administrador</option><option value="partner">Socio</option><option value="collaborator">Colaborador</option></select><button type="button" disabled={!!busy || selectedRole === m.role} onClick={() => void updateRole(m.user_id)}>Guardar</button></div></div></div></article>; })}</div></section><section className="panel"><h2>Registro de auditoría</h2><div className="audit-table"><table><thead><tr><th>Fecha</th><th>Acción</th><th>Tabla</th><th>Usuario</th><th>Registro</th></tr></thead><tbody>{logs.map(l => <tr key={l.id}><td>{new Date(l.created_at).toLocaleString('es-ES')}</td><td>{l.action}</td><td>{l.entity_type}</td><td>{w.name(l.actor_id)}</td><td title={l.entity_id}>{l.entity_id.slice(0, 8)}</td></tr>)}</tbody></table>{!logs.length && <p className="muted">Todavía no hay movimientos registrados desde la activación de la auditoría.</p>}</div></section></>}</Shell>;
}
