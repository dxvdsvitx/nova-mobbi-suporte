import {validarCem} from './contas-movimentacoes.mjs';
import {canonFinanceiro} from './recebimento-direto-contrato.mjs';
export const COLECAO_CEM_EFEITOS='financeiroContingenciaCemEfeitos';
export const COLECAO_CEM_SALDOS='financeiroContingenciaCemSaldos';
export const COLECAO_CEM_ESTORNOS='financeiroContingenciaCemEstornos';
export const COLECAO_CEM_CONFIG='financeiroContingenciaCemConfig';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const erro=()=>Error('Movimentação temporariamente indisponível. Atualize a consulta.');
export function montarCemDireto(p,{uid,email,versao,ordem,anteriorId,criadoEm}){
 validarCem(p);
 if(!['registrar','estornar'].includes(p.acao)||!id(p.operacaoId)||/^(car_|pedido_|repasse_)/.test(p.operacaoId)||typeof uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||typeof email!=='string'||email!==email.toLowerCase()||! /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(email)||!Number.isSafeInteger(versao)||versao<2||!Number.isSafeInteger(ordem)||ordem<1||ordem>2147483647||!(ordem===1?anteriorId==='':typeof anteriorId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(anteriorId)))throw erro();
 return {esquema:3,estabelecimentoId:p.estabelecimentoId,atorUid:uid,atorEmail:email,versaoPolitica:versao,modulo:'cem',acao:p.acao,operacaoId:p.operacaoId,entrada:p,estado:'provisoria',ordem,anteriorId,criadoEm};
}
export function lerCemDireto(chave,d,t){
 if(d?.esquema!==3||d.modulo!=='cem'||d.estabelecimentoId!==t||typeof d.criadoEm!=='string'||!Number.isFinite(Date.parse(d.criadoEm)))throw erro();
 const e=montarCemDireto(d.entrada,{uid:d.atorUid,email:d.atorEmail,versao:d.versaoPolitica,ordem:d.ordem,anteriorId:d.anteriorId,criadoEm:d.criadoEm});
 if(canonFinanceiro(e)!==canonFinanceiro(d)||chave!=='cem_'+e.operacaoId||e.entrada.estabelecimentoId!==t)throw erro();
 return e.entrada;
}
