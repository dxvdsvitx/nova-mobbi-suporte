import {lerCadastroDireto} from './cadastros-direto-contrato.mjs';
import {lerCemDireto} from './cem-direto-contrato.mjs';
import {lerCapDireto} from './cap-direto-contrato.mjs';
import {lerCarDireto} from './car-direto-contrato.mjs';
import {lerRecebimentoDireto,intencaoSequenciada,payloadRegistrado,instanteRegistrado} from './recebimento-direto-contrato.mjs';
import {validarRecebimentoContingencia,operarRecebimentoContingencia} from './recebimentos-contingencia.mjs';
/** Diário de intenções. Uma intenção NÃO comprova liquidação, saldo ou baixa.
 * Recuperação explícita, apenas após retorno ao modo padrão, pelo mesmo gestor.
 * Reutiliza validadores e operadores do razão canônico, sem reescrever o dinheiro.
 */
import {FalhaPedido} from './operacao.mjs';
import {validarCarManual,operarCarManual} from './car-manual.mjs';
import {validarContasPagar,operarContasPagar} from './contas-pagar.mjs';
import {validarCem,operarCem} from './contas-movimentacoes.mjs';
import {validarConciliacao,operarConciliacao} from './conciliacao-financeira.mjs';
import {validarCadastros,operarCadastros} from './cadastros-financeiros.mjs';
export const COLECAO_INTENCOES='financeiroContingenciaIntencoes';
export const COLECAO_CONTROLE='financeiroContingenciaControle';
export const COLECAO_RECIBOS='financeiroContingenciaRecibos';
export const ROTA_CONTINGENCIA_FINANCEIRA='/v2/financeiro/contingencia';
const defs=Object.freeze({
 pedido:{acoes:['receber','estornar'],validar:validarRecebimentoContingencia,operar:operarRecebimentoContingencia},
 car:{acoes:['criar','receber','solicitar-estorno','cancelar-solicitacao-estorno','estornar','liquidar-parcela','devolver-parcela'],validar:validarCarManual,operar:operarCarManual},
 cap:{acoes:['criar','baixar','editar','cancelar','reverter','gerar','previsao','encerrar'],validar:validarContasPagar,operar:operarContasPagar},
 cem:{acoes:['registrar','estornar'],validar:validarCem,operar:operarCem},
 cf:{acoes:['conferir'],validar:p=>validarConciliacao(p,null),operar:operarConciliacao},
 cadastros:{acoes:['criar','editar','status','excluir'],validar:validarCadastros,operar:operarCadastros}
});
export const ACOES_CONTINGENCIA_FINANCEIRA=Object.freeze(Object.fromEntries(Object.entries(defs).map(([k,v])=>[k,Object.freeze([...v.acoes])])));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const keys=(o,k)=>obj(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const exigir=(ok,m,status=409)=>{if(!ok)throw new FalhaPedido(status,m,'contingencia_financeira');};
const intVersao=v=>Number.isSafeInteger(v)&&v>=2&&v<=2147483647;
const canon=x=>Array.isArray(x)?`[${x.map(canon).join(',')}]`:obj(x)?`{${Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')}}`:JSON.stringify(x);
export function validarIntencaoFinanceira(modulo,entrada){
 const def=Object.hasOwn(defs,modulo)?defs[modulo]:null;
 exigir(def&&obj(entrada)&&def.acoes.includes(entrada.acao)&&id(entrada.operacaoId)&&entrada.operacaoId.length<=80,'Operação provisória não suportada.',400);
 def.validar(entrada);
 const payload=canon(entrada);
 exigir(typeof payload==='string'&&new TextEncoder().encode(payload).length<=30000,'Intenção excede o limite.',400);
 // Canonicalização não pode apagar campos nem números inválidos.
 exigir(canon(JSON.parse(payload))===payload,'Intenção inválida.',400);
 return {id:`${modulo}_${entrada.operacaoId}`,payload};
}
export const contextoRecebimento=p=>({caixaId:p.caixaContextoId,movimentoId:p.caixaMovimentoId,pedidoId:p.pedidoId,versaoPedido:p.versao,revisaoFinanceira:p.revisaoFinanceira});
export function montarIntencaoFinanceira(modulo,entrada,uid,versao,criadoEm){
 exigir(id(uid)&&intVersao(versao)&&id(entrada?.estabelecimentoId),'Sessão ou versão inválida.',400);
 const {id:chave,payload}=validarIntencaoFinanceira(modulo,entrada);
 return {id:chave,dados:{esquema:1,estabelecimentoId:entrada.estabelecimentoId,atorUid:uid,versaoPolitica:versao,modulo,acao:entrada.acao,operacaoId:entrada.operacaoId,payload,estado:'provisoria',criadoEm}};
}
export function lerIntencaoFinanceira(chave,d,t,uid){
 if(d?.esquema===3)return d.modulo==='car'?lerCarDireto(chave,d,t):d.modulo==='cap'?lerCapDireto(chave,d,t):d.modulo==='cem'?lerCemDireto(chave,d,t):d.modulo==='cadastros'?lerCadastroDireto(chave,d,t):lerRecebimentoDireto(chave,d,t);
 const extras=d?.esquema===2?['ordem','anteriorId','efeitos','instante',...(d.modulo==='pedido'?['contexto']:[])]:[];
 exigir(keys(d,['esquema','estabelecimentoId','atorUid','versaoPolitica','modulo','acao','operacaoId','payload','estado','criadoEm',...extras])&&[1,2].includes(d.esquema)&&d.estabelecimentoId===t&&d.atorUid===uid&&intVersao(d.versaoPolitica)&&d.estado==='provisoria'&&typeof d.payload==='string'&&d.payload.length<=30000&&typeof d.criadoEm==='string'&&Number.isFinite(Date.parse(d.criadoEm)),'Intenção inválida ou de outro operador.',403);
 if(d.esquema===2)exigir(Number.isSafeInteger(d.ordem)&&d.ordem>=1&&(d.ordem===1?d.anteriorId==='':id(d.anteriorId))&&/^[a-f0-9]{64}$/.test(d.efeitos)&&typeof d.instante==='string'&&Number.isFinite(Date.parse(d.instante))&&Math.abs(Date.parse(d.instante)-Date.parse(d.criadoEm))<=60000,'Registro financeiro inconsistente.',400);
 let p;try{p=JSON.parse(d.payload);}catch{exigir(false,'Intenção inválida.',400);}
 const v=validarIntencaoFinanceira(d.modulo,p);
 if(d.modulo==='pedido')exigir(d.esquema===2&&canon(d.contexto)===canon(contextoRecebimento(p)),'Vínculo de caixa inconsistente.',400);
 exigir(v.id===chave&&v.payload===d.payload&&p.estabelecimentoId===t&&p.operacaoId===d.operacaoId&&p.acao===d.acao,'Intenção divergente.',400);
 return p;
}
export function validarRecuperacaoFinanceira(p){
 exigir(keys(p,['estabelecimentoId','acao','intencaoId','versaoEsperada','confirmado'])&&id(p.estabelecimentoId)&&id(p.intencaoId)&&p.intencaoId.length<=100&&['aplicar','descartar'].includes(p.acao)&&intVersao(p.versaoEsperada)&&p.confirmado===true,'Conferência explícita obrigatória.',400);return p;
}
/** A confirmação grava recibo na MESMA transação dos efeitos canônicos.
 * O adaptador não emite recibo se o operador falhar ou a transação abortar. */
export async function recuperarIntencaoFinanceira(tx,ident,entrada,{uidResponsavel,agora=new Date(),adminCore=null}={}){
 const p=validarRecuperacaoFinanceira(entrada),t=p.estabelecimentoId,b=`estabelecimentos/${t}`;
 exigir(id(ident?.uid)&&ident.uid===uidResponsavel&&typeof ident.email==='string'&&ident.email===ident.email.toLowerCase(),'Somente o gestor autorizado pode conferir.',403);
 const ip=`${b}/${COLECAO_INTENCOES}/${p.intencaoId}`,rp=`${b}/${COLECAO_RECIBOS}/${p.intencaoId}`;
 const [v,e,plano,infra,d,recibo]=await tx.ler([`acessosWeb/${ident.uid}`,b,`planosWeb/${t}`,'infraestrutura/pedidosContingencia',ip,rp]);
 exigir(v?.uid===ident.uid&&v.email===ident.email&&v.estabelecimentoId===t&&v.ativo===true&&v.papel==='responsavel'&&v.revogado!==true&&v.gestaoWeb!==true&&e?.situacao==='ativo'&&['essencial','plus','pro'].includes(e.plano)&&plano?.estabelecimentoId===t&&plano.plano===e.plano,'Acesso negado.',403);
 if(adminCore){const [admin]=await tx.ler([`coreAdmins/${adminCore.uid}`]);exigir(id(adminCore.uid)&&admin?.role==='admin'&&admin.ativo===true,'Administrador não autorizado.',403);}
 const original=lerIntencaoFinanceira(p.intencaoId,d,t,ident.uid);
 exigir(infra?.ativa===false&&infra.versao===p.versaoEsperada&&p.versaoEsperada>d.versaoPolitica,'Retorne ao modo padrão e confirme a versão atual.',409);
 if(recibo){exigir(recibo.esquema===1&&recibo.estabelecimentoId===t&&recibo.atorUid===d.atorUid&&recibo.intencaoId===p.intencaoId&&recibo.payload===payloadRegistrado(d)&&recibo.estado===(p.acao==='aplicar'?'aplicada':'descartada'),'Intenção já conferida com outra decisão.');return {id:p.intencaoId,estado:recibo.estado,repetida:true};}
 if(intencaoSequenciada(d)){
  exigir(p.acao==='aplicar','Operação registrada não pode ser descartada sem revisão financeira.');
  const [head,aplicado]=await tx.ler([`${b}/${COLECAO_CONTROLE}/atual`,`${b}/${COLECAO_CONTROLE}/aplicado`]);
  exigir(head?.esquema===2&&Number.isSafeInteger(head.ordem)&&head.ordem>=d.ordem&&(!aplicado||aplicado.esquema===2)&&(aplicado?.ordem??0)===d.ordem-1&&(aplicado?.ultimoId??'')===d.anteriorId,'Conclua a operação anterior primeiro.');
  if(d.anteriorId){const [anterior,reciboAnterior]=await tx.ler([`${b}/${COLECAO_INTENCOES}/${d.anteriorId}`,`${b}/${COLECAO_RECIBOS}/${d.anteriorId}`]);exigir(intencaoSequenciada(anterior)&&anterior.ordem===d.ordem-1&&reciboAnterior?.estado==='aplicada'&&reciboAnterior.payload===payloadRegistrado(anterior),'Conclua a operação anterior primeiro.');}
 }
 const resultado={esquema:1,estabelecimentoId:t,atorUid:d.atorUid,intencaoId:p.intencaoId,versaoOrigem:d.versaoPolitica,versaoRetorno:infra.versao,modulo:d.modulo,acao:d.acao,payload:payloadRegistrado(d),estado:p.acao==='aplicar'?'aplicada':'descartada',...(adminCore?{conferidoPorCoreUid:adminCore.uid}:{})};
 tx.armarReciboContingenciaFinanceira(rp,resultado,d.esquema===2?d.efeitos:null);
 if(p.acao==='descartar'){await tx.finalizarReciboContingenciaFinanceira();return {id:p.intencaoId,estado:'descartada',repetida:false};}
 const autor=d.esquema===3?{uid:d.atorUid,email:d.atorEmail}:ident;
 const r=await defs[d.modulo].operar(tx,autor,original,{uidResponsavel,agora:intencaoSequenciada(d)?new Date(instanteRegistrado(d)):agora,admissaoDireta:d.esquema===3});
 // O operador só retorna sem commit para a mesma intenção já aplicada.
 if(r?.repetida===true){exigir(d.esquema===1,'Operação já existente sem recibo correspondente.');await tx.finalizarReciboContingenciaFinanceira();}
 exigir(tx.reciboContingenciaFinanceiraConfirmado(),'Operação não confirmada; consulte antes de repetir.',503);
 return {id:p.intencaoId,estado:'aplicada',repetida:r?.repetida===true};
}

export async function operarIntencaoFinanceiraLocal(tx,ident,modulo,entrada,agora,{uidResponsavel=ident.uid,admissaoDireta=false}={}){const validada=validarIntencaoFinanceira(modulo,entrada);return defs[modulo].operar(tx,ident,JSON.parse(validada.payload),{uidResponsavel,agora,admissaoDireta});}
