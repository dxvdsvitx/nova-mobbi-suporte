import {vazioCadastros,salvarCadastro,alternarCadastro} from './cadastros.model.mjs';
import {montarCadastroDireto,validarCadastroDireto} from '../../../../../infra/cloudflare/pedidos/src/cadastros-direto-contrato.mjs';
import {projetarApoioFinanceiro} from '../../../../../infra/cloudflare/pedidos/src/financeiro-projecoes-escopo.mjs';
import {canonFinanceiro} from '../../../../../infra/cloudflare/pedidos/src/recebimento-direto-contrato.mjs';
export const SECOES_DIRETAS=Object.keys(vazioCadastros());
export const CAD_SHADOW='financeiroContingenciaCadastros';
export const CAD_PROVAS='financeiroContingenciaCadProvas';
const erro=()=>Error('Alteração temporariamente indisponível. Atualize a consulta.');
const exigir=x=>{if(!x)throw erro();};
const igual=(a,b)=>canonFinanceiro(a)===canonFinanceiro(b);
const auto=r=>r?.ativo===true&&['Dinheiro','Pix','Débito','Crédito'].includes(r.metodo)&&r.parcelasMin<=1&&r.parcelasMax>=1;
const formaCampos=['ativo','metodo','contaId','taxaBps','tarifaCentavos','prazoDias','tipoPrazo','parcelasMin','parcelasMax'];
export function cadastroEfetivo(t,s,canon,shadow,versao){
 const d=shadow?.versao===versao?shadow:canon;
 if(!d)return {esquema:1,estabelecimentoId:t,secao:s,revisao:0,registros:[]};
 exigir(d.esquema===1&&d.estabelecimentoId===t&&d.secao===s&&Number.isSafeInteger(d.revisao)&&d.revisao>=1&&Array.isArray(d.registros)&&d.registros.length<=200&&new Set(d.registros.map(r=>r.id)).size===d.registros.length);
 return {esquema:1,estabelecimentoId:t,secao:s,revisao:d.revisao,registros:d.registros};
}
export function listarCadastrosDireto(docs){return {base:Object.fromEntries(SECOES_DIRETAS.map(s=>[s,docs[s].registros])),revisoes:Object.fromEntries(SECOES_DIRETAS.map(s=>[s,docs[s].revisao]))};}
export function prepararCadastroDireto({tenant:t,uid,email,modo,head,entrada,docs,hoje,criadoEm,carIntegrado=true}){
 const p={...entrada,estabelecimentoId:t};validarCadastroDireto(p);exigir(modo.ativa===true);
 const {base,revisoes}=listarCadastrosDireto(docs),s=p.secao,indice=base[s].findIndex(r=>r.id===p.id),a=base[s][indice]??null;
 exigir(revisoes[s]===p.revisao&&(p.acao==='criar'?!a:!!a));
 const nova=p.acao==='status'?alternarCadastro(base,s,p.id):salvarCadastro(base,s,p.draft,p.id),r=nova[s].find(x=>x.id===p.id);
 // Os usos ainda não recuperados não aparecem em jaUtilizado. Proteger alterações
 // estruturais até a recuperação; nomes/contatos/status continuam operáveis.
 if(a&&s==='categorias')exigir(a.natureza===r.natureza&&a.paiId===r.paiId);
 if(a&&['pessoas','fornecedores'].includes(s)&&a.tipoPessoa)exigir(a.tipoPessoa===r.tipoPessoa);
 if(s==='contas'){
  exigir(r.dataReferencia<=hoje);
  if(a){exigir(['tipoConta','saldoInicialCentavos','dataReferencia'].every(k=>a[k]===r[k]));if(a.ativo&&!r.ativo)exigir(a.jaUtilizado===false&&a.saldoInicialCentavos===0&&!base['formas-de-pagamento'].some(f=>f.contaId===r.id));}
 }
 // As condições automáticas de pedidos são congeladas no ciclo. Permite
 // cadastros e condições que não alterem a fotografia usada por pedidos.
 if(carIntegrado&&s==='formas-de-pagamento'&&(auto(a)||auto(r)))exigir(a&&formaCampos.every(k=>a[k]===r[k]));
 const registros=base[s].filter(x=>x.id!==p.id).concat([r]);
 exigir(registros.length<=200&&new TextEncoder().encode(JSON.stringify(registros)).length<=500000);
 const ordem=(head?.ordem??0)+1,anteriorId=head?.ultimoId??'',id='cadastros_'+p.operacaoId;
 const intent=montarCadastroDireto(p,{uid,email,versao:modo.versao,ordem,anteriorId,criadoEm});
 const doc={esquema:1,estabelecimentoId:t,secao:s,revisao:p.revisao+1,registros};
 const shadow={...doc,versao:modo.versao,ordem,ultimaIntencaoId:id};
 const apoio=projetarApoioFinanceiro(t,s,doc).map(x=>({id:x.id,dados:{...x.dados,cadIntencaoId:id}}));
 const prova={esquema:1,estabelecimentoId:t,atorUid:uid,versao:modo.versao,ordemBase:ordem-1,solicitacao:p,anterior:a,posterior:r,indice,etapa:0,cursor:0,vinculo:false};
 const dep=s==='formas-de-pagamento'?'contas':s==='contas'?'formas-de-pagamento':null;
 const total=base[s].length+(dep?base[dep].length:0);
 return {id,intent,head:{esquema:2,ordem,ultimoId:id},shadow,apoio,prova,total,dep,base,resultado:{base:{...base,[s]:registros},revisoes:{...revisoes,[s]:doc.revisao},repetida:false},saldo:s==='contas'&&!a?{esquema:1,estabelecimentoId:t,contaId:p.id,ordem,ultimaIntencaoId:id,saldoCentavos:r.saldoInicialCentavos}:null};
}
export function passoCadastroDireto(z,a){
 const p=z.intent.entrada,r=z.prova.posterior,i=a.cursor,ls=z.base[p.secao],x=i<ls.length?ls[i]:z.base[z.dep][i-ls.length];
 const vinculo=a.vinculo||(p.secao==='categorias'&&i<ls.length&&r.paiId!==''&&x.id===r.paiId)||(p.secao==='formas-de-pagamento'&&i>=ls.length&&x.id===r.contaId);
 return {...a,cursor:i+1,vinculo};
}
export function repetirCadastroDireto(d,entrada,uid,email,t,docs){
 exigir(d?.esquema===3&&d.modulo==='cadastros'&&d.atorUid===uid&&d.atorEmail===email&&d.estabelecimentoId===t&&igual(d.entrada,{...entrada,estabelecimentoId:t}));return {...listarCadastrosDireto(docs),repetida:true};
}
