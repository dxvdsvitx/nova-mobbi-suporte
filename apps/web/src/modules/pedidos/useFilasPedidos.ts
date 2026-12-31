import {pagamentoDiretoCandidato} from '../financeiro/recebimento-direto.service';
import {razaoOperacionalCandidato,consultarPagamentosOperacionais,EVENTO_DIARIO} from '../financeiro/contingencia-financeira.service';
import {NotificacoesFinanceirasProvider} from '../notificacoes/NotificacoesFinanceiras';
import {lerProjecaoFilaIntegrada} from './contingencia-operacional.model.mjs';
import {createContext,createElement,useCallback,useContext,useLayoutEffect,useEffect,useState,useSyncExternalStore,type ReactNode} from 'react';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {criarRepositorioFilas,type RepositorioFilas} from './repositorioFilas.model.mjs';
import {doc,onSnapshot,type DocumentData,type QueryDocumentSnapshot} from 'firebase/firestore';
import {getWebFirestore} from '../../services/firebase-firestore';
import {validarControleCaixa} from '../caixa/caixa.model.mjs';
import {fechamentoAtivo} from '../caixa/caixa-expediente.service';
import {criarContadoresCompartilhados} from './contadoresCompartilhados.model.mjs';
import {observarFilaPedidos,paginaSeguintePedidos,observarContadores3F} from './pedidosFila.service';
import {normalizarResumoPedido,PEDIDOS_FILA_PAGINA,type ResumoFilaPedido,type SituacaoFilaPedido} from './pedidosFila.model.mjs';
import {criarFilasSincronizadas,estadoFilasNovo} from './filasSincronizadas.model.mjs';
import {NotificacoesPedidosProvider} from '../notificacoes/NotificacoesPedidos';
import type {Destinatarios} from '../notificacoes/catalogo.model.mjs';
import type {OrigemFila} from './pedidosProjecao.model.mjs';
export type {EstadoFila} from './filasSincronizadas.model.mjs';
function lerPagina(docs:QueryDocumentSnapshot<DocumentData>[],tenant:string,situacao:SituacaoFilaPedido,origem:OrigemFila){
  const visiveis=docs.slice(0,PEDIDOS_FILA_PAGINA);
  const pedidos=visiveis.map(d=>{const dados=d.data();return dados.estabelecimentoId===tenant&&dados.situacao===situacao?(origem==='pedidos'?normalizarResumoPedido(d.id,dados):lerProjecaoFilaIntegrada(d.id,dados,tenant,origem==='pedidosOperacionais'?'operacional':'financeira')):null;});
  if(pedidos.some(p=>p===null))throw Error('Comanda incompleta.');
  return {pedidos:pedidos.filter((p):p is ResumoFilaPedido=>p!==null),mais:docs.length>PEDIDOS_FILA_PAGINA,cursor:visiveis.at(-1)};
}
function mensagem(error:unknown){
  const codigo=typeof error==='object'&&error!==null&&'code' in error?String(error.code):'';
  return codigo==='permission-denied'||codigo==='unauthenticated'?'Leitura não autorizada para esta conta.':codigo==='failed-precondition'?'Consulta de pedidos temporariamente indisponível.':'Não foi possível confirmar os pedidos no servidor. Confira a conexão e os registros.';
}
type Escopo={estabelecimentoId:string;usuarioId:string;origem:OrigemFila|null;autorizacao:string;destinos?:Destinatarios;avisosFinanceiros?:boolean;responsavel?:boolean;permissoes?:string[];children:ReactNode};
const Context=createContext<{chave:string;repositorio:RepositorioFilas}|null>(null);
const vazio=estadoFilasNovo();
const chaveFila=(estabelecimentoId:string,usuarioId:string,habilitada:boolean,origem:OrigemFila|null)=>JSON.stringify([estabelecimentoId,usuarioId,habilitada,origem]);
/** A chave inclui a autorização completa, não apenas a coleção de leitura.
 * Ao trocar de identidade/permissão, React desmonta a instância anterior. */
export function FilaPedidosProvider(props:Escopo){
  return createElement(EscopoCiclo,{...props,key:JSON.stringify([props.estabelecimentoId,props.usuarioId,props.origem,props.autorizacao])});
}
function EscopoCiclo(props:Escopo){
 const ativo=fechamentoAtivo()&&(props.origem!==null||props.avisosFinanceiros===true);
 const [sessao,setSessao]=useState<string|null>(null);
 const [confirmado,setConfirmado]=useState(false);
 useLayoutEffect(()=>{if(!ativo)return;let vigente=true;
   const stop=onSnapshot(doc(getWebFirestore(),'estabelecimentos',props.estabelecimentoId,'caixaControle','atual'),{includeMetadataChanges:true},s=>{
    if(!vigente)return;
    if(s.metadata.hasPendingWrites)return;
    if(s.metadata.fromCache){setConfirmado(false);setSessao(null);return;}
    try{const c=validarControleCaixa(s.exists()?s.data():null);setSessao(c?.situacao==='aberto'?c.sessaoId:null);setConfirmado(true);}catch{setSessao(null);setConfirmado(false);}
   },()=>{if(vigente){setSessao(null);setConfirmado(false);}});
   return()=>{vigente=false;stop();};
 },[ativo,props.estabelecimentoId]);
 return createElement(NotificacoesFinanceirasProvider,{tenant:props.estabelecimentoId,uid:props.usuarioId,ativo:props.avisosFinanceiros===true&&confirmado,responsavel:props.responsavel===true,permissoes:props.permissoes??[],caixaAberto:sessao,children:createElement(EscopoFila,{...props,key:ativo?`${confirmado}:${sessao??'sem-caixa'}`:'legado',sessaoId:ativo?sessao:undefined,controleConfirmado:!ativo||confirmado})});
}
function EscopoFila({estabelecimentoId,usuarioId,origem,destinos,children,sessaoId,controleConfirmado}:Escopo&{sessaoId?:string|null;controleConfirmado:boolean}){
  const habilitada=import.meta.env.VITE_MOBBI_PEDIDOS_FILA_ATIVA==='1'&&origem!==null;
  const contadoresAtivos=habilitada&&import.meta.env.DEV&&import.meta.env.VITE_MOBBI_PEDIDOS_CONTADORES_3F_ATIVOS==='1'&&estabelecimentoId===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT;
  const [contadores]=useState(()=>criarContadoresCompartilhados(fn=>observarContadores3F(estabelecimentoId,fn),()=>habilitada&&getAuth(getWebFirebaseApp()).currentUser?.uid===usuarioId));
  const [valor]=useState(()=>({chave:chaveFila(estabelecimentoId,usuarioId,habilitada,origem),repositorio:criarRepositorioFilas({
    autorizado:()=>habilitada&&getAuth(getWebFirebaseApp()).currentUser?.uid===usuarioId,
    criarControle:publicar=>{
      if(sessaoId===null){publicar(Object.fromEntries(Object.entries(estadoFilasNovo()).map(([s,f])=>[s,{...f,carregando:!controleConfirmado,totalConfirmado:controleConfirmado?0:null}])) as ReturnType<typeof estadoFilasNovo>);return {parar:()=>{},carregarMais:async()=>{}};}
      if(!origem)throw Error('Escopo da fila não autorizado.');
      return criarFilasSincronizadas({
        observar:(situacao,receber,falha)=>observarFilaPedidos(estabelecimentoId,situacao,receber,falha,origem,sessaoId??undefined),
        paginaSeguinte:(situacao,cursor)=>paginaSeguintePedidos(estabelecimentoId,situacao,cursor,origem,sessaoId??undefined),
        ...(contadoresAtivos?{observarTotais:contadores.assinar}:{}),
        lerPagina:(docs,situacao)=>lerPagina(docs,estabelecimentoId,situacao,origem),mensagem,publicar
      });
    }
  })}));
  useLayoutEffect(()=>()=>valor.repositorio.limpar(),[valor]);
  useLayoutEffect(()=>()=>contadores.limpar(),[contadores]);
  const ativoNotificacoes=habilitada&&import.meta.env.DEV&&import.meta.env.VITE_MOBBI_NOTIFICACOES_3E_ATIVAS==='1'&&estabelecimentoId===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT;
  return createElement(Context.Provider,{value:valor},createElement(NotificacoesPedidosProvider,{repositorio:valor.repositorio,usuarioId,estabelecimentoId,destinos:destinos??{aceite:false,atendimento:false},ativo:ativoNotificacoes&&sessaoId!==null,sessaoId:sessaoId??undefined,assinarContadores:contadoresAtivos?contadores.assinar:undefined,children}));
}
/** Seleção local; assinar apenas se houver escopo autorizado e consumidor. */
export function useFilasPedidos(estabelecimentoId:string,aba:SituacaoFilaPedido,usuarioId:string,pilotoAutorizado:boolean,origem:OrigemFila='pedidos'){
  const contexto=useContext(Context);
  const chave=chaveFila(estabelecimentoId,usuarioId,true,origem);
  const habilitada=import.meta.env.VITE_MOBBI_PEDIDOS_FILA_ATIVA==='1'&&pilotoAutorizado&&contexto?.chave===chave;
  const repositorio=habilitada?contexto?.repositorio:null;
  const assinar=useCallback((fn:()=>void)=>{if(!repositorio)return ()=>{};return repositorio.assinar(fn);},[repositorio]);
  const obter=useCallback(()=>repositorio?.obter()??vazio,[repositorio]);
  const filas=useSyncExternalStore(assinar,obter,obter);
  const original=filas[aba];
  // Mantém o estado operacional original da fila; apenas a confirmação
  // financeira é sobreposta. Nunca concede permissão de preparo/impressão.
  const paridade=habilitada&&origem!=='pedidosOperacionais'&&(razaoOperacionalCandidato(estabelecimentoId,usuarioId)||pagamentoDiretoCandidato(estabelecimentoId,usuarioId));
  const ids=original.pedidos.map(p=>p.id+':'+p.versao).join('|');
  const [financeiro,setFinanceiro]=useState<{chave:string;dados:Record<string,ResumoFilaPedido>|null;falhou:boolean}|null>(null);
  const [rev,setRev]=useState(0);
  useEffect(()=>{if(!paridade)return;const atualizar=()=>setRev(v=>v+1);
   const stops=[onSnapshot(doc(getWebFirestore(),'estabelecimentos',estabelecimentoId,'financeiroContingenciaControle','atual'),s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)atualizar();},atualizar),onSnapshot(doc(getWebFirestore(),'infraestruturaWeb','pedidosContingencia'),s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)atualizar();},atualizar)];
   window.addEventListener(EVENTO_DIARIO,atualizar);return()=>{stops.forEach(s=>s());window.removeEventListener(EVENTO_DIARIO,atualizar);};
  },[paridade,estabelecimentoId,usuarioId]);
  const chaveFinanceiro=JSON.stringify([estabelecimentoId,usuarioId,ids,rev]);
  useEffect(()=>{if(!paridade||!ids)return;let cancelado=false;
   consultarPagamentosOperacionais(estabelecimentoId,usuarioId,ids.split('|').map(x=>x.split(':')[0])).then(dados=>{if(!cancelado)setFinanceiro({chave:chaveFinanceiro,dados,falhou:false});}).catch(()=>{if(!cancelado)setFinanceiro({chave:chaveFinanceiro,dados:null,falhou:true});});
   return()=>{cancelado=true;};
  },[paridade,ids,chaveFinanceiro,estabelecimentoId,usuarioId]);
  const fila=paridade?{...original,pedidos:original.pedidos.map(p=>{
   if(financeiro?.chave!==chaveFinanceiro||financeiro.falhou)return {...p,financeiroIndisponivel:true};
   if(financeiro.dados===null)return p;
   const q=financeiro.dados[p.id];if(!q||q.versao!==p.versao)return {...p,financeiroIndisponivel:true};
   return {...p,pagamento:q.pagamento,momentoPagamento:q.momentoPagamento,parcelas:q.parcelas,revisaoFinanceira:q.revisaoFinanceira,totalCentavos:q.totalCentavos,pagamentoVerificado:true,financeiroIndisponivel:false,estimativa:undefined};
  })}:original;
  const carregarMais=useCallback(async(encontrar?:(p:ResumoFilaPedido)=>boolean)=>{if(!habilitada)return;await repositorio?.carregarMais(aba,encontrar);},[habilitada,repositorio,aba]);
  const reconsultar=useCallback(()=>repositorio?.reconsultar(),[repositorio]);
  return {fila,filas,carregarMais,habilitada,reconsultar};
}
