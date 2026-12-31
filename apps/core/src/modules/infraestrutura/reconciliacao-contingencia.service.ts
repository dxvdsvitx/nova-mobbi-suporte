import { getAuth } from 'firebase/auth';
import { collection, doc, documentId, getDocFromServer, getDocsFromServer, limit, orderBy, query, startAfter, where } from 'firebase/firestore';
import type {Pendencia} from './reconciliacao-lote.model.mjs';
import {lerPendencias} from './reconciliacao-pendencias.firestore.mjs';
import { getCoreFirestore } from '../../services/firebase-auth';
const idValido=(v:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(v);
const pedidoValido=(v:string)=>/^p_[a-f0-9]{48}$/.test(v);
export type LinhaReconciliacao={pedidoId:string;estado:'pendente'|'conciliado'|'divergente'|'indeterminado';codigo:string;total:number|null;criadoEm:number|null};
export type ResultadoReconciliacao={pedidoId:string;situacao:'conciliado'|'divergente';codigo:string;repetido:boolean};
function endpoint(){
  const s=String(import.meta.env.VITE_MOBBI_RECONCILIACAO_WORKER_URL||'').trim();
  try{const u=new URL(s);if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||!(u.protocol==='https:'||(import.meta.env.DEV&&u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname))))return '';return u.origin;}catch{return '';}
}
export function reconciliacaoHabilitada(){return import.meta.env.VITE_MOBBI_CONTROLE_CONTINGENCIA_ATIVO==='1'&&import.meta.env.VITE_MOBBI_RECONCILIACAO_CONTINGENCIA_ATIVA==='1'&&Boolean(endpoint());}
function sessao(){if(!reconciliacaoHabilitada())throw Error('Reconciliação não habilitada.');const db=getCoreFirestore(),auth=getAuth(db.app),usuario=auth.currentUser;if(!usuario)throw Error('Sessão expirada.');return {db,auth,usuario};}
export async function listarProvisorios(tenant:string,cursor?:string):Promise<LinhaReconciliacao[]>{
  if(!idValido(tenant)||(cursor&&!pedidoValido(cursor)))throw Error('Identificação inválida.');
  const {db,auth,usuario}=sessao();
  const ref=collection(db,'estabelecimentos',tenant,'pedidosContingencia');
  const q=cursor?query(ref,orderBy(documentId()),startAfter(cursor),limit(16)):query(ref,orderBy(documentId()),limit(16));
  const s=await getDocsFromServer(q);if(auth.currentUser?.uid!==usuario.uid)throw Error('Sessão alterada.');
  return s.docs.map(doc=>{
    const d=doc.data(),c=d.conciliacao,valor=d.solicitacao?.conferencia?.totalEsperadoCentavos;
    const estado:LinhaReconciliacao['estado']=!pedidoValido(doc.id)?'indeterminado':c===undefined?'pendente':c?.situacao==='conciliado'?'conciliado':c?.situacao==='divergente'?'divergente':'indeterminado';
    return {pedidoId:doc.id,estado,codigo:typeof c?.codigo==='string'?c.codigo.slice(0,80):'',total:Number.isSafeInteger(valor)&&valor>=1&&valor<=99999999?valor:null,criadoEm:typeof d.criadoEm?.toMillis==='function'?d.criadoEm.toMillis():null};
  });
}
export function uidSessaoReconciliacao(){return sessao().usuario.uid;}
export async function reconciliarProvisorio(tenant:string,pedidoId:string,uidEsperado?:string):Promise<ResultadoReconciliacao>{
  if(!idValido(tenant)||!pedidoValido(pedidoId))throw Error('Identificação inválida.');
  const {auth,usuario}=sessao();if(uidEsperado!==undefined&&usuario.uid!==uidEsperado)throw Error('Sessão alterada.');
  const token=await usuario.getIdToken();if(auth.currentUser?.uid!==usuario.uid)throw Error('Sessão alterada.');
  const r=await fetch(`${endpoint()}/v2/contingencia/reconciliar`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({estabelecimentoId:tenant,pedidoId}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)});
  if(!r.ok)throw Error('Reconciliação não confirmada. Consulte novamente.');
  const v=await r.json();if(auth.currentUser?.uid!==usuario.uid||v?.pedidoId!==pedidoId||!['conciliado','divergente'].includes(v.situacao)||typeof v.codigo!=='string'||typeof v.repetido!=='boolean')throw Error('Resultado indeterminado.');
  return v;
}

/** Descoberta indexada: nenhuma leitura dos estabelecimentos sem pedidos pendentes. */
export async function listarPendencias(tenant?:string,cursor?:string,estado:'pendente'|'divergente'='pendente',uidEsperado?:string):Promise<Pendencia[]>{
  const {db,auth,usuario}=sessao();
  if(uidEsperado!==undefined&&usuario.uid!==uidEsperado)throw Error('Sessão alterada.');
  const p=await lerPendencias(db,tenant,cursor,estado);
  if(auth.currentUser?.uid!==usuario.uid)throw Error('Sessão alterada.');
  return p;
}
export async function nomeEstabelecimento(tenant:string):Promise<string>{
  if(!idValido(tenant))throw Error('Identificação inválida.');
  const {db,auth,usuario}=sessao();
  const s=await getDocFromServer(doc(db,'estabelecimentos',tenant));
  if(auth.currentUser?.uid!==usuario.uid)throw Error('Sessão alterada.');
  const nome=s.data()?.nomeFantasia;
  return typeof nome==='string'&&nome.trim()?nome.trim():tenant;
}

export type LinhaFinanceiraCore={id:string;modulo:string;acao:string;criadoEm:string;versao:number;estado:'pendente'|'divergente';motivo:string;dados:Record<string,unknown>|null};
export type DiarioFinanceiroCore={tenant:string;nome:string;ativa:boolean;versao:number;linhas:LinhaFinanceiraCore[]};
async function chamarFinanceiroCore(body:Record<string,unknown>,uidEsperado?:string){
  const {auth,usuario}=sessao();if(uidEsperado&&usuario.uid!==uidEsperado)throw Error('Sessão alterada.');
  const token=await usuario.getIdToken();if(auth.currentUser?.uid!==usuario.uid)throw Error('Sessão alterada.');
  const r=await fetch(`${endpoint()}/v2/contingencia/financeiro`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)});
  const d=await r.json();if(auth.currentUser?.uid!==usuario.uid)throw Error('Sessão alterada.');
  if(!r.ok)throw Error(typeof d?.erro==='string'?d.erro:'Operação não confirmada. Consulte novamente.');return d;
}
export async function listarFinanceiroCore(tenant='',uid?:string):Promise<DiarioFinanceiroCore>{
  if(tenant&&!idValido(tenant))throw Error('ID inválido.');const d=await chamarFinanceiroCore({acao:'listar',estabelecimentoId:tenant},uid);
  if(!idValido(d?.tenant)||typeof d.nome!=='string'||typeof d.ativa!=='boolean'||!Number.isSafeInteger(d.versao)||!Array.isArray(d.linhas)||d.linhas.some((l:LinhaFinanceiraCore)=>!idValido(l.id)||!['pendente','divergente'].includes(l.estado)))throw Error('Consulta não confirmada.');return d;
}
export async function aplicarFinanceiroCore(tenant:string,id:string,versao:number,uid:string):Promise<{id:string;estado:'aplicada'|'divergente';motivo?:string}>{
  const d=await chamarFinanceiroCore({acao:'aplicar',estabelecimentoId:tenant,intencaoId:id,versaoEsperada:versao,confirmado:true},uid);
  if(d?.id!==id||!['aplicada','divergente'].includes(d.estado))throw Error('Resultado indeterminado. Consulte novamente.');return d;
}


export type FechamentoCFCore={sessaoId:string;totalPedidos:number;versaoAbertura:number;fechadoEm:number};
const caixaValida=(v:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
export async function listarFechamentosCF(tenant:string,uid:string):Promise<FechamentoCFCore[]>{
 if(!idValido(tenant))throw Error('Estabelecimento inválido.');
 const {db,auth,usuario}=sessao();if(usuario.uid!==uid)throw Error('Sessão alterada.');
 const col=collection(db,'estabelecimentos',tenant,'caixaFechamentos'),linhas:FechamentoCFCore[]=[];let cursor:string|undefined;
 while(true){
  const snap=await getDocsFromServer(query(col,where('estadoConciliacao','==','pendente'),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(16)));
  if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
  for(const x of snap.docs){const d=x.data(),em=d.fechadoEm?.toMillis?.();if(!caixaValida(x.id)||d.sessaoId!==x.id||d.estabelecimentoId!==tenant||!Number.isSafeInteger(d.totalPedidos)||d.totalPedidos<0||!Number.isSafeInteger(d.versaoAbertura)||!Number.isFinite(em))throw Error('Fechamento pendente inconsistente.');linhas.push({sessaoId:x.id,totalPedidos:d.totalPedidos,versaoAbertura:d.versaoAbertura,fechadoEm:em});}
  if(snap.size<16)break;
  cursor=snap.docs.at(-1)!.id;if(linhas.length>1600)throw Error('Mais de 1.600 caixas aguardam conciliação. Consulte o suporte.');
 }
 return linhas.sort((a,b)=>a.versaoAbertura-b.versaoAbertura);
}
export async function reconciliarFechamentoCF(tenant:string,sid:string,uid:string):Promise<{sessaoId:string;situacao:'conciliado'|'bloqueado';codigo:string}>{
 if(!idValido(tenant)||!caixaValida(sid))throw Error('Caixa inválido.');
 const {auth,usuario}=sessao();if(usuario.uid!==uid)throw Error('Sessão alterada.');
 const token=await usuario.getIdToken();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
 const r=await fetch(`${endpoint()}/v2/contingencia/reconciliar`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({estabelecimentoId:tenant,caixaSessaoId:sid}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)});
 const d=await r.json();if(auth.currentUser?.uid!==uid||!r.ok||d?.sessaoId!==sid||!['conciliado','bloqueado'].includes(d.situacao)||typeof d.codigo!=='string')throw Error('Fechamento não confirmado. Consulte novamente.');return d;
}
