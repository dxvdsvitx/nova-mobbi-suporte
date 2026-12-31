import {alterarCacheWeb} from '../../services/cache-sessao';
import {contingenciaIntegradaHabilitada,contingenciaIntegradaSDK} from './contingencia-integrada.service';
/** V127: Worker normal; rota provisória apenas sob política manual e flag OFF por padrão. */
import { interpretarConciliacao, type ResultadoConciliacao } from '../comanda/conciliacaoRegistro.model.mjs';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { selecionarRota } from './contingencia-web.model.mjs';
import { lerProjecaoWeb, registrarProvisorio, consultarProvisorio, consultarOficial } from './contingencia-web.firestore.mjs';
import { getWebFirebaseApp, demoVisual, capLocal } from '../../services/firebase-auth';
import { interpretarRespostaRegistro, FalhaRegistro, type RegistroV2, type ComprovanteCriacao } from '../comanda/registroPedido.model.mjs';
import { comandoPedidos, TIPOS_PEDIDOS } from './pedidos-comandos.service';
const pedidosFundacaoAtiva=()=>import.meta.env.VITE_MOBBI_PEDIDOS_FUNDACAO_ATIVA==='1';
export function endpointPedidos():string {
  if(capLocal)return window.location.origin==='http://127.0.0.1:5173'?window.location.origin:'';
  if(demoVisual)return window.location.origin==='http://127.0.0.1:5183'?'http://127.0.0.1:5183':'';
  const bruto=String(import.meta.env.VITE_MOBBI_PEDIDOS_WORKER_URL||'').trim();
  try {
    const u=new URL(bruto);
    if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/'||!u.hostname)return '';
    return u.origin;
  }catch{return '';}
}
export function criacaoPedidosConfigurada():boolean{return import.meta.env.VITE_MOBBI_PEDIDOS_CRIACAO_ATIVA==='1'&&Boolean(endpointPedidos());}
export function contingenciaWebHabilitada():boolean{return import.meta.env.VITE_MOBBI_PEDIDOS_CONTINGENCIA_ATIVA==='1';}
function sessaoAtual(uid:string){
  const app=getWebFirebaseApp();
  if(getAuth(app).currentUser?.uid!==uid)throw new FalhaRegistro('Sessão alterada. Preserve a tentativa.');
  return app;
}
export async function registrarPedidoV2(corpo:RegistroV2,uid:string):Promise<ComprovanteCriacao> {
  if(!criacaoPedidosConfigurada())throw new FalhaRegistro('O registro de pedidos ainda não está habilitado.',true);
  if(pedidosFundacaoAtiva())return alterarCacheWeb(['visao-geral'],async()=>{
    const r=await comandoPedidos(corpo.estabelecimentoId,TIPOS_PEDIDOS.CRIAR,corpo as unknown as Record<string,unknown>);
    return r as unknown as ComprovanteCriacao;
  });
  if(import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO==='1'){
    if(corpo.estabelecimentoId!==import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT||import.meta.env.VITE_MOBBI_NUMERACAO_CAIXA_ATIVA!=='1')throw new FalhaRegistro('Ciclo integrado indisponível.',true);
    if(contingenciaIntegradaHabilitada(corpo.estabelecimentoId)){
      const sdk=contingenciaIntegradaSDK(corpo.estabelecimentoId,uid);
      return selecionarRota({ler:sdk.politica,normal:()=>registrarNormal(corpo,uid),direta:p=>{if(corpo.atendimento.tipo==='entrega'&&(import.meta.env.VITE_MOBBI_DELIVERY_CONTINGENCIA_ATIVA!=='1'||!corpo.conferencia.frete))throw new FalhaRegistro('Não foi possível registrar esta entrega no momento.',true);return alterarCacheWeb(['visao-geral','delivery-entregas'],()=>sdk.registrar(corpo,p));}});
    }
    // Modo normal exclusivamente: o servidor confirma a política na transação.
    // Não chamar a rota Firebase antiga, mesmo que a contingência esteja disponível.
    return registrarNormal(corpo,uid);
  }
  if(!contingenciaWebHabilitada())return registrarNormal(corpo,uid);
  const db=getFirestore(sessaoAtual(uid));
  return selecionarRota({ler:()=>lerProjecaoWeb(db),normal:()=>registrarNormal(corpo,uid),direta:p=>{if(corpo.conferencia.frete||corpo.atendimento.tipo==='entrega'&&import.meta.env.VITE_MOBBI_DELIVERY_FRETE_PEDIDO_ATIVO==='1')throw new FalhaRegistro('Não foi possível registrar esta entrega no momento.',true);return registrarProvisorio(db,corpo,uid,p,()=>{sessaoAtual(uid);},true,import.meta.env.VITE_MOBBI_NUMERACAO_CAIXA_ATIVA==='1');}});
}
async function registrarNormal(corpo:RegistroV2,uid:string):Promise<ComprovanteCriacao> {
  const endpoint=endpointPedidos();
  if(!criacaoPedidosConfigurada())throw new FalhaRegistro('O registro de pedidos ainda não está habilitado.',true);
  const usuario=getAuth(getWebFirebaseApp()).currentUser;
  if(!usuario||usuario.uid!==uid)throw new FalhaRegistro('Sessão expirada. Entre novamente antes de registrar.',true);
  const token=await usuario.getIdToken();
  if(getAuth(getWebFirebaseApp()).currentUser?.uid!==uid)throw new FalhaRegistro('Sessão alterada. Nenhum pedido foi enviado.',true);
  let resposta:Response;
  try{
    resposta=await alterarCacheWeb(['visao-geral'],()=>fetch(`${endpoint}/v2/pedidos/criar`,{
      method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
      body:JSON.stringify(corpo),cache:'no-store',signal:AbortSignal.timeout(45000),redirect:'error',
    }));
  }catch{throw new FalhaRegistro('Não foi possível confirmar o registro. Tente novamente com os mesmos dados.');}
  const comprovante=await interpretarRespostaRegistro(resposta,corpo,uid);
  if(import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO==='1'&&(!comprovante.caixaSessaoId||!comprovante.numeroPedido))throw new FalhaRegistro('Numeração não confirmada. Preserve a tentativa.');
  return comprovante;
}

/** Uma única chamada por ação explícita. Pode selar uma tentativa ainda não gravada. */
export async function conciliarPedidoV2(estabelecimentoId:string,chaveIdempotencia:string,uid:string,hash?:string):Promise<ResultadoConciliacao>{
  if(!criacaoPedidosConfigurada())throw new FalhaRegistro('Conferência indisponível. Preserve a tentativa.');
  if(contingenciaIntegradaHabilitada(estabelecimentoId)){
    const sdk=contingenciaIntegradaSDK(estabelecimentoId,uid),politica=await sdk.politica();
    const anterior=await sdk.consultar(chaveIdempotencia,hash);
    if(anterior)return anterior;
    if(!politica.ativa)return conciliarNormal(estabelecimentoId,chaveIdempotencia,uid);
    const oficial=await consultarOficial(getFirestore(sessaoAtual(uid)),estabelecimentoId,uid,chaveIdempotencia);
    if(oficial)return oficial;
    throw new FalhaRegistro('Ainda não existe confirmação. Preserve a tentativa.');
  }
  if(import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO==='1'||!contingenciaWebHabilitada())return conciliarNormal(estabelecimentoId,chaveIdempotencia,uid);
  const db=getFirestore(sessaoAtual(uid));
  const politica=await lerProjecaoWeb(db);
  sessaoAtual(uid);
  const provisorio=await consultarProvisorio(db,estabelecimentoId,uid,chaveIdempotencia,hash);
  sessaoAtual(uid);
  if(provisorio)return provisorio;
  if(!politica.ativa)return conciliarNormal(estabelecimentoId,chaveIdempotencia,uid);
  const oficial=await consultarOficial(db,estabelecimentoId,uid,chaveIdempotencia);
  sessaoAtual(uid);
  if(oficial)return oficial;
  throw new FalhaRegistro('Ainda não existe confirmação. Retente com os mesmos dados mais tarde. A tentativa foi preservada.');
}
async function conciliarNormal(estabelecimentoId:string,chaveIdempotencia:string,uid:string):Promise<ResultadoConciliacao>{
  if(!criacaoPedidosConfigurada())throw new FalhaRegistro('Conferência indisponível. Preserve a tentativa.');
  const auth=getAuth(getWebFirebaseApp()),usuario=auth.currentUser;
  if(!usuario||usuario.uid!==uid)throw new FalhaRegistro('Sessão expirada.');
  const token=await usuario.getIdToken();
  if(auth.currentUser?.uid!==uid)throw new FalhaRegistro('Sessão alterada.');
  const resposta=await fetch(`${endpointPedidos()}/v2/pedidos/conciliar`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({estabelecimentoId,chaveIdempotencia}),cache:'no-store',signal:AbortSignal.timeout(45000),redirect:'error'});
  const resultado=await interpretarConciliacao(resposta,uid,chaveIdempotencia);
  if(import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO==='1'&&resultado.resultado==='registrada'&&(!resultado.caixaSessaoId||!resultado.numeroPedido))throw new FalhaRegistro('Numeração não confirmada. Preserve a tentativa.');
  return resultado;
}
