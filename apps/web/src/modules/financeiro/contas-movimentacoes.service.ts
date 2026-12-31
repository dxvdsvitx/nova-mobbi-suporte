import {transporteFinanceiroLocal} from './contingencia-financeira.service';
import {comandoFinanceiro,TIPOS_FINANCEIRO,financeiroFundacaoAtiva} from './financeiro-comandos.service';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp,capLocal} from '../../services/firebase-auth';
import {endpointPedidos} from '../pedidos/pedidos.service';
import {cacheWeb,CACHE_TTL,podeCacheWeb,alterarCacheWeb,medirHttpWeb} from '../../services/cache-sessao';
import type {BaseMov,RascunhoMov,Movimento} from './contas-movimentacoes.model.mjs';
export function cemLaboratorio(){return capLocal&&import.meta.env.DEV&&import.meta.env.VITE_MOBBI_FINANCEIRO_CEM_ATIVO==='1'&&window.location.origin==='http://127.0.0.1:5173'&&Boolean(import.meta.env.VITE_MOBBI_CAP_SESSAO);}
export function cemAtivo(tenant:string){return tenant===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT&&(cemLaboratorio()||(!capLocal&&import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID==='gestao-mobbi-v2'&&tenant==='0MDFf7OZb2iDZSBPABP5'&&import.meta.env.VITE_MOBBI_FINANCEIRO_CEM_ATIVO==='1'&&import.meta.env.VITE_MOBBI_FINANCEIRO_PAGAR_ATIVO==='1'&&import.meta.env.VITE_MOBBI_FINANCEIRO_PAGAR_PERMISSOES_ATIVAS==='1'&&import.meta.env.VITE_MOBBI_FINANCEIRO_CADASTROS_ATIVO==='1'&&window.isSecureContext&&endpointPedidos().replace(/\/$/,'')==='https://mobbi-pedidos.gestao-mobbi.workers.dev'));}
export function cemPermissoesAtivas(){return cemAtivo(import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT??'');}
export type FiltrosPaginaCem={contaId:string;tipo:string;origem:string;inicio:string;fim:string;busca:string;direcao:''|'entrada'|'saida';minimo:number|null;maximo:number|null};
export type ConsultaPaginaCem={acao:'pagina';modo:'movimentos'|'transferencias'|'extrato';filtros:FiltrosPaginaCem;pagina:number;versao:string};
export type PaginaMovCem={base:BaseMov;total:number;pagina:number;movimentos:Movimento[];resumo:{entradas:number;saidas:number;liquido:number};transferencias:{quantidade:number;liquido:number;contas:number};saldoAnterior:number|null;saldoFinal:number|null;saldos:{id:string;valorCentavos:number;saldoCentavos:number}[]};
export type PaginaExtratoCem={base:BaseMov;total:number;pagina:number;extrato:NonNullable<ReturnType<typeof import('./extrato-financeiro.model.mjs').consultarExtrato>>};
export type MutacaoCem={acao:'registrar';operacaoId:string;dados:RascunhoMov}|{acao:'estornar';operacaoId:string;movimentoId:string;motivo:string};
export class FalhaCem extends Error{constructor(public status:number,public codigo:string,msg:string){super(msg);}}
async function chamar<T>(tenant:string,uid:string,entrada:MutacaoCem|{acao:'resumo'}|ConsultaPaginaCem):Promise<T>{
 if(!cemAtivo(tenant))throw Error('Contas e movimentações indisponível.');const auth=getAuth(getWebFirebaseApp()),u=auth.currentUser;if(!u||u.uid!==uid)throw Error('Sessão alterada.');
 if(financeiroFundacaoAtiva()&&['registrar','estornar'].includes(entrada.acao))return comandoFinanceiro(tenant,TIPOS_FINANCEIRO.CEM,{...entrada,estabelecimentoId:tenant}) as Promise<T>;
 const token=await u.getIdToken();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
 const r=await transporteFinanceiroLocal('contas-e-movimentacoes',tenant,uid,entrada)??await medirHttpWeb('CEM/'+entrada.acao,()=>fetch(`${endpointPedidos()}/v2/financeiro/contas-e-movimentacoes`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({...entrada,estabelecimentoId:tenant}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)}));const d=await r.json();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');if(!r.ok)throw new FalhaCem(r.status,d.codigo??'',typeof d.erro==='string'?d.erro:'Operação não confirmada.');return d as T;
}
export function cemEmCache(tenant:string,uid:string):BaseMov|null{return cemAtivo(tenant)&&podeCacheWeb(tenant,uid,true)?cacheWeb.anterior<BaseMov>('cem',[tenant,uid,'resumo'],true)??null:null;}
export function paginaCemEmCache<T extends PaginaMovCem|PaginaExtratoCem>(tenant:string,uid:string,p:ConsultaPaginaCem):T|null{const d=cemAtivo(tenant)&&podeCacheWeb(tenant,uid,true)?cacheWeb.anterior<T>('cem',[tenant,uid,p],true):undefined;return d&&d.base.versao===p.versao?d:null;}
export async function listarCem(tenant:string,uid:string,forcar=false){if(!cemAtivo(tenant)||getAuth(getWebFirebaseApp()).currentUser?.uid!==uid)throw Error('Sessão alterada.');if(forcar)cacheWeb.invalidar('cem');const escopo=cacheWeb.estado();const resultado=await cacheWeb.consultar('cem',[tenant,uid,'resumo'],()=>chamar<BaseMov>(tenant,uid,{acao:'resumo'}),{ttl:CACHE_TTL.cem,permitido:podeCacheWeb(tenant,uid,true),forcar});if(!cacheWeb.valido(escopo))throw Error('Consulta substituída. Atualize os dados.');return resultado;}
export async function paginaCem<T extends PaginaMovCem|PaginaExtratoCem>(tenant:string,uid:string,p:ConsultaPaginaCem){
 if(!cemAtivo(tenant)||getAuth(getWebFirebaseApp()).currentUser?.uid!==uid)throw Error('Sessão alterada.');
 const escopo=cacheWeb.estado();const resultado=await cacheWeb.consultar('cem',[tenant,uid,p],()=>chamar<T>(tenant,uid,p),{ttl:CACHE_TTL.cem,permitido:podeCacheWeb(tenant,uid,true)});
 if(!cacheWeb.valido(escopo)||resultado.base.versao!==p.versao)throw Error('Consulta substituída. Atualize os dados.');return resultado;
}
export function mutarCem(tenant:string,uid:string,p:MutacaoCem){return alterarCacheWeb(['cem','cadastros','pagar','pagar-detalhe','pagar-versao'],()=>chamar<{id:string;repetida:boolean}>(tenant,uid,p));}
// Intenção pendente durante F5, isolada por ambiente/tenant/UID; sem persistir extrato/saldos.
const chave=(t:string,u:string)=>`mobbi-cem-pendente:${import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID}:${import.meta.env.VITE_MOBBI_CAP_SESSAO??"real"}:${t}:${u}`;
export function pendenteCem(t:string,u:string):MutacaoCem|null{const x=sessionStorage.getItem(chave(t,u));return x?JSON.parse(x):null;}
export function guardarPendenteCem(t:string,u:string,p:MutacaoCem|null){if(p)sessionStorage.setItem(chave(t,u),JSON.stringify(p));else sessionStorage.removeItem(chave(t,u));}
