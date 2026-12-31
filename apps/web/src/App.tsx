import {DadosLojaPage} from './modules/configuracoes/DadosLojaPage';
import {configuracoesAtivas} from './modules/configuracoes/configuracoes.service';
import {CONFIGURACOES_HOME,resolverRotaConfiguracoes,menuConfiguracoes} from './modules/configuracoes/configuracoes.model.mjs';
import {deliveryAtivo} from './modules/delivery/delivery.service';
import {deliveryContingenciaAtiva,deliveryContingenciaSDK} from './modules/delivery/delivery-contingencia.service';
import {DeliveryPage} from './modules/delivery/DeliveryPage';
import {deliveryPreviaLocal} from './modules/delivery/delivery.local';
import {DELIVERY_HOME,menuDelivery,resolverRotaDelivery} from './modules/delivery/delivery.model.mjs';
import {visaoGeralLocal} from './modules/financeiro/visao-geral.local';
import {conciliacaoAtiva} from './modules/financeiro/conciliacao-financeira.service';
import {definirCacheWeb,definirModoCacheWeb,limparCacheWeb} from './services/cache-sessao';
import {contasPagarLocal} from './modules/financeiro/contas-pagar.service';
import {cadastrosAtivos} from './modules/financeiro/cadastros.service';
import {FinanceiroPage} from './modules/financeiro/FinanceiroPage';
import {FINANCEIRO_HOME} from './modules/financeiro/recebimentos.model.mjs';
import {resolverRotaFinanceiroWeb,menuFinanceiro,FINANCEIRO_CONTAS_RECEBER,FINANCEIRO_RECEBIMENTOS_LEGADO} from './modules/financeiro/financeiro.routes.mjs';
import {financeiroAtivo,financeiroVisivel,financeiroPreviaLocal} from './modules/financeiro/recebimentos.service';
import {origemFilaResponsavel,contingenciaIntegradaHabilitada} from './modules/pedidos/contingencia-integrada.service';
import { useEffect, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { Button, TextField, HomeShell, IconButton, useToast } from '@mobbi/ui';
import type { User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { getWebFirestore } from './services/firebase-firestore';
import {
  firebaseConfigured, readableAuthError, requestAccessLink, setPasswordFromLink,
  signIn, signOutNow, verifyPasswordLink, observeAuthSession, saveDisplayName, changeCurrentPassword,
  criarCredencialPrimeiroAcesso, desfazerCredencialSemAutorizacao
} from './services/firebase-auth';
import { consultarVinculoWeb, consultarConviteDoEmail, concluirVinculoWeb, consultarPlanoDoEstabelecimento, validarEmailPrimeiroAcesso, type VinculoWeb } from './services/acesso-estabelecimento';
import { withMobbiLoading } from './lib/with-loader';
import { ListaCardapio, FormularioItemCardapio, CategoriasCardapio, CardapioNaoEncontrado } from './modules/cardapio/CardapioPage';
import { CardapioItemDetalhe } from './modules/cardapio/CardapioItemDetalhe';
import { resolverRotaWeb, CARDAPIO_HOME, CARDAPIO_INICIO } from './modules/cardapio/cardapio.model.mjs';
import { prepararHistoricoWeb, indiceWeb, podeSairWeb, irParaWeb } from './modules/cardapio/web-routes.mjs';
import { CaixaInicio } from './modules/caixa/CaixaInicio';
import { CaixaPreviewProvider } from './modules/caixa/CaixaPreviewContext';
import { CaixaRealProvider, useCaixaReal } from './modules/caixa/CaixaRealContext';
import { ColaboradorShell } from './modules/usuarios/ColaboradorShell';
import { UsuariosPage } from './modules/usuarios/UsuariosPage';
import { USUARIOS_HOME, podeGerenciarUsuarios } from './modules/usuarios/usuarios.model.mjs';
import { NotificacoesHomeShell, NOTIFICACOES_HOME } from './modules/notificacoes/NotificacoesPedidos';
import { FilaPedidosProvider } from './modules/pedidos/useFilasPedidos';
import { obterAlarmeNovoPedido } from './modules/pedidos/alarmeNovoPedido.mjs';
import { AlarmeNovoPedidoGlobal } from './modules/pedidos/AlarmeNovoPedidoGlobal';
import { PedidosPage } from './modules/pedidos/PedidosPage';
import { PEDIDOS_HOME, resolverRotaPedidosWeb } from './modules/pedidos/pedidos.routes.mjs';
import { ComandaProvider, useComanda } from './modules/comanda/ComandaContext';
import { ComandaFlutuante } from './modules/comanda/ComandaFlutuante';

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

/** O repositório vive na sessão autorizada, não na rota operacional. */
function FilaResponsavel({vinculo,plano,children}:{vinculo:VinculoWeb;plano:string;children:ReactNode}){
  const caixa=useCaixaReal();
  return <FilaPedidosProvider estabelecimentoId={vinculo.estabelecimentoId} usuarioId={vinculo.uid} origem={caixa.habilitado&&vinculo.papel==='responsavel'?origemFilaResponsavel(vinculo.estabelecimentoId):null} autorizacao={JSON.stringify([vinculo.papel,vinculo.email,plano])} avisosFinanceiros={vinculo.papel==='responsavel'&&financeiroAtivo(vinculo.estabelecimentoId)} responsavel={vinculo.papel==='responsavel'} destinos={{aceite:vinculo.papel==='responsavel',atendimento:vinculo.papel==='responsavel',delivery:deliveryAtivo(vinculo.estabelecimentoId)}}>{children}</FilaPedidosProvider>;
}

/** A comanda permanece montada enquanto a rota do Web muda. */
function ComandaHomeShell(props:ComponentProps<typeof HomeShell>){
  const {quantidade,limparSessao}=useComanda();
  const nav=props.navigation?.map(item=>item.href===CARDAPIO_HOME?{...item,badge:quantidade}:item);
  return <NotificacoesHomeShell {...props} navigation={nav} onSignOut={async()=>{await props.onSignOut();limparSessao();}}>
    {props.children}<ComandaFlutuante/>
  </NotificacoesHomeShell>;
}

const params = new URLSearchParams(window.location.search);
const passwordCode = params.get('oobCode') || '';
const passwordLink = params.get('mode') === 'resetPassword' && Boolean(passwordCode);
const onFirstAccessRoute = window.location.pathname === '/web/primeiro-acesso.html';

export function App() {
  const toast = useToast();
  const requestInProgress = useRef(false);
  const [screen, setScreen] = useState<Screen>(passwordLink ? 'password' : onFirstAccessRoute ? 'first' : 'login');
  const [webPath, setWebPath] = useState(window.location.pathname);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [primeiroAcessoEtapa, setPrimeiroAcessoEtapa] = useState<'email'|'senha'>('email');
  const [emailValidado, setEmailValidado] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const [linkVerified, setLinkVerified] = useState(false);
  const [activeUser, setActiveUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(firebaseConfigured);
  const [profileLabel, setProfileLabel] = useState('');
  const [webAccess, setWebAccess] = useState<VinculoWeb|null>(null);
  const [webPlan, setWebPlan] = useState<'essencial'|'plus'|'pro'|null>(null);
  const ativandoPrimeiroAcesso = useRef(false);
  const [accessDenied, setAccessDenied] = useState(false);

  // URLs próprias da área autenticada, preservando Back/Forward e guardas de edição.
  useEffect(() => {
    prepararHistoricoWeb();
    let lastIndex=indiceWeb();
    let lastUrl=window.location.pathname+window.location.search;
    let restoring=false;
    const internal=()=>{lastIndex=indiceWeb();lastUrl=window.location.pathname+window.location.search;setWebPath(window.location.pathname);};
    const back=()=>{
      if(restoring){restoring=false;return;}
      const target=window.location.pathname+window.location.search;
      const nextIndex=indiceWeb();
      if(!podeSairWeb(target)){
        if(lastIndex!==nextIndex){restoring=true;window.history.go(lastIndex-nextIndex);}
        else window.history.replaceState({...window.history.state,__mobbiWebIndice:lastIndex},'',lastUrl);
        return;
      }
      lastIndex=nextIndex;lastUrl=target;setWebPath(window.location.pathname);
    };
    window.addEventListener('mobbi:web-navigate',internal);
    window.addEventListener('popstate',back);
    return ()=>{window.removeEventListener('mobbi:web-navigate',internal);window.removeEventListener('popstate',back);};
  },[]);

  // Links antigos continuam válidos, mas o endereço visível passa a ser o canônico.
  useEffect(() => {
    if(webPath===FINANCEIRO_RECEBIMENTOS_LEGADO && window.location.pathname===webPath)
      irParaWeb(FINANCEIRO_CONTAS_RECEBER+window.location.search+window.location.hash,true);
  },[webPath]);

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
    const stop = observeAuthSession(user => {
      const current = ++revision;
      limparCacheWeb();
      setActiveUser(user);setProfileLabel(user?.displayName || '');
      if (ativandoPrimeiroAcesso.current) { setCheckingSession(false); return; }
      setWebAccess(null);setWebPlan(null);setAccessDenied(false);
      setCheckingSession(Boolean(user));
      if (!user) { setCheckingSession(false); return; }
      void (async () => {
        try {
          const vinculo = await consultarVinculoWeb(user.uid,user.email || '');
          if (!live || current !== revision) return;
          if (vinculo) {
            const plano = await consultarPlanoDoEstabelecimento(vinculo.estabelecimentoId);
            if (!live || current !== revision) return;
            if (!plano) throw new Error('O plano do estabelecimento ainda não está configurado.');
            setWebPlan(plano);setWebAccess(vinculo);
            if (!user.displayName?.trim() && vinculo.nome?.trim()) setProfileLabel(vinculo.nome.trim());
            return;
          }
          // Ter conta no Auth nunca concede acesso sem vínculo autorizado pelo Firestore.
          if (live && current === revision) {setAccessDenied(true);setScreen('signed');}
        } catch {
          if (live && current === revision) {setAccessDenied(true);setScreen('signed');setError('Não foi possível validar sua autorização de acesso. Verifique a conexão e tente novamente.');}
        } finally {if (live && current === revision) setCheckingSession(false);}
      })();
    });
    return () => {live=false;++revision;stop();};
  }, []);

  // Sem polling: um listener pontual no próprio vínculo remove a interface
  // quando o Core desativa o acesso. As Rules também protegem toda nova consulta.
  useEffect(() => {
    if (!activeUser || !webAccess) return;
    const referencia=doc(getWebFirestore(),'acessosWeb',activeUser.uid);
    const bloquear=()=>{limparCacheWeb();setWebAccess(null);setWebPlan(null);setAccessDenied(true);setScreen('signed');};
    return onSnapshot(referencia,{includeMetadataChanges:true},snapshot=>{
      if (!snapshot.exists() || snapshot.data().ativo!==true
          || snapshot.data().email!==activeUser.email?.trim().toLowerCase()
          || snapshot.data().uid!==activeUser.uid || snapshot.data().estabelecimentoId!==webAccess.estabelecimentoId
          || snapshot.data().papel!==webAccess.papel || (snapshot.data().gestaoWeb===true)!==(webAccess.gestaoWeb===true)) { bloquear(); return; }
      if(webAccess.papel==='responsavel'){
        definirCacheWeb(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites?null:{uid:activeUser.uid,tenant:webAccess.estabelecimentoId,papel:webAccess.papel,autorizacao:JSON.stringify([webAccess.email,webPlan,webAccess.gestaoWeb===true])});
      }
      // Core pode completar o nome de um responsável já ativado, sem novo login.
      const nome=typeof snapshot.data().nome==='string' ? snapshot.data().nome.trim() : '';
      if(nome) setWebAccess(atual=>atual && atual.nome!==nome ? {...atual,nome} : atual);
    },()=>bloquear());
  },[activeUser,webAccess?.uid,webAccess?.estabelecimentoId,webAccess?.papel,webAccess?.gestaoWeb,webPlan]);

  // Projeção mínima já autorizada pelas Rules para o responsável. Uma assinatura
  // por sessão financeira, sem polling; a mudança de modo invalida o cache.
  useEffect(()=>{
    if(!activeUser||webAccess?.papel!=='responsavel'||(!contasPagarLocal(webAccess.estabelecimentoId)&&!cadastrosAtivos(webAccess.estabelecimentoId)&&!contingenciaIntegradaHabilitada(webAccess.estabelecimentoId)))return;
    const stop=onSnapshot(doc(getWebFirestore(),'infraestruturaWeb','pedidosContingencia'),{includeMetadataChanges:true},snap=>{
      if(snap.metadata.hasPendingWrites)return;
      const d=snap.data(),confirmado=!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites&&d&&typeof d.ativa==='boolean'&&Number.isSafeInteger(d.versao)?{ativa:d.ativa,versao:d.versao}:null;
      definirModoCacheWeb(confirmado,activeUser.uid,webAccess.estabelecimentoId);
      if(confirmado?.ativa&&deliveryAtivo(webAccess.estabelecimentoId)&&deliveryContingenciaAtiva(webAccess.estabelecimentoId)){
        // Reutiliza a assinatura autenticada existente; a consulta de Delivery retenta se falhar.
        try{void deliveryContingenciaSDK(webAccess.estabelecimentoId,activeUser.uid).migrarCorridasCanonicas(confirmado).catch(()=>undefined);}catch{/* sessão encerrada */}
      }
    },()=>definirModoCacheWeb(null));
    return()=>{stop();definirModoCacheWeb(null);};
  },[activeUser?.uid,webAccess?.estabelecimentoId,webAccess?.papel]);

  // Herança inicial: Auth guarda o nome para os próximos logins.
  // Se o próprio usuário já personalizou o perfil, esse nome tem prioridade.
  // Apenas uma escrita quando o nome é recebido; nunca há polling.
  useEffect(() => {
    if (!activeUser || !webAccess?.nome?.trim() || activeUser.displayName?.trim()) return;
    const nome=webAccess.nome.trim();
    setProfileLabel(nome);
    void saveDisplayName(nome).catch(()=>undefined);
  },[activeUser?.uid,webAccess?.nome]);

  function navigate(next: Screen) {
    setScreen(next);
    setPrimeiroAcessoEtapa('email');
    setEmailValidado('');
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
      // Desbloqueia o canal de áudio durante o gesto de login.
      try { await obterAlarmeNovoPedido().desbloquear(); } catch {}
      // Login Firebase ≠ autorização de estabelecimento. Painel só na etapa Core/tenant.
      // A sessão observada troca login pelo layout vazio de Início.
    }, 'Validando acesso...');
  }

  function handleEmailAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void execute(async () => {
      await requestAccessLink(email);
      setNotice('Se o e-mail estiver cadastrado, você receberá instruções para redefinir sua senha.');
    }, 'Enviando instruções...');
  }

  function handleValidarEmailPrimeiroAcesso(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizado=email.trim().toLowerCase();
    if (!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(normalizado)) {
      setError('Informe um e-mail válido.');return;
    }
    void execute(async()=>{
      const estado=await validarEmailPrimeiroAcesso(normalizado);
      if (estado==='aceito') throw new Error('Este primeiro acesso já foi concluído. Entre com seu e-mail e senha.');
      if (estado!=='pendente') throw new Error('Este e-mail ainda não está autorizado para o primeiro acesso. Consulte o administrador.');
      setEmail(normalizado);
      setEmailValidado(normalizado);
      setPrimeiroAcessoEtapa('senha');
    },'Validando e-mail...');
  }

  function handlePrimeiroAcesso(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizado=email.trim().toLowerCase();
    if (primeiroAcessoEtapa!=='senha' || emailValidado!==normalizado) {
      setError('Valide o e-mail antes de criar sua senha.');return;
    }
    if (newPassword.length < 8) {setError('Use pelo menos 8 caracteres para sua senha.');return;}
    if (newPassword !== confirmPassword) {setError('As senhas não coincidem.');return;}
    void execute(async () => {
      ativandoPrimeiroAcesso.current = true;
      try {
        // Não há código, link ou confirmação por e-mail: a autorização é o registro prévio no Core.
        // A criação de credencial Auth não concede acesso operacional por si só.
        const {usuario,novo} = await criarCredencialPrimeiroAcesso(normalizado,newPassword);
        const convite = await consultarConviteDoEmail(usuario.email || '');
        if (!convite) {
          if (novo) await desfazerCredencialSemAutorizacao(usuario);
          throw new Error('Este e-mail não possui primeiro acesso autorizado. Consulte o administrador.');
        }
        await concluirVinculoWeb(usuario.uid,usuario.email || '');
        const vinculo = await consultarVinculoWeb(usuario.uid,usuario.email || '');
        if (!vinculo) throw new Error('O vínculo não foi confirmado. Tente novamente com o mesmo e-mail e senha.');
        const plano = await consultarPlanoDoEstabelecimento(vinculo.estabelecimentoId);
        if (!plano) throw new Error('O plano do estabelecimento não foi confirmado. Entre novamente.');
        setActiveUser(usuario);
        setWebPlan(plano);setWebAccess(vinculo);setAccessDenied(false);
        if (!usuario.displayName?.trim() && vinculo.nome?.trim()) setProfileLabel(vinculo.nome.trim());
        setNewPassword('');setConfirmPassword('');
        window.history.replaceState({},'', '/');
        setNotice('Primeiro acesso concluído. Bem-vindo à Mobbi!');
      } catch (err) {
        // Mantém a tela de Primeiro acesso utilizável caso uma gravação falhe.
        await signOutNow().catch(()=>undefined);
        throw err;
      } finally { ativandoPrimeiroAcesso.current = false; }
    }, 'Ativando seu acesso...');
  }

  function handleNewPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword.length < 8) { setError('Use pelo menos 8 caracteres para sua senha.'); return; }
    if (newPassword !== confirmPassword) { setError('As senhas informadas não coincidem.'); return; }
    if (!passwordCode || !linkVerified) {
      setError('Para redefinir a senha, abra um link válido de recuperação recebido por e-mail.');
      return;
    }
    void execute(async () => {
      await setPasswordFromLink(passwordCode, newPassword);
      window.history.replaceState({}, '', window.location.pathname);
      navigate('login');
      setNotice('Senha redefinida. Agora você pode entrar.');
    }, 'Criando sua senha...');
  }

  async function previewLoader() {
    setHelpOpen(false);
    await withMobbiLoading(() => new Promise<void>(resolve => window.setTimeout(resolve, 1250)), 'Carregando Mobbi...');
  }

  const intro = {
    login: ['Bem-vindo à Mobbi', 'Entre com os dados de acesso do seu restaurante.'],
    recover: ['Recuperar senha', 'Enviaremos as instruções ao seu e-mail cadastrado.'],
    first: ['Primeiro acesso', primeiroAcessoEtapa==='email' ? 'Informe seu e-mail cadastrado para continuar.' : 'E-mail autorizado. Agora escolha sua senha.'],
    password: ['Redefinir senha', 'Escolha uma nova senha para sua conta Mobbi.'],
    signed: ['Acesso não liberado', 'Sua conta não possui acesso ativo a um estabelecimento.'],
  } as const;

  if (checkingSession && !ativandoPrimeiroAcesso.current) {
    return <main className="login-page" aria-busy="true"><span className="login-session-check">Verificando sessão...</span></main>;
  }
  if (activeUser && webAccess && webPlan && webAccess.gestaoWeb===true && webAccess.papel==='colaborador') {
    if(import.meta.env.VITE_MOBBI_USUARIOS_PERMISSOES_ATIVAS==='1')return <ColaboradorShell key={`${activeUser.uid}:${webAccess.estabelecimentoId}`} vinculo={webAccess} path={webPath} displayName={profileLabel} email={activeUser.email||''} accountPlan={webPlan} onSignOut={async()=>{limparCacheWeb();await signOutNow();}} onSaveProfile={async name=>{try{setProfileLabel(await saveDisplayName(name));}catch(err){throw new Error(readableAuthError(err));}}} onChangePassword={async(current,next)=>{try{await changeCurrentPassword(current,next);}catch(err){throw new Error(readableAuthError(err));}}}/>;
    return <main className="login-page"><section className="login-card"><h1>Acesso cadastrado</h1><p>Seu primeiro acesso foi concluído. As permissões operacionais ainda estão em preparação.</p><Button onClick={()=>void signOutNow()}>Sair</Button></section></main>;
  }
  if (activeUser && webAccess && webPlan) {
    const rotaUsuarios=webPath===USUARIOS_HOME;
    const rotaConfig=resolverRotaConfiguracoes(webPath),configVisivel=webAccess.papel==='responsavel'&&configuracoesAtivas(webAccess.estabelecimentoId),menuConfig=menuConfiguracoes(rotaConfig,configVisivel);
    const rotaDelivery=resolverRotaDelivery(webPath);
    const deliveryVisivel=webAccess.papel==='responsavel'&&(deliveryAtivo(webAccess.estabelecimentoId)||deliveryPreviaLocal());
    const menuDeliveryAtual=menuDelivery(rotaDelivery,deliveryVisivel);
    const rotaFinanceiro=resolverRotaFinanceiroWeb(webPath);
    const menuFinanceiroAtual=menuFinanceiro(rotaFinanceiro,{visaoGeral:visaoGeralLocal(webAccess.estabelecimentoId,webAccess.papel==='responsavel'),consultar:financeiroVisivel(webAccess.estabelecimentoId)||cadastrosAtivos(webAccess.estabelecimentoId)||contasPagarLocal(webAccess.estabelecimentoId),recebimentos:financeiroVisivel(webAccess.estabelecimentoId),compras:webAccess.papel==='responsavel'&&contasPagarLocal(webAccess.estabelecimentoId),cadastros:webAccess.papel==='responsavel'&&(financeiroPreviaLocal()||cadastrosAtivos(webAccess.estabelecimentoId)),movimentacoes:webAccess.papel==='responsavel'&&financeiroPreviaLocal(),conciliacao:webAccess.papel==='responsavel'&&(conciliacaoAtiva(webAccess.estabelecimentoId)||financeiroPreviaLocal()&&import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID!=='gestao-mobbi-v2'),responsavel:webAccess.papel==='responsavel'});
    const rotaNotificacoes=webPath===NOTIFICACOES_HOME;
    const rotaPedidos=resolverRotaPedidosWeb(webPath);
    const rota=resolverRotaWeb(webPath);
    const areaCardapio=!rotaPedidos && (rota.tipo==='itens'||rota.tipo==='novo'||rota.tipo==='editar'||rota.tipo==='detalhe'||rota.tipo==='categorias');
    const conteudo=rotaNotificacoes?null:rotaConfig?<DadosLojaPage key={activeUser.uid+webAccess.estabelecimentoId} tenant={webAccess.estabelecimentoId} uid={activeUser.uid} permitido={configVisivel}/>:rotaDelivery?<DeliveryPage key={`${activeUser.uid}:${webAccess.estabelecimentoId}`} rota={rotaDelivery} tenant={webAccess.estabelecimentoId} responsavel={deliveryVisivel} ator={{uid:activeUser.uid,nome:webAccess.nome||profileLabel||'Responsável',papel:webAccess.papel}}/>:rotaFinanceiro?<FinanceiroPage rota={rotaFinanceiro} key={`${activeUser.uid}:${webAccess.estabelecimentoId}`} tenant={webAccess.estabelecimentoId} uid={activeUser.uid} podeReceber podeEstornar responsavel={webAccess.papel==='responsavel'}/>:rotaUsuarios?<UsuariosPage key={`${activeUser.uid}:${webAccess.estabelecimentoId}`} papel={webAccess.papel} estabelecimentoId={webAccess.estabelecimentoId} nomeEstabelecimento={webAccess.nomeEstabelecimento} uid={activeUser.uid} nome={webAccess.nome||profileLabel} email={activeUser.email||''}/>:rotaPedidos?<PedidosPage aba={rotaPedidos} estabelecimentoId={webAccess.estabelecimentoId} papel={webAccess.papel} usuarioId={activeUser.uid} nomeEstabelecimento={webAccess.nomeEstabelecimento}/>:rota.tipo==='itens'?<ListaCardapio estabelecimentoId={webAccess.estabelecimentoId} podeExcluir={webAccess.papel==='responsavel'}/>
      :rota.tipo==='categorias'?<CategoriasCardapio estabelecimentoId={webAccess.estabelecimentoId} podeExcluir={webAccess.papel==='responsavel'}/>
      :rota.tipo==='detalhe'?(rota.id?<CardapioItemDetalhe key={`detalhe:${rota.id}`} estabelecimentoId={webAccess.estabelecimentoId} itemId={rota.id} podeExcluir={webAccess.papel==='responsavel'}/>:<CardapioNaoEncontrado/>)
      :rota.tipo==='novo'?<FormularioItemCardapio key={`novo:${window.location.search}`} estabelecimentoId={webAccess.estabelecimentoId} uid={activeUser.uid}/>
      :rota.tipo==='editar'?<FormularioItemCardapio key={`editar:${rota.id}`} estabelecimentoId={webAccess.estabelecimentoId} uid={activeUser.uid} itemId={rota.id}/>
      :rota.tipo==='nao-encontrada'?<CardapioNaoEncontrado/>:<CaixaInicio papel={webAccess.papel}/>;
    return <ComandaProvider key={`${activeUser.uid}:${webAccess.estabelecimentoId}`} uid={activeUser.uid} estabelecimentoId={webAccess.estabelecimentoId}>
      <CaixaRealProvider tenant={webAccess.estabelecimentoId} uid={activeUser.uid} papel={webAccess.papel} nome={profileLabel} area={rotaPedidos?'pedidos':(areaCardapio||rotaUsuarios||rotaNotificacoes||rotaFinanceiro||rotaDelivery||rotaConfig)?'outra':'inicio'}>
      <FilaResponsavel vinculo={webAccess} plano={webPlan}>
      <AlarmeNovoPedidoGlobal estabelecimentoId={webAccess.estabelecimentoId} usuarioId={activeUser.uid} aceite={webAccess.papel==='responsavel'} />
      <CaixaPreviewProvider papel={webAccess.papel}>
      <ComandaHomeShell
      environment="web"
      navigation={[{label:'Início',href:CARDAPIO_INICIO,icon:'home'},{label:'Gestão de pedidos',href:PEDIDOS_HOME,icon:'notebook-pen'},{label:'Cardápio',href:CARDAPIO_HOME,icon:'store'},...((financeiroVisivel(webAccess.estabelecimentoId)||cadastrosAtivos(webAccess.estabelecimentoId)||contasPagarLocal(webAccess.estabelecimentoId))?[{label:'Financeiro',href:FINANCEIRO_HOME,icon:'circle-dollar-sign' as const,opensContext:true}]:[]),...(deliveryVisivel?[{label:'Delivery',href:DELIVERY_HOME,icon:'bike' as const,opensContext:true}]:[]),...(configVisivel?[{label:'Configurações',href:CONFIGURACOES_HOME,icon:'settings' as const,opensContext:true}]:[]),...(podeGerenciarUsuarios(webAccess.papel)?[{label:'Usuários',href:USUARIOS_HOME,icon:'users' as const}]:[])]}
      navigationContext={menuConfig??menuDeliveryAtual??menuFinanceiroAtual}
      activeHref={rotaNotificacoes?NOTIFICACOES_HOME:rotaUsuarios?USUARIOS_HOME:rotaConfig&&configVisivel?CONFIGURACOES_HOME:rotaPedidos?PEDIDOS_HOME:rotaFinanceiro?FINANCEIRO_HOME:rotaDelivery&&deliveryVisivel?DELIVERY_HOME:areaCardapio?CARDAPIO_HOME:CARDAPIO_INICIO}
      onNavigate={irParaWeb}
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
      onSignOut={async()=>{limparCacheWeb();await signOutNow();}}
      accountPlan={webPlan}
      showGallery={import.meta.env.DEV && new URLSearchParams(window.location.search).get('ui') === 'gallery'}
    >{conteudo}</ComandaHomeShell>
      </CaixaPreviewProvider>
      </FilaResponsavel>
      </CaixaRealProvider>
    </ComandaProvider>;
  }

  return <main className="login-page">
    <button className="help-trigger" type="button" onClick={() => setHelpOpen(v => !v)} aria-expanded={helpOpen} aria-controls="help-panel">
      <Symbol name="help" size={17}/> Ajuda
    </button>
    {helpOpen && <section className="help-popover" id="help-panel" role="region" aria-label="Ajuda de acesso">
      <div className="help-popover__head"><strong>Precisa de ajuda?</strong><IconButton label="Fechar ajuda" onClick={() => setHelpOpen(false)}><Symbol name="close" size={17}/></IconButton></div>
      <p>Seu e-mail precisa estar autorizado. Depois, escolha sua senha em <b>Primeiro acesso</b>.</p>
      <p>Se já tem acesso, mas esqueceu sua senha, escolha <b>Esqueci minha senha</b>.</p>
      {import.meta.env.DEV && <button type="button" className="help-popover__preview" onClick={() => void previewLoader()}>Pré-visualizar loading original</button>}
    </section>}

    <section className="login-card" aria-labelledby="login-title">
      <header className="login-brand">
        <img className="login-brand__logo" src="/brand/mobbi-logo.svg" alt="Mobbi" width="155" height="68" />
        <span className="login-brand__descriptor">GESTÃO E CARDÁPIOS WEB</span>
      </header>
      <div className="login-heading">
        {screen !== 'login' && screen !== 'signed' && <button type="button" className="login-back" onClick={() => navigate('login')} aria-label="Voltar para entrar"><Symbol name="arrow-left" size={20}/> Voltar</button>}
        <h1 id="login-title">{intro[screen][0]}</h1>
        <p>{intro[screen][1]}</p>
      </div>

      {screen === 'login' && !activeUser && <form className="login-form" onSubmit={handleLogin}>
        <TextField id="login-email" label="E-mail" type="email" autoComplete="username" inputMode="email" placeholder="seuemail@exemplo.com" required value={email} onChange={e => setEmail(e.target.value)}/>
        <div className="password-group">
          <TextField id="login-password" label="Senha" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Sua senha de acesso" required value={password} onChange={e => setPassword(e.target.value)} trailing={<IconButton label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowPassword(v => !v)}><Symbol name={showPassword ? 'eye' : 'eye-off'}/></IconButton>}/>
          <button className="login-inline-link" type="button" onClick={() => navigate('recover')}>Esqueci minha senha</button>
        </div>
        <Button full type="submit" loading={busy} loadingLabel="Entrando...">Entrar</Button>
      </form>}

      {screen === 'recover' && <form className="login-form" onSubmit={handleEmailAction}>
        <TextField id="recovery-email" label="E-mail" type="email" autoComplete="email" inputMode="email" placeholder="seuemail@exemplo.com" required value={email} onChange={e => setEmail(e.target.value)}/>
        <div className="login-explainer"><Symbol name="mail" size={19}/><span>Por segurança, não informamos se um e-mail está ou não cadastrado.</span></div>
        <Button full type="submit" loading={busy} loadingLabel="Enviando...">Enviar instruções</Button>
      </form>}

      {screen === 'first' && !activeUser && primeiroAcessoEtapa==='email' && <form className="login-form" onSubmit={handleValidarEmailPrimeiroAcesso}>
        <TextField id="first-email" label="E-mail cadastrado" type="email" autoComplete="email" inputMode="email" maxLength={160} placeholder="seuemail@exemplo.com" required value={email} onChange={e=>setEmail(e.target.value)}/>
        <Button full type="submit" loading={busy} loadingLabel="Validando...">Continuar</Button>
      </form>}

      {screen === 'first' && !activeUser && primeiroAcessoEtapa==='senha' && <form className="login-form" onSubmit={handlePrimeiroAcesso}>
        <div className="login-validated-email">
          <span className="login-validated-email__address"><Symbol name="check" size={16}/><span>{emailValidado}</span></span>
          <button type="button" onClick={()=>{setPrimeiroAcessoEtapa('email');setEmailValidado('');setNewPassword('');setConfirmPassword('');setError('');}} disabled={busy}>Alterar e-mail</button>
        </div>
        <TextField id="first-password" label="Escolha sua senha" type={showPassword?'text':'password'} autoComplete="new-password" minLength={8} required value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder="Mínimo de 8 caracteres" trailing={<IconButton label={showPassword?'Ocultar senha':'Mostrar senha'} onClick={()=>setShowPassword(v=>!v)}><Symbol name={showPassword?'eye':'eye-off'}/></IconButton>}/>
        <TextField id="first-confirm" label="Confirme sua senha" type={showPassword?'text':'password'} autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder="Repita sua senha"/>
        <Button full type="submit" loading={busy} loadingLabel="Ativando...">Concluir primeiro acesso</Button>
      </form>}

      {screen === 'password' && <form className="login-form" onSubmit={handleNewPassword}>
        {email && <div className="login-email-reference"><Symbol name="mail" size={15}/>{email}</div>}
        <TextField id="new-password" label="Nova senha" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Mínimo de 8 caracteres" required minLength={8} value={newPassword} onChange={e => setNewPassword(e.target.value)} trailing={<IconButton label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowPassword(v => !v)}><Symbol name={showPassword ? 'eye' : 'eye-off'}/></IconButton>}/>
        <TextField id="confirm-password" label="Confirmar senha" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Repita a nova senha" required value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}/>
        <Button full type="submit" loading={busy} loadingLabel="Salvando...">Redefinir senha</Button>
        {!passwordCode && <p className="login-helper">Abra o link de recuperação enviado ao seu e-mail para continuar.</p>}
      </form>}

      {activeUser && accessDenied && <div className="signed-content">
        <div className="signed-icon"><Symbol name="shield" size={22}/></div>
        <p>Não há um vínculo ativo para este e-mail. Solicite a liberação ao administrador da Mobbi.</p>
        <Button variant="secondary" full type="button" onClick={() => void execute(async () => {await signOutNow();navigate('login');},'Encerrando sessão...')}>Sair</Button>
      </div>}

      

      {screen === 'login' && !activeUser && <div className="first-access-action">
        <div className="first-access-action__separator" aria-hidden="true"><span/> <small>OU</small> <span/></div>
        <div className="first-access-action__title">Sua primeira vez por aqui?</div>
        <Button variant="secondary" full type="button" onClick={() => navigate('first')}>Primeiro acesso</Button>
      </div>}
      <footer className="login-footer">
        <span>Mobbi · Acesso reservado</span>
        {!firebaseConfigured && <span className="login-footer__preview">Prévia visual</span>}
      </footer>
    </section>
  </main>;
}


