import {validarCadastros} from './cadastros-financeiros.mjs';
import {canonFinanceiro} from './recebimento-direto-contrato.mjs';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const erro=()=>Error('Cadastro indisponível. Atualize a consulta.');
export function validarCadastroDireto(p){
 validarCadastros(p);
 if(!['criar','editar','status'].includes(p.acao)||!id(p.id)||!id(p.operacaoId)||!Number.isSafeInteger(p.revisao)||p.revisao>=2147483647)throw erro();
 return p;
}
export function montarCadastroDireto(p,{uid,email,versao,ordem,anteriorId,criadoEm}){
 validarCadastroDireto(p);
 if(typeof uid!=='string'||!uid||typeof email!=='string'||email!==email.toLowerCase()||!Number.isSafeInteger(versao)||versao<2||!Number.isSafeInteger(ordem)||ordem<1||ordem>2147483647||!(ordem===1?anteriorId==='':typeof anteriorId==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(anteriorId)))throw erro();
 return {esquema:3,estabelecimentoId:p.estabelecimentoId,atorUid:uid,atorEmail:email,versaoPolitica:versao,modulo:'cadastros',acao:p.acao,operacaoId:p.operacaoId,entrada:p,estado:'provisoria',ordem,anteriorId,criadoEm};
}
export function lerCadastroDireto(chave,d,t){
 if(d?.esquema!==3||d.estabelecimentoId!==t||typeof d.criadoEm!=='string'||!Number.isFinite(Date.parse(d.criadoEm)))throw erro();
 const e=montarCadastroDireto(d.entrada,{uid:d.atorUid,email:d.atorEmail,versao:d.versaoPolitica,ordem:d.ordem,anteriorId:d.anteriorId,criadoEm:d.criadoEm});
 if(chave!=='cadastros_'+e.operacaoId||e.estabelecimentoId!==t||canonFinanceiro(e)!==canonFinanceiro(d))throw erro();
 return e.entrada;
}
