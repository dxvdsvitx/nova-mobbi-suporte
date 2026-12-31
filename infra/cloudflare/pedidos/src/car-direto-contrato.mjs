/** Admissão tipada de receitas manuais. O diário conserva a mesma sequência
 * das cobranças. O registro por receita não concede acesso ao razão CEM. */
import {validarCarManual} from './car-manual.mjs';
import {canonFinanceiro} from './recebimento-direto-contrato.mjs';
export const ACOES_CAR_DIRETO=Object.freeze(['criar','receber','solicitar-estorno','cancelar-solicitacao-estorno','estornar','liquidar-parcela','devolver-parcela']);
export const COLECAO_CAR_DIRETO='financeiroContingenciaCarReceitas';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const falha=()=>Error('Não foi possível confirmar a receita. Consulte novamente.');
export function montarCarDireto(p,{uid,email,versao,ordem,anteriorId,criadoEm}){
 validarCarManual(p);
 if(!ACOES_CAR_DIRETO.includes(p.acao)||!id(uid)||typeof email!=='string'||email!==email.toLowerCase()||! /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(email)||!Number.isSafeInteger(versao)||versao<2||!Number.isSafeInteger(ordem)||ordem<1||ordem>2147483647||!(ordem===1?anteriorId==='':id(anteriorId)))throw falha();
 return {esquema:3,estabelecimentoId:p.estabelecimentoId,atorUid:uid,atorEmail:email,versaoPolitica:versao,modulo:'car',acao:p.acao,operacaoId:p.operacaoId,entrada:p,estado:'provisoria',ordem,anteriorId,criadoEm};
}
export function lerCarDireto(chave,d,t){
 if(d?.esquema!==3||d.modulo!=='car'||d.estabelecimentoId!==t||typeof d.criadoEm!=='string'||!Number.isFinite(Date.parse(d.criadoEm)))throw falha();
 const e=montarCarDireto(d.entrada,{uid:d.atorUid,email:d.atorEmail,versao:d.versaoPolitica,ordem:d.ordem,anteriorId:d.anteriorId,criadoEm:d.criadoEm});
 if(canonFinanceiro(e)!==canonFinanceiro(d)||chave!=='car_'+e.operacaoId||e.entrada.estabelecimentoId!==t)throw falha();
 return e.entrada;
}
