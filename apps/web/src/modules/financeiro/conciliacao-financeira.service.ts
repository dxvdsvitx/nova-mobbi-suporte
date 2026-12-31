import {transporteFinanceiroLocal} from './contingencia-financeira.service';
import {comandoFinanceiro,TIPOS_FINANCEIRO,financeiroFundacaoAtiva} from './financeiro-comandos.service';
import {endpointPedidos} from '../pedidos/pedidos.service';
import {cemAtivo} from './contas-movimentacoes.service';
import {carPilotoAtivo} from './car-local.service';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp,capLocal} from '../../services/firebase-auth';
import {cacheWeb,CACHE_TTL,podeCacheWeb,alterarCacheWeb} from '../../services/cache-sessao';
import type {Aba,Estado,Registro} from './conciliacao-financeira.model.mjs';
function conciliacaoLocal(tenant:string){return capLocal&&import.meta.env.DEV&&import.meta.env.MODE==='mobbi-cap-local'&&import.meta.env.VITE_MOBBI_CONCILIACAO_LOCAL==='1'&&import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID==='demo-mobbi-contas-pagar'&&tenant==='tenant-cap-ficticio'&&window.location.origin==='http://127.0.0.1:5173'&&Boolean(import.meta.env.VITE_MOBBI_CAP_SESSAO);}
export function conciliacaoAtiva(tenant:string){return conciliacaoLocal(tenant)||(!capLocal&&import.meta.env.VITE_MOBBI_FINANCEIRO_CONCILIACAO_ATIVO==='1'&&cemAtivo(tenant)&&carPilotoAtivo(tenant)&&endpointPedidos()==='https://mobbi-pedidos.gestao-mobbi.workers.dev');}
export function conciliacaoPermissoesAtivas(){return conciliacaoAtiva(import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT??'');}
export type FiltrosConciliacao={aba:Aba;conta:string;inicio:string;fim:string;busca:string;estado:Estado|''};
export type ConsultaConciliacao={linhas:Registro[];total:number;pagina:number;resumo:Record<Estado,{quantidade:number;totalCentavos:number}>;contas:{id:string;nome:string}[];permissoes:{conferir:boolean;revisar:boolean};revisao:number};
export type IntencaoConciliacao={acao:'conferir';operacaoId:string;id:string;tipo:Registro['tipo'];data:string;fonte:string;revisao:number;valor:number;motivo:string};
export class FalhaConciliacao extends Error{constructor(public status:number,public codigo:string,msg:string){super(msg);}}
async function chamar<T>(tenant:string,uid:string,entrada:object):Promise<T>{
 if(!conciliacaoAtiva(tenant))throw Error('Conciliação indisponível.');const auth=getAuth(getWebFirebaseApp()),u=auth.currentUser;if(!u||u.uid!==uid)throw Error('Sessão alterada.');
 if(financeiroFundacaoAtiva()&&(entrada as {acao?:string}).acao==='conferir')return comandoFinanceiro(tenant,TIPOS_FINANCEIRO.CF,{...entrada,estabelecimentoId:tenant}) as Promise<T>;
 const token=await u.getIdToken();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
 const r=await transporteFinanceiroLocal('conciliacao',tenant,uid,entrada)??await fetch(conciliacaoLocal(tenant)?'/v2/financeiro/conciliacao-local':`${endpointPedidos()}/v2/financeiro/conciliacao`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({...entrada,estabelecimentoId:tenant}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)});const d=await r.json();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');if(!r.ok)throw new FalhaConciliacao(r.status,d.codigo??'',d.erro??'Consulta indisponível.');return d as T;
}
export function conciliacaoEmCache(tenant:string,uid:string,filtros:FiltrosConciliacao,pagina:number):ConsultaConciliacao|null{return conciliacaoAtiva(tenant)&&podeCacheWeb(tenant,uid,true)?cacheWeb.anterior<ConsultaConciliacao>('conciliacao',[tenant,uid,filtros,pagina],true)??null:null;}
export async function listarConciliacao(tenant:string,uid:string,filtros:FiltrosConciliacao,pagina:number,forcar=false){if(!conciliacaoAtiva(tenant)||getAuth(getWebFirebaseApp()).currentUser?.uid!==uid)throw Error('Sessão alterada.');const escopo=cacheWeb.estado();const resultado=await cacheWeb.consultar('conciliacao',[tenant,uid,filtros,pagina],()=>chamar<ConsultaConciliacao>(tenant,uid,{acao:'listar',filtros,pagina}),{ttl:CACHE_TTL.conciliacao,permitido:podeCacheWeb(tenant,uid,true),forcar});if(!cacheWeb.valido(escopo))throw Error('Consulta substituída. Atualize os dados.');return resultado;}
export function mutarConciliacao(tenant:string,uid:string,p:IntencaoConciliacao){return alterarCacheWeb(['conciliacao','visao-geral'],()=>chamar<{id:string;repetida:boolean;revisao:number}>(tenant,uid,p));}
const chave=(t:string,u:string)=>`mobbi-conciliacao-pendente:${import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID}:${import.meta.env.VITE_MOBBI_CAP_SESSAO??"real"}:${t}:${u}`;
export function pendenteConciliacao(t:string,u:string):IntencaoConciliacao|null{if(!conciliacaoAtiva(t))return null;const x=sessionStorage.getItem(chave(t,u));return x?JSON.parse(x):null;}
export function guardarPendenteConciliacao(t:string,u:string,p:IntencaoConciliacao|null){if(!conciliacaoAtiva(t))throw Error('Ambiente inválido.');if(p)sessionStorage.setItem(chave(t,u),JSON.stringify(p));else sessionStorage.removeItem(chave(t,u));}
