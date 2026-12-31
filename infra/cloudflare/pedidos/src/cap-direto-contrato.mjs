import {validarContasPagar} from './contas-pagar.mjs';
import {canonFinanceiro} from './recebimento-direto-contrato.mjs';
export const COLECAO_CAP_DIRETO='financeiroContingenciaCapObrigacoes';
export const COLECAO_CAP_SERIES='financeiroContingenciaCapSeries';
export const COLECAO_CAP_SERIE_PROVAS='financeiroContingenciaCapSerieProvas';
export const COLECAO_CAP_PROVAS='financeiroContingenciaCapProvas';
export const COLECAO_CAP_NFE='financeiroContingenciaCapNfe';
export const ACOES_CAP_DIRETO=Object.freeze(['criar','baixar','editar','cancelar','reverter','gerar','previsao','encerrar']);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const erro=()=>Error('Operação temporariamente indisponível. Atualize a consulta.');
export function validarCapDireto(p){
 validarContasPagar(p);
 if(!ACOES_CAP_DIRETO.includes(p.acao)||!id(p.origem)||!id(p.operacaoId))throw erro();
 if(p.acao==='criar'){
  const d=p.entrada;
  if(d.tipo==='despesa'&&(d.itens.length||d.desconto||d.documentoCompra)||d.tipo==='compra'&&d.repeticao==='mensal'||d.repeticao!=='mensal'&&d.fim)throw erro();
 }else if(!Number.isSafeInteger(p.revisao)||p.revisao<0)throw erro();
 return p;
}
export function montarCapDireto(p,{uid,email,versao,ordem,anteriorId,criadoEm}){
 validarCapDireto(p);
 if(typeof uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||typeof email!=='string'||email!==email.toLowerCase()||!/^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(email)||!Number.isSafeInteger(versao)||versao<2||!Number.isSafeInteger(ordem)||ordem<1||ordem>2147483647||!(ordem===1?anteriorId==='':typeof anteriorId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(anteriorId)))throw erro();
 return {esquema:3,estabelecimentoId:p.estabelecimentoId,atorUid:uid,atorEmail:email,versaoPolitica:versao,modulo:'cap',acao:p.acao,operacaoId:p.operacaoId,entrada:p,estado:'provisoria',ordem,anteriorId,criadoEm};
}
export function lerCapDireto(chave,d,t){
 if(d?.esquema!==3||d.modulo!=='cap'||d.estabelecimentoId!==t||typeof d.criadoEm!=='string'||!Number.isFinite(Date.parse(d.criadoEm)))throw erro();
 const e=montarCapDireto(d.entrada,{uid:d.atorUid,email:d.atorEmail,versao:d.versaoPolitica,ordem:d.ordem,anteriorId:d.anteriorId,criadoEm:d.criadoEm});
 if(canonFinanceiro(e)!==canonFinanceiro(d)||chave!=='cap_'+e.operacaoId||e.entrada.estabelecimentoId!==t)throw erro();
 return e.entrada;
}
