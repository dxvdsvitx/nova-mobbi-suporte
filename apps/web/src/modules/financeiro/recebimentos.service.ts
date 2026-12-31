import {pagamentoDiretoCandidato} from './recebimento-direto.service';
import {razaoOperacionalCandidato,transporteFinanceiroLocal} from './contingencia-financeira.service';
import {alterarCacheWeb} from '../../services/cache-sessao';
import type {JanelaFinanceira,PeriodoFinanceiro} from './periodo.model.mjs';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {endpointPedidos} from '../pedidos/pedidos.service';
import type {ResumoFilaPedido} from '../pedidos/pedidosFila.model.mjs';
import type {ABAS_RECEBIMENTOS} from './recebimentos.model.mjs';
export type AbaRecebimentos=keyof typeof ABAS_RECEBIMENTOS;
export function financeiroAtivo(tenant:string){return import.meta.env.DEV&&(import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID!=='gestao-mobbi-v2'||import.meta.env.VITE_MOBBI_CAR_INTEGRADO_ATIVO==='1')&&import.meta.env.VITE_MOBBI_FINANCEIRO_RECEBIMENTOS_ATIVO==='1'&&import.meta.env.VITE_MOBBI_CAIXA_FECHAMENTO_ATIVO==='1'&&import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO==='1'&&tenant===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT&&Boolean(endpointPedidos());}
// Prévia de interface somente em DEV: loopback e host LAN de homologação autorizado.
// Nunca autoriza operações reais. O IP LAN é específico do ambiente de testes atual.
function financeiroLoopback(){return ['localhost','127.0.0.1','[::1]'].includes(window.location.hostname);}
export function financeiroPreviaLocal(){return import.meta.env.DEV&&(financeiroLoopback()||window.location.hostname==='192.168.100.5');}
// Concessões novas dependem da publicação cumulativa de Rules e Worker. OFF por padrão.
// A ampliação da prévia visual não amplia o ambiente de concessões.
export function financeiroPagarPermissoesAtivas(){return import.meta.env.VITE_MOBBI_FINANCEIRO_PAGAR_PERMISSOES_ATIVAS==='1'&&((import.meta.env.DEV&&import.meta.env.MODE==='mobbi-cap-local'&&financeiroLoopback())||(import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID==='gestao-mobbi-v2'&&import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT==='0MDFf7OZb2iDZSBPABP5'&&import.meta.env.VITE_MOBBI_FINANCEIRO_PAGAR_ATIVO==='1'&&window.isSecureContext===true&&Boolean(endpointPedidos())));}
export function financeiroVisivel(tenant:string){return financeiroAtivo(tenant)||financeiroPreviaLocal();}
async function chamar<T>(tenant:string,uid:string,entrada:object):Promise<T>{if(!financeiroAtivo(tenant))throw Error('Financeiro ainda não habilitado.');const auth=getAuth(getWebFirebaseApp()),u=auth.currentUser;if(!u||u.uid!==uid)throw Error('Sessão alterada.');const token=await u.getIdToken();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');const r=((razaoOperacionalCandidato(tenant,uid)||pagamentoDiretoCandidato(tenant,uid))?await transporteFinanceiroLocal('recebimentos',tenant,uid,entrada):null)??await fetch(`${endpointPedidos()}/v2/financeiro/recebimentos`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({...entrada,estabelecimentoId:tenant}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)});const d=await r.json();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');if(!r.ok)throw Error(typeof d.erro==='string'?d.erro:'Operação não confirmada. Consulte novamente.');return d as T;}
export async function listarRecebimentos(tenant:string,uid:string,aba:AbaRecebimentos,cursor:string|null,periodo:PeriodoFinanceiro|null=null){return chamar<{itens:(ResumoFilaPedido&{financeiroDataMs:number|null})[];cursor:string|null;janela:JanelaFinanceira;periodo:PeriodoFinanceiro}>(tenant,uid,{acao:'listar',aba,cursor,periodo});}
export async function confirmarRecebimento(tenant:string,uid:string,p:ResumoFilaPedido,origem:'pedidos'|'financeiro',entrada:{acao:'receber';parcelas:{metodo:string;valorCentavos:number}[];destinosDemo?:string[]}|{acao:'estornar';motivo:string}){const r=await alterarCacheWeb(['cem','visao-geral'],()=>chamar<{id:string;revisaoFinanceira:number;repetida:boolean}>(tenant,uid,{...entrada,origem,pedidoId:p.id,versao:p.versao,revisaoFinanceira:p.revisaoFinanceira??0}));if(r.id!==p.id||r.revisaoFinanceira!==(p.revisaoFinanceira??0)+1)throw Error('Operação não confirmada. Consulte novamente.');return r;}

export type TotalFinanceiro={quantidade:number;totalCentavos:number};
export type ResumoFinanceiro={pendentes:{quantidade:number;totalCentavos:number};recebidos:{quantidade:number;totalCentavos:number};estornos:{quantidade:number;totalCentavos:number};estornados?:TotalFinanceiro;periodo:PeriodoFinanceiro};
export function consultarResumoFinanceiro(tenant:string,uid:string,periodo:PeriodoFinanceiro|null){return chamar<ResumoFinanceiro>(tenant,uid,{acao:'resumo',periodo:periodo&&'inicio' in periodo?periodo:null});}
