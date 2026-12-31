import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, ContinueEditingButton, IconButton, PlanBadge, TextField, ValidationSummary, InlineNotice, type PlanTier } from './primitives';
import { Modal } from './modal';
import { useToast } from './toast';
import { DesignSystemGallery } from './design-system-gallery';

type Glyph = 'settings' | 'bike' | 'map-pin' | 'notebook-pen' | 'clipboard-check' | 'circle-dollar-sign' | 'hand-coins' | 'calendar-clock' | 'menu' | 'home' | 'store' | 'receipt' | 'database' | 'server' | 'bell' | 'user' | 'users' | 'chevron' | 'pencil' | 'key' | 'logout' | 'x' | 'check' | 'arrow-left' | 'chart-pie' | 'wallet' | 'landmark' | 'arrow-left-right' | 'folder' | 'lock';
function Icon({ name, size = 19 }: { name: Glyph; size?: number }) {
  const artwork: Record<Glyph, ReactNode> = {
    bike: <><circle cx="5" cy="17" r="4"/><circle cx="19" cy="17" r="4"/><path d="m5 17 5-9 5 9H5m9-12h4m-3 12 3-9h-4M8 5h3"/></>,
    'map-pin': <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
    home: <><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/></>,
    store: <><path d="M4 10V21h16V10M3 4h18l1 6H2l1-6Z"/><path d="M9 21v-7h6v7"/></>,
    'notebook-pen': <><path d="M13.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.5M2 6h4M2 10h4M2 14h4M2 18h4"/><path d="M21.4 5.6a2.1 2.1 0 0 0-3-3L12 9l-1 4 4-1Z"/></>,
    'clipboard-check': <><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2m1 10 2 2 4-4"/></>,
    'circle-dollar-sign': <><circle cx="12" cy="12" r="10"/><path d="M12 6v12m4-10h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/></>,
    'hand-coins': <><path d="M18 8a3 3 0 1 0-3-3M7 15h2a2 2 0 0 0 0-4H7c-.6 0-1.2.2-1.6.7L2 15m0 0 5 6 3-2h4a3 3 0 0 0 2-.8l5-4.5a2 2 0 0 0-2.7-2.9L13 15H9M2 15v6"/><circle cx="12" cy="7" r="3"/></>,
    'calendar-clock': <><path d="M21 11V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6M16 2v4M8 2v4M3 10h18"/><circle cx="17.5" cy="17.5" r="4.5"/><path d="M17.5 15v2.5l1.5 1"/></>,
    receipt: <><path d="M5 3h14v18l-3-2-4 2-4-2-3 2V3Z"/><path d="M9 8h6M9 12h6M9 16h3"/></>,
    database: <><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/></>,
    server: <><rect x="3" y="3" width="18" height="8" rx="2"/><rect x="3" y="13" width="18" height="8" rx="2"/><path d="M7 7h.01M7 17h.01M11 7h6M11 17h6"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 9h18c0-1-3-2-3-9Z"/><path d="M10 21h4"/></>,
    users: <><circle cx="9" cy="8" r="3.5"/><path d="M2 20v-2a7 7 0 0 1 14 0v2M16 4.8a3.5 3.5 0 0 1 0 6.7M18 14a6 6 0 0 1 4 5.5v.5"/></>,
    user: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>,
    pencil: <><path d="m4 20 4-.8L19 8.2 15.8 5 4.8 16Z"/><path d="m13.8 7 3.2 3.2"/></>,
    key: <><circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l2 2M14.5 8.5l2 2"/></>,
    logout: <><path d="M9 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4"/><path d="m16 7 5 5-5 5M9 12h12"/></>,
    x: <path d="M5 5 19 19M19 5 5 19" />,
    check: <path d="m5 12 4 4L19 6"/>,
    'arrow-left': <path d="m12 19-7-7 7-7M5 12h15"/>,
    'chart-pie': <><path d="M21 12a9 9 0 1 1-9-9v9z"/><path d="M15 3.5a7 7 0 0 1 5.5 5.5H15z"/></>,
    wallet: <><path d="M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2H6a3 3 0 0 1-3-3V7"/><path d="M21 13h-5a2 2 0 0 0 0 4h5"/></>,
    landmark: <path d="m3 9 9-6 9 6H3ZM3 21h18M5 18h14M7 9v9M12 9v9M17 9v9"/>,
    'arrow-left-right': <path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4"/>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="7"/></>,
    folder: <path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{artwork[name]}</svg>;
}

type Panel = 'none' | 'notifications' | 'profile';
type Dialog = 'none' | 'edit' | 'password';
type NavigationIcon = 'settings'|'bike'|'map-pin'|'notebook-pen'|'clipboard-check'|'circle-dollar-sign'|'hand-coins'|'calendar-clock'|'home'|'store'|'receipt'|'database'|'server'|'users'|'chart-pie'|'wallet'|'landmark'|'arrow-left-right'|'folder';
export type HomeShellNavigationContext = {
  rootHref: string;
  title: string;
  icon: NavigationIcon;
  routeKey: string;
  activeHref?: string;
  items: ReadonlyArray<{id:string;label:string;href:string|null;icon:NavigationIcon;blockedReason?:string|null}>;
};
export type HomeShellProps = {
  environment: 'web' | 'core';
  displayName: string;
  email: string;
  onSaveProfile: (name: string) => Promise<void>;
  onChangePassword: (current: string, next: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  accountTag?: string;
  /** Plano real recebido após a autorização do Web; nunca presumir Essencial. */
  accountPlan?: PlanTier | null;
  showGallery?: boolean;
  /** Conteúdo definido pelo roteador do Core; Web mantém Início limpo. */
  children?: ReactNode;
  navigation?: ReadonlyArray<{ label: string; href: string; icon: NavigationIcon; badge?:number; opensContext?:boolean }>;
  navigationContext?: HomeShellNavigationContext;
  activeHref?: string;
  onNavigate?: (href: string) => void;
  notificationCount?: number;
  notificationContent?: ReactNode | ((close:()=>void)=>ReactNode);
};

export function HomeShell({ environment, displayName, email, onSaveProfile, onChangePassword, onSignOut, accountTag, accountPlan, showGallery = false, children, navigation, navigationContext, activeHref, onNavigate, notificationCount=0, notificationContent }: HomeShellProps) {
  const toast = useToast();
  const pendingActionRef = useRef(false);
  const [collapsed, setCollapsed] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 1050px)').matches);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Menu contextual é estado visual, não uma navegação nem uma autorização.
  const [contextDismissed, setContextDismissed] = useState(false);
  useEffect(()=>{setContextDismissed(false);},[navigationContext?.rootHref,navigationContext?.routeKey]);
  const context = navigationContext && !contextDismissed ? navigationContext : undefined;
  const [panel, setPanel] = useState<Panel>('none');
  const [dialog, setDialog] = useState<Dialog>('none');
  const [confirmExit, setConfirmExit] = useState(false);
  const [draftName, setDraftName] = useState(displayName || '');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const initials = (displayName || email || '?').trim().split(/[\s@]+/).slice(0, 2).map(part => part[0]?.toUpperCase() || '').join('');
  const topTag = accountTag || (environment === 'core' ? 'Admin' : '');
  const dirty = dialog === 'edit' ? draftName !== displayName : dialog === 'password' && Boolean(oldPassword || newPassword || repeatPassword);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && dialog === 'none') { setPanel('none'); setDrawerOpen(false); }
    }
    function onOutside(event: PointerEvent) {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) setPanel('none');
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onOutside); };
  }, [dialog]);

  function clearDraft() {
    setOldPassword(''); setNewPassword(''); setRepeatPassword('');
    setError(''); setConfirmExit(false);
  }
  function finishDialog() { setDialog('none'); clearDraft(); }
  function requestClose() {
    if (busy) return;
    if (confirmExit) { setConfirmExit(false); return; }
    if (dirty) { setError(''); setConfirmExit(true); return; }
    finishDialog();
  }
  function openDialog(next: Dialog) {
    setPanel('none'); setError(''); setConfirmExit(false); setDraftName(displayName);
    setOldPassword(''); setNewPassword(''); setRepeatPassword(''); setDialog(next);
  }
  async function saveProfile() {
    if (pendingActionRef.current) return;
    setError('');
    if (!draftName.trim() || draftName.trim().length > 120) { setError('Informe um nome de até 120 caracteres.'); setConfirmExit(false); return; }
    pendingActionRef.current = true; setBusy(true);
    try { await onSaveProfile(draftName.trim()); finishDialog(); toast.success('Perfil atualizado.'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível atualizar seu perfil.'); setConfirmExit(false); }
    finally { pendingActionRef.current = false; setBusy(false); }
  }
  async function savePassword() {
    if (pendingActionRef.current) return;
    setError('');
    if (!oldPassword) { setError('Informe sua senha atual.'); setConfirmExit(false); return; }
    if (newPassword.length < 8) { setError('A nova senha deve ter pelo menos 8 caracteres.'); setConfirmExit(false); return; }
    if (newPassword !== repeatPassword) { setError('A confirmação da senha não corresponde.'); setConfirmExit(false); return; }
    pendingActionRef.current = true; setBusy(true);
    try { await onChangePassword(oldPassword, newPassword); finishDialog(); toast.success('Senha alterada.'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível alterar a senha.'); setConfirmExit(false); }
    finally { pendingActionRef.current = false; setBusy(false); }
  }
  async function exit() {
    if (pendingActionRef.current) return;
    pendingActionRef.current = true; setBusy(true); setPanel('none'); setError('');
    try { await onSignOut(); }
    catch { toast.error('Não foi possível encerrar sua sessão.'); }
    finally { pendingActionRef.current = false; setBusy(false); }
  }
  return <div className={`mobbi-shell mobbi-shell--${environment}${collapsed ? ' is-collapsed' : ''}${drawerOpen ? ' drawer-open' : ''}`}>
    {drawerOpen && <button className="mobbi-shell__scrim" aria-label="Fechar navegação" onClick={() => setDrawerOpen(false)} type="button" />}
    <aside className="mobbi-shell__sidebar" aria-label="Navegação principal">
      <div className="mobbi-shell__brand-row">
        <img src="/brand/mobbi-logo.svg" alt="Mobbi" className="mobbi-shell__brand" />
        <img src="/brand/mobbi-favicon.svg" alt="" aria-hidden="true" className="mobbi-shell__brand-icon" />
      </div>
      <nav className={`mobbi-shell__nav${context?' mobbi-shell__nav--context':''}`} aria-label={context?`Menu ${context.title}`:'Menu principal'}>
        <div key={context?.rootHref??'principal'} className={`mobbi-shell__nav-level${navigationContext?' mobbi-shell__nav-level--transition':''}`} data-level={context?'context':'principal'}>
          {context ? <>
            <button type="button" className="mobbi-shell__nav-link" data-nav-back="true" title="Voltar ao menu principal" onClick={()=>setContextDismissed(true)}><Icon name="arrow-left" size={18}/><span>Voltar</span></button>
            <div className="mobbi-shell__nav-context-title" title={context.title}><Icon name={context.icon} size={18}/><span>{context.title}</span></div>
            {context.items.map(item=>item.href?<a key={item.id} href={item.href} className={`mobbi-shell__nav-link${context.activeHref===item.href?' is-active':''}`} aria-current={context.activeHref===item.href?'page':undefined} title={item.label} onClick={event=>{
              if(event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
              event.preventDefault();setDrawerOpen(false);onNavigate?.(item.href!);
            }}><Icon name={item.icon} size={18}/><span>{item.label}</span></a>:<div key={item.id} className="mobbi-shell__nav-link mobbi-shell__nav-link--blocked" aria-disabled="true" aria-label={`${item.label} — ${item.blockedReason??'Indisponível'}`} title={`${item.label} — ${item.blockedReason??'Indisponível'}`}><Icon name={item.icon} size={18}/><span>{item.label}</span><Icon name="lock" size={14}/></div>)}
          </> : navigation ? navigation.map(item => <a key={item.href} href={item.href}
            className={`mobbi-shell__nav-link${activeHref === item.href ? ' is-active' : ''}`}
            aria-current={activeHref === item.href ? 'page' : undefined} title={item.label}
            onClick={event => {
              if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
              event.preventDefault();
              if(item.opensContext){
                if(navigationContext?.rootHref===item.href){setContextDismissed(false);return;}
                // No celular, mantém o drawer aberto para a escolha da subseção.
                onNavigate?.(item.href);return;
              }
              setDrawerOpen(false); onNavigate?.(item.href);
            }}><Icon name={item.icon} size={18}/><span>{item.label}</span>{Boolean(item.badge)&&<span className="mobbi-shell__nav-badge" aria-label={`${item.badge} unidades em montagem`}>{item.badge}</span>}{item.opensContext&&<span className="mobbi-shell__nav-enter"><Icon name="chevron" size={14}/></span>}</a>)
            : <button className="mobbi-shell__nav-link is-active" type="button" aria-current="page" title="Início" onClick={() => setDrawerOpen(false)}><Icon name="home" size={18}/><span>Início</span></button>}
        </div>
      </nav>
      <div className="mobbi-shell__sidebar-bottom"><span>{environment === 'core' ? 'Administração da plataforma' : 'Gestão e Cardápios Web'}</span></div>
    </aside>
    <div className="mobbi-shell__workspace">
      <header className="mobbi-shell__topbar">
        <IconButton className="mobbi-shell__mobile-menu" label={drawerOpen ? 'Fechar menu' : 'Abrir menu'} aria-expanded={drawerOpen} onClick={() => setDrawerOpen(x => !x)}><Icon name="menu"/></IconButton>
        <IconButton className="mobbi-shell__collapse mobbi-shell__collapse--top" label={collapsed ? 'Expandir painel lateral' : 'Recolher painel lateral'} onClick={() => setCollapsed(x => !x)}><Icon name="chevron" size={18}/></IconButton>
        <div className="mobbi-shell__top-spacer" aria-hidden="true" />
        <div className="mobbi-shell__top-actions" ref={panelRef}>
          {environment === 'web' ? (accountPlan ? <PlanBadge plan={accountPlan} className="mobbi-shell__plan-tag"/> : null)
            : <span className="mobbi-shell__account-tag mobbi-shell__account-tag--core">{topTag}</span>}
          <IconButton className={`mobbi-shell__icon-btn mobbi-shell__notification-trigger${panel === 'notifications' ? ' is-selected' : ''}`} label={notificationCount?`Notificações (${notificationCount} não lidas)`:'Notificações'} aria-expanded={panel === 'notifications'} onClick={() => setPanel(v => v === 'notifications' ? 'none' : 'notifications')}><Icon name="bell" size={19}/>{notificationCount>0&&<span aria-hidden="true" className="mobbi-shell__notification-badge">{notificationCount}</span>}</IconButton>
          <button ref={profileButtonRef} type="button" className={`mobbi-shell__avatar${panel === 'profile' ? ' is-selected' : ''}`} aria-label="Menu de perfil" title="Meu perfil" aria-expanded={panel === 'profile'} onClick={() => setPanel(v => v === 'profile' ? 'none' : 'profile')}>{initials}</button>
          {panel === 'notifications' && <>{environment==='web'&&notificationContent&&<div className="mobbi-shell__notice-scrim" aria-hidden="true" onClick={()=>setPanel('none')}/>}<div className={`mobbi-shell__popover mobbi-shell__popover--notice${environment==='web'&&notificationContent?' mobbi-shell__popover--notice-web':''}`} role="region" aria-label="Notificações"><div className="mobbi-shell__popover-title">Notificações{environment==='web'&&notificationContent&&<IconButton className="mobbi-shell__notice-close" label="Fechar notificações" onClick={()=>setPanel('none')}><Icon name="x" size={17}/></IconButton>}</div>{typeof notificationContent==='function'?notificationContent(()=>setPanel('none')):notificationContent??<p className="mobbi-shell__empty">Nenhuma notificação por enquanto.</p>}</div></>}
          {panel === 'profile' && <div className="mobbi-shell__popover mobbi-shell__popover--profile" aria-label="Opções do perfil">
            <div className="mobbi-shell__profile-info"><strong>{displayName || 'Meu perfil'}</strong><span title={email}>{email}</span></div>
            <button type="button" onClick={() => openDialog('edit')}><Icon name="pencil" size={16}/>Editar perfil</button>
            <button type="button" onClick={() => openDialog('password')}><Icon name="key" size={16}/>Alterar senha</button>
            <button type="button" onClick={() => void exit()} disabled={busy}><Icon name="logout" size={16}/>Sair</button>
          </div>}
        </div>
      </header>
      <main className="mobbi-shell__content">{children ?? <h1>Início</h1>}{showGallery && <DesignSystemGallery />}</main>
    </div>
    <Modal open={dialog !== 'none'} title={confirmExit ? 'Alterações não salvas' : dialog === 'edit' ? 'Editar perfil' : 'Alterar senha'}
      onRequestClose={requestClose} busy={busy} returnFocusRef={profileButtonRef}
      footer={confirmExit ? <>
        <ContinueEditingButton disabled={busy} onClick={() => setConfirmExit(false)} />
        <Button variant="danger" disabled={busy} onClick={finishDialog}>Descartar</Button>
        <Button loading={busy} loadingLabel="Salvando..." onClick={() => void (dialog === 'edit' ? saveProfile() : savePassword())}>Salvar</Button>
      </> : <>
        <Button variant="secondary" disabled={busy} onClick={requestClose}>Cancelar</Button>
        <Button type="submit" form="mobbi-profile-form" loading={busy} loadingLabel="Salvando...">Salvar</Button>
      </>}>
      {confirmExit ? <InlineNotice>Você fez alterações que ainda não foram salvas. Escolha salvar, descartar ou continuar editando.</InlineNotice> : <form id="mobbi-profile-form" onSubmit={event => { event.preventDefault(); void (dialog === 'edit' ? saveProfile() : savePassword()); }}>
        {error && <ValidationSummary>{error}</ValidationSummary>}
        {dialog === 'edit' ? <>
          <TextField label="Nome de exibição" id="profile-name" value={draftName} maxLength={120} required autoFocus onChange={event => { setDraftName(event.target.value); setError(''); }} error={error?.includes('nome') ? error : undefined}/>
          <TextField label="E-mail" id="profile-email" value={email} disabled title="E-mail gerenciado pelo administrador" />
        </> : <>
          <TextField label="Senha atual" id="password-old" type="password" autoComplete="current-password" required autoFocus value={oldPassword} onChange={event => { setOldPassword(event.target.value); setError(''); }} error={error?.includes('atual') ? error : undefined}/>
          <TextField label="Nova senha" id="password-new" type="password" autoComplete="new-password" minLength={8} required value={newPassword} onChange={event => { setNewPassword(event.target.value); setError(''); }} error={error?.includes('nova senha') ? error : undefined}/>
          <TextField label="Confirmar nova senha" id="password-confirm" type="password" autoComplete="new-password" required value={repeatPassword} onChange={event => { setRepeatPassword(event.target.value); setError(''); }} error={error?.includes('confirmação') ? error : undefined}/>
        </>}
      </form>}
    </Modal>
  </div>;
}
