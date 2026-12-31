import {useNotificacoesFinanceiras} from './NotificacoesFinanceiras';
import type {AvisoFinanceiro} from './avisosFinanceiros.model.mjs';
import type {AvisoAgrupado} from './agrupadoFinanceiro.model.mjs';
import {DISPAROS_FINANCEIROS} from './catalogo.model.mjs';
import {FINANCEIRO_CONTAS_RECEBER,FINANCEIRO_CONTAS_PAGAR,FINANCEIRO_CONCILIACAO} from '../financeiro/financeiro.routes.mjs';
import {financeiroAtivo} from '../financeiro/recebimentos.service';
import {createContext,useContext,useLayoutEffect,useRef,useState,type ReactNode,type ComponentProps} from 'react';
import {Button,HomeShell} from '@mobbi/ui';
import {AudioPedidosProvider,useAudioPedidos} from '../pedidos/AlertasPedidos';
import {PEDIDOS_ABAS} from '../pedidos/pedidos.routes.mjs';
import {DISPAROS,DISPAROS_DELIVERY,SECOES_NOTIFICACOES,type Destinatarios,type SecaoNotificacao} from './catalogo.model.mjs';
import {observarAvisosDelivery,observarEventosDelivery,lerAvisoDelivery,lerTodosDelivery,estadoAvisosDelivery,definirCienciaDelivery,registrarPersistenciaCienciaDelivery,definirAutorizacaoDelivery,definirPreferenciasDelivery,type AvisoDelivery} from '../delivery/deliveryAvisos.service';
import {DELIVERY_CORRIDAS} from '../delivery/delivery.model.mjs';
import {criarDetectorPedidos,atualizarAvisos,type AvisoPedido,type EventoPedido} from './eventosPedidos.model.mjs';
import type {AssinarContadores} from '../pedidos/contadoresCompartilhados.model.mjs';
import type {RepositorioFilas} from '../pedidos/repositorioFilas.model.mjs';
import {LIMITE_SININHO,paginarAvisos,formatarDataAviso,avisosDaSecao} from './apresentacao.model.mjs';
import {observarHistorico,marcarLeituras,observarAvisosPedidos} from './persistencia.service';
import {observarCiencia,marcarCiencia} from './ciencia.service';
import {aplicarCiencia,visivelAposCiencia,type CienciasNotificacoes} from './ciencia.model.mjs';
import {preferenciasNotificacoesAtivas,observarPreferenciasNotificacoes} from './preferenciasNotificacoes.service';
import {preferenciasEfetivas,avisosDaParticao,type PreferenciasNotificacoes} from './preferenciasNotificacoes.model.mjs';
import {criarEventosCiclo} from './avisosCiclo.model.mjs';
import {aplicarLeituras,criarDetectorPersistido} from './persistencia.model.mjs';
import {fonteDoAviso} from './centralFontes.model.mjs';
import {combinarEstadoCentral} from './centralEstado.model.mjs';
import {IconeNotificacao} from './visualNotificacoes';
import './notificacoes.css';
type AvisoCentral=AvisoPedido|AvisoFinanceiro|AvisoDelivery|AvisoAgrupado;
type Estado={avisos:AvisoCentral[];pronto:boolean;novos:number|null;evento:EventoPedido|null;eventos?:EventoPedido[];erro?:string};
const vazio=():Estado=>({avisos:[],pronto:false,novos:null,evento:null});
type FonteEstado={estado?:string;pronto:boolean;erro:string};
type Central={financeiroDisponivel?:boolean;exibirValores:boolean;fontes?:{pedidos:FonteEstado;financeiro:FonteEstado;delivery:FonteEstado};estado:Estado;ler:(id:string)=>void;lerTodos:()=>void};
const Context=createContext<Central|null>(null);
function NotificacoesPedidosSessao({repositorio,usuarioId,estabelecimentoId,destinos,ativo,children}:{repositorio:RepositorioFilas;usuarioId:string;estabelecimentoId:string;destinos:Destinatarios;ativo:boolean;children:ReactNode}){
 const [estado,setEstado]=useState<Estado>(vazio);
 const atual=useRef<Estado>(vazio());
 const {aceite,atendimento}=destinos;
 useLayoutEffect(()=>{
  let vigente=true;const detector=criarDetectorPedidos({exibirValores:atendimento});
  function publicar(n:Estado){if(vigente){atual.current=n;setEstado(n);}}
  publicar(vazio());
  if(!ativo||(!aceite&&!atendimento))return;
  function receber(){
   if(!vigente)return;
   const r=detector.atualizar(repositorio.obter());
   if(!r.pronto){publicar(vazio());return;}
   const avisos=atualizarAvisos(atual.current.avisos.filter((a):a is AvisoPedido=>!a.id.startsWith('fin-')),r,{aceite,atendimento});
   const novos=r.eventos.filter(e=>({aceite,atendimento})[DISPAROS[e.tipo].destino]&&DISPAROS[e.tipo].som);
   // Um único ciclo por snapshot; chegada tem precedência sobre finalização.
   const evento=novos.filter(e=>e.tipo==='novo').at(-1)??novos.at(-1)??atual.current.evento;
   publicar({avisos,pronto:true,novos:r.novos,evento});
  }
  const stop=repositorio.assinar(receber);receber();
  return()=>{vigente=false;detector.limpar();stop();};
 },[repositorio,ativo,aceite,atendimento]);
 function ler(id:string){const n={...atual.current,avisos:atual.current.avisos.map(a=>a.id===id?{...a,lida:true}:a)};atual.current=n;setEstado(n);}
 function lerTodos(){const n={...atual.current,avisos:atual.current.avisos.map(a=>({...a,lida:true}))};atual.current=n;setEstado(n);}
 const central=ativo&&(aceite||atendimento)?{exibirValores:atendimento,estado,ler,lerTodos}:null;
 const e=estado.evento;
 return <Context.Provider value={central}><AudioPedidosProvider usuarioId={usuarioId} estabelecimentoId={estabelecimentoId} permitidos={ativo?[...(aceite?['novo' as const]:[]),...(atendimento?['finalizado' as const]:[])]:[]} ativo={!!central&&estado.pronto} pendentesNovos={estado.novos} evento={e&&(e.tipo==='novo'||e.tipo==='finalizado')?{id:e.id,tipo:e.tipo}:null}>{children}</AudioPedidosProvider></Context.Provider>;
}
type PropsPersistencia=ComponentProps<typeof NotificacoesPedidosSessao>&{assinarContadores?:AssinarContadores;sessaoId?:string};
// Flag separada: não consulta coleção nova antes da homologação/publicação.
export function NotificacoesPedidosProvider(props:PropsPersistencia){
 if(props.ativo&&(props.destinos.aceite||props.destinos.atendimento||preferenciasNotificacoesAtivas(props.estabelecimentoId))&&import.meta.env.VITE_MOBBI_NOTIFICACOES_DURAVEIS_ATIVAS==='1'&&import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO==='1')return <NotificacoesPedidosCiclo {...props} key={`${props.estabelecimentoId}:${props.usuarioId}:${props.destinos.aceite}:${props.destinos.atendimento}`}/>;
 return props.ativo&&(props.destinos.aceite||props.destinos.atendimento)&&import.meta.env.VITE_MOBBI_NOTIFICACOES_DURAVEIS_ATIVAS==='1'
 ? <NotificacoesPedidosDuraveis {...props} key={`${props.estabelecimentoId}:${props.usuarioId}:${props.destinos.aceite}:${props.destinos.atendimento}`}/>
 : <NotificacoesPedidosSessao {...props}/>;
}
function NotificacoesPedidosDuraveis({usuarioId,estabelecimentoId,destinos,children}:PropsPersistencia){
 const [estado,setEstado]=useState<Estado>(vazio);
 const acoes=useRef<{ler:(id:string)=>void;lerTodos:()=>void}>({ler:()=>{},lerTodos:()=>{}});
 useLayoutEffect(()=>{
  let vigente=true,avisos:EventoPedido[]|null=null,lidos:string[]|null=null,novos=0,evento:EventoPedido|null=null,erro='';
  const detector=criarDetectorPersistido();
  const publicar=()=>{if(vigente)setEstado({avisos:avisos&&lidos?aplicarLeituras(avisos,lidos):[],pronto:avisos!==null&&lidos!==null,novos,evento,erro});};
  const falha=()=>{if(!vigente)return;avisos=null;lidos=null;evento=null;detector.limpar();erro='Não foi possível confirmar as notificações. Confira a conexão e o acesso.';publicar();};
  setEstado(vazio());
  // Criação permanece OFF. Não manter fila operacional global apenas por alertas
  // terminais: a página continua consumindo seu repositório compartilhado.
  // A cozinha não recebe nem assina o diário financeiro; criação durável é 3H.
  if(!destinos.atendimento){setEstado({avisos:[],pronto:true,novos:0,evento:null});return;}
  const stop=observarHistorico(estabelecimentoId,usuarioId,lista=>{
   if(!vigente)return;
   avisos=lista;
   if(!lista){detector.limpar();evento=null;}
   else{const novo=detector.receber(lista);if(novo&&lidos!==null)evento=novo;erro='';}
   publicar();
  },ids=>{if(!vigente)return;lidos=ids;if(ids===null){detector.limpar();evento=null;}publicar();},falha);
  function marcar(ids:string[]){
   if(!vigente||!avisos||!lidos)return;
   const visiveis=avisos.map(a=>a.id),pendentes=ids.filter(id=>visiveis.includes(id)&&!lidos!.includes(id));
   if(!pendentes.length)return;
   void marcarLeituras(estabelecimentoId,usuarioId,pendentes,visiveis).then(()=>{if(vigente){erro='';publicar();}}).catch(()=>{if(vigente){erro='Não foi possível marcar como lida. Tente novamente.';publicar();}});
  }
  acoes.current={ler:id=>marcar([id]),lerTodos:()=>marcar(avisos?.map(a=>a.id)??[])};
  return()=>{vigente=false;acoes.current={ler:()=>{},lerTodos:()=>{}};stop();detector.limpar();};
 },[usuarioId,estabelecimentoId,destinos.atendimento]);
 const central:Central={exibirValores:destinos.atendimento,estado,ler:id=>acoes.current.ler(id),lerTodos:()=>acoes.current.lerTodos()};
 const e=estado.evento;
 return <Context.Provider value={central}><AudioPedidosProvider usuarioId={usuarioId} estabelecimentoId={estabelecimentoId} permitidos={destinos.atendimento?['finalizado']:[]} ativo={estado.pronto} pendentesNovos={estado.novos} evento={e?.tipo==='finalizado'?{id:e.id,tipo:'finalizado'}:null}>{children}</AudioPedidosProvider></Context.Provider>;
}
export const NOTIFICACOES_HOME='/web/notificacoes.html';
// 3H.2B: partições de acesso independentes; leitura de chegada não revela avisos financeiros.
function NotificacoesPedidosCiclo({usuarioId,estabelecimentoId,destinos,assinarContadores,children,sessaoId}:PropsPersistencia){
 const [estado,setEstado]=useState<Estado>(vazio);
 const acoes=useRef<{ler:(id:string)=>void;lerTodos:()=>void}>({ler:()=>{},lerTodos:()=>{}});
 const {aceite,atendimento}=destinos;
 const individual=preferenciasNotificacoesAtivas(estabelecimentoId);
 const [preferencias,setPreferencias]=useState<PreferenciasNotificacoes|null|undefined>(undefined);
 useLayoutEffect(()=>{if(!individual)return;let vigente=true;const stop=observarPreferenciasNotificacoes(estabelecimentoId,usuarioId,v=>{if(vigente)setPreferencias(v);});return()=>{vigente=false;stop();};},[individual,estabelecimentoId,usuarioId]);
 // Delivery: eventos persistidos (nova corrida/devolvida) em tempo real, somente
 // com autorização efetiva do módulo. Sem Delivery, nenhum listener é aberto.
 const deliveryAutorizado=destinos.delivery===true;
 useLayoutEffect(()=>{definirAutorizacaoDelivery(deliveryAutorizado);if(!deliveryAutorizado)return;const stop=observarEventosDelivery(estabelecimentoId,()=>{});return stop;},[estabelecimentoId,deliveryAutorizado]);
 const configuradas=!individual||preferencias!==undefined;
 const efetivas=preferenciasEfetivas(configuradas,preferencias??null,destinos);
 const chavePreferencias=JSON.stringify(efetivas);
 const deliveryVisuais=efetivas.delivery?.visuais??null;
 useLayoutEffect(()=>{definirPreferenciasDelivery(deliveryVisuais);},[JSON.stringify(deliveryVisuais)]);
 useLayoutEffect(()=>{
  type Parte={novos:boolean;avisos:EventoPedido[]|null;detectores:ReturnType<typeof criarDetectorPersistido>[]};
  setEstado(vazio());
  if(!configuradas)return;
  const {visuais,toques}=efetivas;
  const novosSom=toques.includes('novo');
  const finalSom=toques.includes('finalizado');
  const operacional=individual?(visuais.some(t=>t==='novo'||t==='confirmado'||!atendimento)||novosSom||(!atendimento&&finalSom)):aceite;
  const financeiro=atendimento&&(individual?(visuais.some(t=>t==='finalizado'||t==='cancelado')||finalSom):true);
  const partes:Parte[]=[...(operacional?[{novos:true,avisos:null,detectores:[...(novosSom?[criarDetectorPersistido('novo')]:[]),...(!atendimento&&finalSom?[criarDetectorPersistido('finalizado')]:[])]}]:[]),...(financeiro?[{novos:false,avisos:null,detectores:finalSom?[criarDetectorPersistido('finalizado')]:[]}]:[])];
  let vigente=true,emCurso=false,contagem:number|null=novosSom?null:0,ultimoNumero:number|null=null,erro='';
  let ciencias:CienciasNotificacoes|null=null;
  const eventos=criarEventosCiclo();
  const pronto=()=>ciencias!==null&&partes.every(p=>p.avisos!==null);
  function limparEventos(){emCurso=false;eventos.limpar();for(const p of partes)for(const d of p.detectores)d.limpar();}
  const combinar=()=>partes.flatMap(p=>aplicarCiencia(p.avisos!.filter(a=>visuais.includes(a.tipo)),ciencias).filter(a=>visivelAposCiencia(a,ciencias))).sort((a,b)=>b.data-a.data||a.id.localeCompare(b.id)).slice(0,50);
  function publicar(){
   if(!vigente)return;
   const ok=pronto();
   if(!ok||contagem===null)limparEventos();
   else if(!emCurso){for(const p of partes)for(const d of p.detectores)d.receber(p.avisos!);emCurso=true;}
   const entregas=eventos.publicar(ok,contagem,ultimoNumero);
   const avisos=ok?combinar():[];
   setEstado({avisos,pronto:ok,novos:contagem,evento:null,eventos:entregas,erro});
  }
  setEstado(vazio());
  const stops=partes.map(p=>observarAvisosPedidos(estabelecimentoId,usuarioId,lista=>{
   if(!vigente)return;
   p.avisos=lista?avisosDaParticao(lista,p.novos,atendimento):null;
   if(p.avisos){if(emCurso){for(const d of p.detectores){const novo=d.receber(p.avisos);if(novo)eventos.receber(novo);}}erro='';}
   publicar();
  },()=>{
   if(!vigente)return;p.avisos=null;limparEventos();erro='Não foi possível confirmar as notificações. Confira a conexão e o acesso.';publicar();
  },p.novos,sessaoId));
  stops.push(observarCiencia(estabelecimentoId,usuarioId,c=>{
   if(!vigente)return;ciencias=c;definirCienciaDelivery(c);if(c===null)limparEventos();publicar();
  },()=>{if(!vigente)return;ciencias=null;definirCienciaDelivery(null);limparEventos();erro='Não foi possível confirmar as notificações. Confira a conexão e o acesso.';publicar();}));
  registrarPersistenciaCienciaDelivery(ids=>{void marcarCiencia(estabelecimentoId,usuarioId,ids,ids).catch(()=>{});});
  if(novosSom&&assinarContadores)stops.push(assinarContadores(r=>{
   if(!vigente)return;
   contagem=r?.totais.novo??null;ultimoNumero=r?Object.values(r.totais).reduce((a,n)=>a+n,0):null;
   publicar();
  }));
  function marcar(ids?:string[]){
   if(!vigente||!pronto())return;
   const alvos=ids??combinar().map(a=>a.id);
   const visiveis=partes.flatMap(p=>p.avisos!.filter(a=>visuais.includes(a.tipo)).map(a=>a.id));
   const pendentes=alvos.filter(id=>visiveis.includes(id)&&!ciencias![id]);
   if(!pendentes.length)return;
   void marcarCiencia(estabelecimentoId,usuarioId,pendentes,visiveis).catch(()=>{if(vigente){erro='Não foi possível marcar como lida. Tente novamente.';publicar();}});
  }
  acoes.current={ler:id=>marcar([id]),lerTodos:()=>marcar()};
  publicar();
  return()=>{vigente=false;acoes.current={ler:()=>{},lerTodos:()=>{}};registrarPersistenciaCienciaDelivery(null);stops.forEach(stop=>stop());limparEventos();};
 },[usuarioId,estabelecimentoId,aceite,atendimento,assinarContadores,individual,configuradas,chavePreferencias,sessaoId]);
 const central:Central={exibirValores:atendimento,estado:configuradas?estado:vazio(),ler:id=>acoes.current.ler(id),lerTodos:()=>acoes.current.lerTodos()};
 const entregas=(estado.eventos??[]).flatMap(e=>e.tipo==='novo'||e.tipo==='finalizado'?[{id:e.id,tipo:e.tipo}]:[]);
 return <Context.Provider value={central}><AudioPedidosProvider usuarioId={usuarioId} estabelecimentoId={estabelecimentoId} permitidos={efetivas.toques} ativo={configuradas&&estado.pronto} pendentesNovos={estado.novos} eventos={entregas}>{children}</AudioPedidosProvider></Context.Provider>;
}type Filtro='todas'|'nao-lidas'|'lidas';
function tituloAviso(a:AvisoCentral){const ref=a.referencia.replace(/^Pedido\s*(?:·\s*|nº\s*)?/, '');return `${({...DISPAROS,...DISPAROS_FINANCEIROS,...DISPAROS_DELIVERY} as Record<string,{titulo:string}>)[a.tipo]?.titulo??'Aviso'} · ${ref}`;}
// Ações compactas exclusivas do sininho; sem portal fora do painel ou I/O.
function MenuLeituraSininho({aviso,ler}:{aviso:AvisoCentral;ler:()=>void}){
 const [aberto,setAberto]=useState(false);
 const raiz=useRef<HTMLDivElement>(null);
 const gatilho=useRef<HTMLButtonElement>(null);
 const acao=useRef<HTMLButtonElement>(null);
 const menu=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  if(!aberto)return;
  const base=raiz.current,lista=base?.closest('.web-notificacoes__lista'),painel=menu.current;
  if(!base||!lista||!painel)return;
  // Mantém o menu dentro da área visível da lista, inclusive no último item.
  const b=base.getBoundingClientRect(),l=lista.getBoundingClientRect(),altura=painel.getBoundingClientRect().height;
  const inicio=l.top+lista.clientTop,fim=inicio+lista.clientHeight;
  const preferido=b.bottom+2+altura<=fim?b.bottom+2:b.top-2-altura;
  painel.style.top=`${Math.max(inicio,Math.min(preferido,fim-altura))-b.top}px`;
  acao.current?.focus({preventScroll:true});
  function fora(e:PointerEvent){if(e.target instanceof Node&&!base?.contains(e.target))setAberto(false);}
  function fechar(){setAberto(false);}
  document.addEventListener('pointerdown',fora);
  lista.addEventListener('scroll',fechar,{passive:true});
  window.addEventListener('resize',fechar);
  return()=>{document.removeEventListener('pointerdown',fora);lista.removeEventListener('scroll',fechar);window.removeEventListener('resize',fechar);};
 },[aberto]);
 return <div ref={raiz} className="web-notificacoes__menu" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setAberto(false);}} onKeyDown={e=>{
  if(e.key==='Escape'&&aberto){e.preventDefault();e.stopPropagation();setAberto(false);gatilho.current?.focus({preventScroll:true});}
  if(aberto&&(e.key==='ArrowDown'||e.key==='ArrowUp'||e.key==='Home'||e.key==='End')){e.preventDefault();acao.current?.focus({preventScroll:true});}
 }}>
  <button ref={gatilho} type="button" className="web-notificacoes__mais" aria-label={`Mais ações: ${tituloAviso(aviso)}`} aria-haspopup="menu" aria-expanded={aberto} onClick={()=>setAberto(v=>!v)}><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>
  {aberto&&<div ref={menu} className="web-notificacoes__menu-lista" role="menu" aria-label={`Ações: ${tituloAviso(aviso)}`}><button ref={acao} type="button" role="menuitem" onClick={()=>{setAberto(false);raiz.current?.closest('.web-notificacoes__item')?.querySelector<HTMLButtonElement>('.web-notificacoes__texto')?.focus({preventScroll:true});ler();}}><span aria-hidden="true">✓</span> Marcar como lida</button></div>}
 </div>;
}
function ListaAvisos({avisos,central,abrir,pagina=false}:{avisos:AvisoCentral[];central:Central;abrir:(a:AvisoCentral)=>void;pagina?:boolean}){
 return <div className="web-notificacoes__lista" role="region" aria-label="Lista de notificações" tabIndex={0}>{avisos.map(a=><div key={a.id} className={`web-notificacoes__item${a.lida?' is-lida':''}`}>
   <IconeNotificacao tipo={a.tipo} />
   <button type="button" className="web-notificacoes__texto" onClick={()=>abrir(a)} title={a.id.startsWith('fin-')?'Ver Financeiro':'Ver pedidos'} aria-label={`${tituloAviso(a)}, ${a.lida?'lida':'não lida'}, ${a.id.startsWith('fin-')?'ver Financeiro':'ver pedidos'}`}><strong>{tituloAviso(a)}{!a.lida&&<span className="web-notificacoes__ponto" aria-label="Não lida"/>}</strong><span className="web-notificacoes__descricao">{a.descricao||'Consulte os pedidos para mais detalhes.'}</span>{!pagina&&<small>{formatarDataAviso(a.data)}</small>}</button>
   {pagina&&<time className="web-notificacoes__data" dateTime={new Date(a.data).toISOString()}>{formatarDataAviso(a.data)}</time>}
   <div className="web-notificacoes__acoes">
   {!a.lida?(pagina?<button type="button" className="web-notificacoes__ler" title="Marcar como lida" aria-label={`Marcar como lida: ${tituloAviso(a)}`} onClick={()=>central.ler(a.id)}><span aria-hidden="true">✓</span><span>Marcar como lida</span></button>:<MenuLeituraSininho aviso={a} ler={()=>central.ler(a.id)}/>):pagina?<span className="web-notificacoes__lida">✓ Lida</span>:null}
   {pagina&&<button type="button" className="web-notificacoes__ver" onClick={()=>abrir(a)}>{a.id.startsWith('fin-')?'Ver Financeiro':'Ver pedidos'} <span aria-hidden="true">→</span></button>}
   </div>
 </div>)}</div>;
}
function Painel({central,navegar,verTodas,previa=false,pagina=false}:{central:Central;navegar?:(href:string)=>void;verTodas?:()=>void;previa?:boolean;pagina?:boolean}){
 const audio=useAudioPedidos();const {avisos,pronto}=central.estado;
 const [filtro,setFiltro]=useState<Filtro>('todas');
 const [numeroPagina,setNumeroPagina]=useState(1);
 const [secao,setSecao]=useState<SecaoNotificacao>('todas');
 const selecionadas=pagina?avisosDaSecao(avisos,secao):avisos;
 const naoLidasTotal=avisos.filter(a=>!a.lida).length;
 const naoLidas=selecionadas.filter(a=>!a.lida).length;
 const filtradas=pagina?selecionadas.filter(a=>filtro==='todas'||(filtro==='lidas'?a.lida:!a.lida)):avisos;
 const paginacao=paginarAvisos(filtradas,numeroPagina);
 const visiveis=pagina?paginacao.itens:avisos.slice(0,LIMITE_SININHO);
 const fontes=central.fontes;
 const indisponiveis=!previa&&fontes?[fontes.pedidos?.estado==='indisponivel'?'Gestão de pedidos indisponível no momento.':'',fontes.financeiro?.estado==='indisponivel'?'Financeiro indisponível no momento.':'',fontes.delivery?.estado==='indisponivel'?'Delivery indisponível no momento.':''].filter(Boolean):[];
 function abrir(a:AvisoCentral){central.ler(a.id);if(a.id.startsWith('del-')){navegar?.(DELIVERY_CORRIDAS);return;}if(a.id.startsWith('fin-')){const destino=DISPAROS_FINANCEIROS[a.tipo as keyof typeof DISPAROS_FINANCEIROS]?.destino;const rota=destino?.rota==='contas-a-pagar'?FINANCEIRO_CONTAS_PAGAR:destino?.rota==='conciliacao-financeira'?FINANCEIRO_CONCILIACAO:FINANCEIRO_CONTAS_RECEBER;const filtro=destino?.filtro==='pendentes'||destino?.filtro==='vencido'?'?visao='+destino.filtro:'';navegar?.(rota+filtro);return;}navegar?.(PEDIDOS_ABAS.find(x=>x.situacao===a.tipo)!.href);}
 return <div className={`web-notificacoes${pagina?' web-notificacoes--pagina':''}`}>
  <div className="web-notificacoes__top">{pagina?<div className="web-notificacoes__filtros" aria-label="Filtrar notificações">{(['todas','nao-lidas','lidas'] as const).map(f=><button key={f} type="button" aria-pressed={filtro===f} onClick={()=>{setFiltro(f);setNumeroPagina(1);}}>{f==='todas'?`Todas (${selecionadas.length})`:f==='nao-lidas'?`Não lidas (${naoLidas})`:`Lidas (${selecionadas.length-naoLidas})`}</button>)}</div>:<span className="web-notificacoes__contador">{naoLidas} não lidas</span>}{pagina&&<label className="web-notificacoes__secao"><span>Seção</span><select value={secao} onChange={e=>{setSecao(e.target.value as SecaoNotificacao);setNumeroPagina(1);}}>{SECOES_NOTIFICACOES.filter(s=>s.id!=='financeiro'||central.financeiroDisponivel===true).map(s=><option key={s.id} value={s.id}>{s.rotulo}</option>)}</select></label>}<Button variant="quiet" disabled={!naoLidasTotal} title="Marcar todos os avisos disponíveis, inclusive de outras seções" onClick={central.lerTodos}>Marcar todas como lidas</Button></div>
  {!previa&&central.estado.erro&&<p className="web-notificacoes__status" role="status">{central.estado.erro}</p>}
  {indisponiveis.map(t=><p key={t} className="web-notificacoes__status" role="status">{t}</p>)}
  {!previa&&audio?.erro&&<p className="web-notificacoes__status" role="status">{audio.erro}</p>}
  {!pronto?<p className="web-notificacoes__status">Aguardando confirmação do servidor.</p>:!visiveis.length?<p className="web-notificacoes__status">{avisos.length?'Nenhuma notificação neste filtro.':'Nenhuma notificação disponível.'}</p>:<ListaAvisos avisos={visiveis} central={central} abrir={abrir} pagina={pagina}/>}
  {pagina&&pronto&&paginacao.totalPaginas>1&&<div className="web-notificacoes__paginacao"><span>{paginacao.inicio}–{paginacao.fim} de {filtradas.length}</span><div><Button variant="secondary" disabled={paginacao.pagina===1} onClick={()=>setNumeroPagina(paginacao.pagina-1)}>Anterior</Button><span aria-live="polite">{paginacao.pagina} / {paginacao.totalPaginas}</span><Button variant="secondary" disabled={paginacao.pagina===paginacao.totalPaginas} onClick={()=>setNumeroPagina(paginacao.pagina+1)}>Próxima</Button></div></div>}
  {!pagina&&verTodas&&<div className="web-notificacoes__rodape"><Button variant="quiet" onClick={verTodas}>Ver todas as notificações{avisos.length>LIMITE_SININHO?` (${avisos.length})`:''} <span aria-hidden="true">→</span></Button></div>}
 </div>;
}
function useNotificacoesDelivery(){const [d,setD]=useState<{avisos:AvisoDelivery[];estado:'carregando'|'disponivel'|'indisponivel'|'sem_autorizacao'}>({avisos:[],estado:'sem_autorizacao'});useLayoutEffect(()=>observarAvisosDelivery(a=>setD({avisos:a,estado:estadoAvisosDelivery()})),[]);return d;}
export function useNotificacoesShell():Central|null{const pedidos=useContext(Context),financeiro=useNotificacoesFinanceiras(),delivery=useNotificacoesDelivery();
 const combinado=combinarEstadoCentral({
  pedidos:pedidos?{pronto:pedidos.estado.pronto,erro:pedidos.estado.erro,avisos:pedidos.estado.avisos}:{estado:'sem_autorizacao'},
  financeiro:financeiro?{pronto:financeiro.pronto,erro:financeiro.erro,avisos:financeiro.avisos}:{estado:'sem_autorizacao'},
  delivery:{estado:delivery.estado,avisos:delivery.avisos}
 });
 if(!financeiro&&!delivery.avisos.length)return pedidos?{...pedidos,fontes:combinado.fontes}:pedidos;
 return {financeiroDisponivel:financeiro!==null,exibirValores:pedidos?.exibirValores===true,fontes:combinado.fontes,estado:{...(pedidos?.estado??vazio()),avisos:combinado.avisos,pronto:combinado.pronto,erro:combinado.erro},ler:id=>{const fonte=fonteDoAviso(id);return fonte==='delivery'?lerAvisoDelivery(id):fonte==='financeiro'?financeiro?.ler(id):pedidos?.ler(id);},lerTodos:()=>{financeiro?.lerTodos();pedidos?.lerTodos();lerTodosDelivery();}};}// A prévia vive somente no shell: nunca entra no detector, repositório ou áudio.
const EVENTO_PREVIA='mobbi:notificacoes-preview-3e';
export function NotificacoesHomeShell(props:ComponentProps<typeof HomeShell>){
 const real=useNotificacoesShell();
 const ativa=real!==null;
 const realAtendimento=real?.exibirValores===true;
 const rotaAnterior=useRef<string|null>(null);
 const [previa,setPrevia]=useState<AvisoPedido[]|null>(null);
 useLayoutEffect(()=>{
  setPrevia(null);
  if(!import.meta.env.DEV)return;
  function receber(ev:Event){
   const acao=(ev as CustomEvent).detail;
   if(acao==='encerrar'){setPrevia(null);console.info('Mobbi 3E: prévia encerrada.');return;}
   if(acao!=='iniciar'&&acao!=='status')return;
   if(!ativa){console.warn('Mobbi 3E: central inativa nesta sessão. Confira a flag, o tenant piloto e as permissões.');return;}
   if(acao==='status'){console.info('Mobbi 3E: central ativa nesta sessão.');return;}
   const agora=Date.now();
   const tipos=['novo','finalizado','cancelado'] as const;
   setPrevia(Array.from({length:20},(_,i)=>{
    const tipo=tipos[i%tipos.length];
    const numero=String(i+1).padStart(3,'0');
    return {id:`previa-${numero}`,pedidoId:`previa-${numero}`,tipo,codigo:DISPAROS[tipo].codigo,data:agora-i*60000,referencia:`Pedido · #${numero}`,descricao:`${['Consumo local · 1× Estrogonofe de Carne','Retirada · 2× Estrogonofe de Frango','Delivery · 1× Frango Frito P'][i%3]}${realAtendimento?' · '+['R$ 29,00','R$ 50,00','R$ 69,90'][i%3]:''}`,lida:false};
   }));
   console.info('Mobbi 3E: prévia visual iniciada. Abra o sininho. Nenhum pedido criado.');
  }
  window.addEventListener(EVENTO_PREVIA,receber);
  return()=>window.removeEventListener(EVENTO_PREVIA,receber);
 },[ativa,realAtendimento]);
 const emPrevia=import.meta.env.DEV&&ativa&&previa!==null;
 const central:Central|null=emPrevia?{
  exibirValores:realAtendimento,financeiroDisponivel:real?.financeiroDisponivel,
  estado:{avisos:previa!,pronto:true,novos:null,evento:null},
  ler:id=>setPrevia(v=>v?.map(a=>a.id===id?{...a,lida:true}:a)??null),
  lerTodos:()=>setPrevia(v=>v?.map(a=>({...a,lida:true}))??null)
 }:real;
 const pagina=props.activeHref===NOTIFICACOES_HOME;
 function voltar(){const destino=rotaAnterior.current??props.navigation?.[0]?.href;if(destino&&destino!==NOTIFICACOES_HOME)props.onNavigate?.(destino);}
 return <HomeShell {...props} notificationCount={central?.estado.avisos.filter(a=>!a.lida).length??0} notificationContent={central?(close=><Painel central={central} previa={emPrevia} navegar={href=>{close();if(!emPrevia)props.onNavigate?.(href);}} verTodas={()=>{if(!pagina)rotaAnterior.current=window.location.pathname;close();props.onNavigate?.(NOTIFICACOES_HOME);}}/>):undefined}>
  {pagina?<section className="web-notificacoes-pagina"><header><div><h1>Notificações</h1><p>Acompanhe os avisos recentes do estabelecimento.</p></div><Button variant="quiet" onClick={voltar}>← Voltar</Button></header>{central?<Painel central={central} previa={emPrevia} pagina navegar={href=>{if(!emPrevia)props.onNavigate?.(href);}}/>:<p className="web-notificacoes__status">Notificações indisponíveis nesta sessão.</p>}</section>:props.children}
 </HomeShell>;
}
