import {definirCacheCore} from './services/cache-sessao';
import {doc,onSnapshot} from 'firebase/firestore';
import {parseCoreAdminRecord} from './services/core-admin-permission.js';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button, TextField, HomeShell, IconButton, useToast } from '@mobbi/ui';
import type { User } from 'firebase/auth';
import {
  firebaseConfigured, readableAuthError, requestAccessLink, setPasswordFromLink,
  signIn, signOutNow, verifyPasswordLink, observeAuthSession, saveDisplayName, changeCurrentPassword, getCoreAdminAccess, getCoreFirestore
} from './services/firebase-auth';
import { ListaEstabelecimentos, NovoEstabelecimento, DetalheEstabelecimento, limparCursoresCore } from './modules/estabelecimentos/EstabelecimentosPage';
import { CORE_HOME, CORE_LISTA, CORE_ARMAZENAMENTO, CORE_INFRAESTRUTURA, resolverRota, urlAba, podeSairPara, irParaCore, indiceHistorico, prepararHistoricoCore } from './modules/estabelecimentos/core-routes.mjs';
import { InfraestruturaPage } from './modules/infraestrutura/InfraestruturaPage';
import { withMobbiLoading } from './lib/with-loader';

type Screen = 'login' | 'recover' | 'first' | 'password' | 'signed';
type SymbolName = 'eye' | 'eye-off' | 'arrow-left' | 'help' | 'close' | 'mail' | 'shield' | 'check';

function Symbol({ name, size = 18 }: { name: SymbolName; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const };
  const paths: Record<SymbolName, ReactNode> = {
    eye: <><path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></>,
    'eye-off': <><path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/><path d="M3 3 21 21" stroke="#fff" strokeWidth={4.3}/><path d="M3 3 21 21"/></>,
    'arrow-left': <><path d="m14.5 6.5-5.5 5.5 5.5 5.5M9.2 12H21"/></>,
    help: <><circle cx="12" cy="12" r="9"/><path d="M10.125 8.875C10.125 7.83947 10.9645 7 12 7C13.0355 7 13.875 7.83947 13.875 8.875C13.875 9.56245 13.505 10.1635 12.9534 10.4899C12.478 10.7711 12 11.1977 12 11.75V13"/><circle cx="12" cy="16" r="1" fill="currentColor" stroke="none"/></>,
    close: <><path d="M5 5 19 19M19 5 5 19"/></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></>,
    shield: <><path d="m12 2 8 4v6c0 5.4-3.6 8-8 10-4.4-2-8-4.6-8-10V6l8-4Z"/><path d="m9 12 2 2 4-4"/></>,
    check: <><path d="m5 12 4 4L19 6"/></>
  };
  return <svg {...common}>{paths[name]}</svg>;
}

const params = new URLSearchParams(window.location.search);
const passwordCode = params.get('oobCode') || '';
const passwordLink = params.get('mode') === 'resetPassword' && Boolean(passwordCode);

export function App() {
  const toast = useToast();
  const requestInProgress = useRef(false);
  const [screen, setScreen] = useState<Screen>(passwordLink ? 'password' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const [linkVerified, setLinkVerified] = useState(false);
  const [activeUser, setActiveUser] = useState<User | null>(null);
  const [coreAuthorized, setCoreAuthorized] = useState(false);
  const [checkingSession, setCheckingSession] = useState(firebaseConfigured);
  const [profileLabel, setProfileLabel] = useState('');
  const [coreLocation, setCoreLocation] = useState(() => window.location.pathname + window.location.search);
  useEffect(() => {
    prepararHistoricoCore();
    let previousIndex = indiceHistorico();
    let previous = window.location.pathname + window.location.search;
    let restoring = false;
    const onNavigate = () => {
      previousIndex = indiceHistorico();
      previous = window.location.pathname + window.location.search;
      setCoreLocation(previous);
    };
    const onPop = () => {
      const target = window.location.pathname + window.location.search;
      const targetIndex = indiceHistorico();
      if (restoring && target === previous) { restoring = false; return; }
      const delta = targetIndex - previousIndex;
      if (!podeSairPara(target,delta)) {
        // Restaura a posição de histórico antes de pedir Salvar/Descartar.
        // Não insere páginas artificiais (Back/Forward continua consistente).
        if (delta !== 0) { restoring = true; window.history.go(-delta); }
        else { window.history.replaceState({...window.history.state,__mobbiIndice:previousIndex}, '', previous); }
        return;
      }
      previousIndex = targetIndex;
      previous = target;
      setCoreLocation(target);
    };
    window.addEventListener('mobbi:core-navigate', onNavigate);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('mobbi:core-navigate', onNavigate);
      window.removeEventListener('popstate', onPop);
    };
  }, []);
  useEffect(() => {
    if (coreAuthorized && ['/', '/index.html', '/core', '/core/'].includes(window.location.pathname)) {
      irParaCore(CORE_HOME, true);
    }
  }, [coreAuthorized]);
  useEffect(() => {
    // Quem ainda usa /cadastro.html (favoritos/links antigos) é redirecionado
    // sem criar uma entrada extra no histórico do navegador.
    if (!coreAuthorized) return;
    const match = /^\/core\/estabelecimentos\/([a-zA-Z0-9_-]{1,128})\/cadastro\.html$/.exec(coreLocation.split('?')[0]);
    if (match) irParaCore(urlAba(match[1], 'editar'), true);
  }, [coreAuthorized, coreLocation]);

  useEffect(() => { if (error) toast.error(error); }, [error, toast]);
  useEffect(() => { if (notice) toast.success(notice); }, [notice, toast]);

  useEffect(() => {
    if (!passwordLink || !firebaseConfigured) return;
    let valid = true;
    withMobbiLoading(() => verifyPasswordLink(passwordCode), 'Verificando link...')
      .then(linkEmail => { if (valid) { setEmail(linkEmail); setLinkVerified(true); } })
      .catch(err => { if (valid) setError(readableAuthError(err)); });
    return () => { valid = false; };
  }, []);

  useEffect(() => {
    let live = true;
    let revision = 0;
    const unsubscribe = observeAuthSession(user => {
      const current = ++revision;
      definirCacheCore(null);limparCursoresCore();
      setActiveUser(null);
      setCoreAuthorized(false);
      setCheckingSession(Boolean(user));
      if (!user) {
        setCheckingSession(false);
        return;
      }
      // O Core só exibe o painel após consultar a permissão do UID no Firestore.
      void (async () => {
        try {
          const access = await getCoreAdminAccess(user);
          if (!live || current !== revision) return;
          if (!access.authorized) {
            setError('Acesso restrito. Sua conta não tem permissão para administrar a Mobbi Core.');
            await signOutNow();
            return;
          }
          setActiveUser(user);
          setCoreAuthorized(true);
          setProfileLabel(user.displayName?.trim() || access.name);
        } catch (err) {
          if (live && current === revision) {
            const code = typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
            setError(code === 'permission-denied'
              ? 'O Firestore não autorizou a leitura do seu cadastro Core. Confira as regras publicadas.'
              : 'Não foi possível validar sua permissão. Verifique a conexão e tente novamente.');
            await signOutNow().catch(() => undefined);
          }
        } finally {
          if (live && current === revision) setCheckingSession(false);
        }
      })();
    });
    return () => { live = false; ++revision; unsubscribe(); };
  }, []);

  // O cache administrativo só existe após confirmação do documento próprio.
  useEffect(()=>{
    if(!activeUser||!coreAuthorized)return;
    const bloquear=()=>{definirCacheCore(null);limparCursoresCore();setCoreAuthorized(false);setActiveUser(null);setScreen('signed');};
    const stop=onSnapshot(doc(getCoreFirestore(),'coreAdmins',activeUser.uid),{includeMetadataChanges:true},snap=>{
      if(snap.metadata.fromCache||snap.metadata.hasPendingWrites){definirCacheCore(null);return;}
      if(!snap.exists()||!parseCoreAdminRecord(snap.data()).authorized){bloquear();return;}
      definirCacheCore(activeUser.uid);
    },bloquear);
    return()=>{stop();definirCacheCore(null);};
  },[activeUser?.uid,coreAuthorized]);

  function navigate(next: Screen) {
    setScreen(next);
    setPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setError('');
    setNotice('');
  }

  async function execute(action: () => Promise<void>, label: string) {
    if (requestInProgress.current) return;
    requestInProgress.current = true;
    setError(''); setNotice(''); setBusy(true);
    try { await withMobbiLoading(action, label); }
    catch (err) { setError(readableAuthError(err)); }
    finally { requestInProgress.current = false; setBusy(false); }
  }

  function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void execute(async () => {
      await signIn(email, password);
      // Login Firebase ≠ permissão Core. NÃO liberar dados administrativos sem validação backend.
      // A sessão observada troca login pelo layout vazio de Início.
    }, 'Validando acesso...');
  }

  function handleEmailAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void execute(async () => {
      await requestAccessLink(email);
      setNotice(screen === 'first'
        ? 'Se o e-mail estiver pré-cadastrado, você receberá instruções para definir sua senha.'
        : 'Se o e-mail estiver cadastrado, você receberá instruções para redefinir sua senha.');
    }, 'Enviando instruções...');
  }

  function handleNewPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword.length < 8) { setError('Use pelo menos 8 caracteres para sua senha.'); return; }
    if (newPassword !== confirmPassword) { setError('As senhas informadas não coincidem.'); return; }
    if (!passwordCode || !linkVerified) {
      setError('Para criar a senha, abra um link válido de primeiro acesso enviado ao seu e-mail.');
      return;
    }
    void execute(async () => {
      await setPasswordFromLink(passwordCode, newPassword);
      window.history.replaceState({}, '', window.location.pathname);
      navigate('login');
      setNotice('Senha criada com sucesso. Agora você pode entrar.');
    }, 'Criando sua senha...');
  }

  async function previewLoader() {
    setHelpOpen(false);
    await withMobbiLoading(() => new Promise<void>(resolve => window.setTimeout(resolve, 1250)), 'Carregando Mobbi...');
  }

  const intro = {
    login: ['Bem-vindo ao Core', 'Entre com suas credenciais de administração da plataforma.'],
    recover: ['Recuperar senha', 'Enviaremos as instruções ao seu e-mail cadastrado.'],
    first: ['Primeiro acesso', 'Seu e-mail deve ser autorizado para o Core antes da ativação.'],
    password: ['Crie sua senha', 'Defina uma senha pessoal para acessar o Core.'],
    signed: ['Identidade confirmada', 'A autenticação foi concluída; o acesso administrativo depende de autorização no Core.'],
  } as const;

  if (checkingSession) {
    return <main className="login-page" aria-busy="true"><span className="login-session-check">Verificando sessão...</span></main>;
  }
  if (activeUser && coreAuthorized) {
    const route = resolverRota(coreLocation.split('?')[0]);
    const content = route.tipo === 'inicio' ? <h1>Início</h1>
      : route.tipo === 'lista' ? <ListaEstabelecimentos key={coreLocation} locationKey={coreLocation} />
      : route.tipo === 'novo' ? <NovoEstabelecimento usuario={activeUser} />
      : route.tipo === 'estabelecimento' && route.id && route.aba
        ? <DetalheEstabelecimento key={route.id} id={route.id} aba={route.aba} usuario={activeUser} />
      : route.tipo === 'infraestrutura' ? <InfraestruturaPage key={coreLocation} previa={import.meta.env.DEV && new URLSearchParams(coreLocation.split('?')[1] || '').get('previa') === 'contingencia'} />
      : route.tipo === 'armazenamento' ? <div className="core-est"><h1>Armazenamento</h1><p className="core-est__feedback">Área global da infraestrutura Mobbi. Será construída em etapa própria; não representa o consumo de um estabelecimento.</p></div>
      : <div className="core-est"><h1>Página não encontrada</h1><p className="core-est__feedback">Este endereço não corresponde a uma tela do Core.</p><a href={CORE_HOME} onClick={event => {event.preventDefault();irParaCore(CORE_HOME);}}>Ir para Início</a></div>;
    const activeHref = route.tipo === 'inicio' ? CORE_HOME : route.tipo === 'armazenamento' ? CORE_ARMAZENAMENTO : route.tipo === 'infraestrutura' ? CORE_INFRAESTRUTURA : CORE_LISTA;
    return <HomeShell
      environment="core"
      displayName={profileLabel}
      email={activeUser.email || ''}
      onSaveProfile={async name => {
        try { const saved = await saveDisplayName(name); setProfileLabel(saved); }
        catch (err) { throw new Error(readableAuthError(err)); }
      }}
      onChangePassword={async (current, next) => {
        try { await changeCurrentPassword(current, next); }
        catch (err) { throw new Error(readableAuthError(err)); }
      }}
      onSignOut={async()=>{definirCacheCore(null);limparCursoresCore();await signOutNow();}}
      accountTag="Admin"
      navigation={[
        {label:'Início',href:CORE_HOME,icon:'home'},
        {label:'Estabelecimentos',href:CORE_LISTA,icon:'store'},
        {label:'Armazenamento',href:CORE_ARMAZENAMENTO,icon:'database'},
        {label:'Infraestrutura',href:CORE_INFRAESTRUTURA,icon:'server'},
      ]}
      activeHref={activeHref}
      onNavigate={href => {irParaCore(href);}}
      showGallery={import.meta.env.DEV && new URLSearchParams(window.location.search).get('ui') === 'gallery'}
    >{content}</HomeShell>;
  }

  return <main className="login-page core-login-page">
    <button className="help-trigger" type="button" onClick={() => setHelpOpen(v => !v)} aria-expanded={helpOpen} aria-controls="help-panel">
      <Symbol name="help" size={17}/> Ajuda
    </button>
    {helpOpen && <section className="help-popover" id="help-panel" role="region" aria-label="Ajuda de acesso administrativo">
      <div className="help-popover__head"><strong>Precisa de ajuda?</strong><IconButton label="Fechar ajuda" onClick={() => setHelpOpen(false)}><Symbol name="close" size={17}/></IconButton></div>
      <p>O administrador responsável pela plataforma libera seu e-mail. Use <b>Primeiro acesso</b> para definir sua senha após receber o convite.</p>
      <p>Se já tem acesso, mas esqueceu sua senha, escolha <b>Esqueci minha senha</b>.</p>
      {import.meta.env.DEV && <button type="button" className="help-popover__preview" onClick={() => void previewLoader()}>Pré-visualizar loading original</button>}
    </section>}

    <section className="login-card" aria-labelledby="login-title">
      <header className="login-brand">
        <img className="login-brand__logo" src="/brand/mobbi-logo.svg" alt="Mobbi" width="155" height="68" />
        <span className="login-brand__descriptor">ADMINISTRAÇÃO DA PLATAFORMA</span>
      </header>
      <div className="login-heading">
        {screen !== 'login' && screen !== 'signed' && <button type="button" className="login-back" onClick={() => navigate('login')} aria-label="Voltar para entrar"><Symbol name="arrow-left" size={20}/> Voltar</button>}
        <h1 id="login-title">{intro[screen][0]}</h1>
        <p>{intro[screen][1]}</p>
      </div>

      {screen === 'login' && <form className="login-form" onSubmit={handleLogin}>
        <TextField id="login-email" label="E-mail" type="email" autoComplete="username" inputMode="email" placeholder="seuemail@exemplo.com" required value={email} onChange={e => setEmail(e.target.value)}/>
        <div className="password-group">
          <TextField id="login-password" label="Senha" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Sua senha de acesso" required value={password} onChange={e => setPassword(e.target.value)} trailing={<IconButton label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowPassword(v => !v)}><Symbol name={showPassword ? 'eye' : 'eye-off'}/></IconButton>}/>
          <button className="login-inline-link" type="button" onClick={() => navigate('recover')}>Esqueci minha senha</button>
        </div>
        <Button full type="submit" loading={busy} loadingLabel="Entrando...">Entrar</Button>
      </form>}

      {(screen === 'recover' || screen === 'first') && <form className="login-form" onSubmit={handleEmailAction}>
        <TextField id="recovery-email" label="E-mail" type="email" autoComplete="email" inputMode="email" placeholder="seuemail@exemplo.com" required value={email} onChange={e => setEmail(e.target.value)}/>
        <div className="login-explainer"><Symbol name={screen === 'first' ? 'shield' : 'mail'} size={19}/><span>{screen === 'first' ? 'Somente pessoas previamente cadastradas e autorizadas para o Core poderão ativar o acesso.' : 'Por segurança, não informamos se um e-mail está ou não cadastrado.'}</span></div>
        <Button full type="submit" loading={busy} loadingLabel="Enviando...">{screen === 'first' ? 'Receber link de ativação' : 'Enviar instruções'}</Button>
        {screen === 'first' && !firebaseConfigured && <button className="login-preview-link" type="button" onClick={() => navigate('password')}>Visualizar etapa de criação de senha (prévia)</button>}
      </form>}

      {screen === 'password' && <form className="login-form" onSubmit={handleNewPassword}>
        {email && <div className="login-email-reference"><Symbol name="mail" size={15}/>{email}</div>}
        <TextField id="new-password" label="Nova senha" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Mínimo de 8 caracteres" required minLength={8} value={newPassword} onChange={e => setNewPassword(e.target.value)} trailing={<IconButton label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowPassword(v => !v)}><Symbol name={showPassword ? 'eye' : 'eye-off'}/></IconButton>}/>
        <TextField id="confirm-password" label="Confirmar senha" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Repita a nova senha" required value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}/>
        <Button full type="submit" loading={busy} loadingLabel="Criando senha...">Criar minha senha</Button>
        {!passwordCode && <p className="login-helper">Prévia visual: a senha só será criada após abrir um convite válido recebido por e-mail.</p>}
      </form>}

      {screen === 'signed' && <div className="signed-content"><div className="signed-icon"><Symbol name="check" size={22}/></div><p>O painel administrativo será liberado somente após validação do vínculo e das permissões no backend. Nenhum dado de empresas foi aberto nesta etapa.</p><Button variant="secondary" full type="button" onClick={() => void execute(async () => { await signOutNow(); navigate('login'); }, 'Encerrando sessão...')}>Sair</Button></div>}

      

      {screen === 'login' && <div className="first-access-action">
        <div className="first-access-action__separator" aria-hidden="true"><span/> <small>OU</small> <span/></div>
        <div className="first-access-action__title">Sua primeira vez por aqui?</div>
        <Button variant="secondary" full type="button" onClick={() => navigate('first')}>Primeiro acesso</Button>
      </div>}
      <footer className="login-footer">
        <span>Mobbi Core · Acesso administrativo</span>
        {!firebaseConfigured && <span className="login-footer__preview">Prévia visual — Firebase pendente</span>}
      </footer>
    </section>
  </main>;
}
