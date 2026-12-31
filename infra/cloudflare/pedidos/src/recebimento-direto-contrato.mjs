/** Admissão tipada de recebimento pelo Firestore. Não inclui saldo, hash de
 * efeitos, nem dados de outros módulos. A autoridade de admissão são as Rules. */
import {validarRecebimentos} from './recebimentos.mjs';
import {FalhaPedido} from './operacao.mjs';
export const COLECAO_PAGAMENTOS_DIRETOS='financeiroContingenciaPagamentos';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const falha=()=>new FalhaPedido(409,'Registro de pagamento inconsistente. Consulte novamente.','financeiro_conflito');
const chaves=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
export const canonFinanceiro=x=>Array.isArray(x)?'['+x.map(canonFinanceiro).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonFinanceiro(x[k])).join(',')+'}':JSON.stringify(x);
export function validarEntradaDireta(p){
 if(!p||!id(p.caixaContextoId)||!(p.caixaMovimentoId===null||p.caixaMovimentoId===p.caixaContextoId))throw falha();
 const {operacaoId,caixaContextoId,caixaMovimentoId,...original}=p;
 validarRecebimentos(original);
 if(operacaoId!==p.pedidoId+'_'+(p.revisaoFinanceira+1)||p.revisaoFinanceira!==(p.acao==='receber'?0:1))throw falha();
 return p;
}
export function montarRecebimentoDireto(p,{uid,email,versao,ordem,anteriorId,criadoEm}){
 validarEntradaDireta(p);
 if(!id(uid)||typeof email!=='string'||email!==email.toLowerCase()||! /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(email)||!Number.isSafeInteger(versao)||versao<2||!Number.isSafeInteger(ordem)||ordem<1||ordem>2147483647||!(ordem===1?anteriorId==='':id(anteriorId)))throw falha();
 return {esquema:3,estabelecimentoId:p.estabelecimentoId,atorUid:uid,atorEmail:email,versaoPolitica:versao,modulo:'pedido',acao:p.acao,operacaoId:p.operacaoId,entrada:p,estado:'provisoria',ordem,anteriorId,criadoEm};
}
export function lerRecebimentoDireto(chave,d,t){
 if(!chaves(d,['esquema','estabelecimentoId','atorUid','atorEmail','versaoPolitica','modulo','acao','operacaoId','entrada','estado','ordem','anteriorId','criadoEm'])||d.esquema!==3||d.estabelecimentoId!==t||typeof d.criadoEm!=='string'||!Number.isFinite(Date.parse(d.criadoEm)))throw falha();
 const e=montarRecebimentoDireto(d.entrada,{uid:d.atorUid,email:d.atorEmail,versao:d.versaoPolitica,ordem:d.ordem,anteriorId:d.anteriorId,criadoEm:d.criadoEm});
 if(canonFinanceiro(e)!==canonFinanceiro(d)||chave!=='pedido_'+e.operacaoId||e.entrada.estabelecimentoId!==t)throw falha();
 return e.entrada;
}
export const intencaoSequenciada=d=>d?.esquema===2||d?.esquema===3;
export const payloadRegistrado=d=>d?.esquema===3?canonFinanceiro(d.entrada):d?.payload;
export const instanteRegistrado=d=>d.esquema===3?d.criadoEm:d.instante;
