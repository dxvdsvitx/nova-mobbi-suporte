/** 4.4A / V115 — contrato puro, ainda NÃO ligado a uma rota HTTP.
 * Reaproveita os limites de itens da V1. Dados recebidos são intenção,
 * nunca autorização, preço oficial, situação de pagamento ou prova de recebimento.
 */
import {FalhaPedido, validarSolicitacaoCriacao, intencaoCanonica} from './operacao.mjs';
import {PEDIDOS_MAX_TOTAL_CENTAVOS} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {METODOS_PAGAMENTO, METODOS_ONLINE, horarioValido} from '../../../../apps/web/src/modules/comanda/finalizacaoPedido.model.mjs';

import {fretePedidoValido,mesmoFrete,freteAvulso} from '../../../../apps/web/src/modules/delivery/frete-pedido.model.mjs';
export const VERSAO_CONTRATO_CRIACAO=2;
export const ROTA_CRIACAO_V2='/v2/pedidos/criar';
const OBJ=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const centavos=(v,min=0)=>Number.isSafeInteger(v)&&v>=min&&v<=PEDIDOS_MAX_TOTAL_CENTAVOS;
const falhar=()=>{throw new FalhaPedido(400,'Revise os dados do pedido.','pedido_invalido');};
function campos(v,permitidos,obrigatorios=permitidos){
  if(!OBJ(v)||Object.keys(v).some(k=>!permitidos.includes(k))||obrigatorios.some(k=>!Object.hasOwn(v,k)))falhar();
}
function texto(v,max,obrigatorio=false){
  if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(v))falhar();
  const t=v.trim();if(obrigatorio&&!t)falhar();return t;
}
const opcional=(v,max)=>v===undefined?'':texto(v,max);
const UFS=new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));

export function validarAtendimentoCriacaoV2(v){
  if(!OBJ(v))falhar();
  const comuns=['tipo','observacoesCozinha'];
  if(v.tipo==='local'){
    campos(v,[...comuns,'referencia'],['tipo']);
    return {tipo:'local',referencia:opcional(v.referencia,120),observacoesCozinha:opcional(v.observacoesCozinha,400)};
  }
  if(v.tipo==='retirada'){
    campos(v,[...comuns,'nomeCliente','previsao'],['tipo','nomeCliente']);
    const previsao=opcional(v.previsao,5);if(previsao&&!horarioValido(previsao))falhar();
    return {tipo:'retirada',nomeCliente:texto(v.nomeCliente,100,true),previsao,observacoesCozinha:opcional(v.observacoesCozinha,400)};
  }
  if(v.tipo==='entrega'){
    const obrigatorios=['tipo','nomeCliente','telefone','cep','endereco','numero','bairro','cidade','uf'];
    campos(v,[...obrigatorios,'complementoEndereco','observacoesCozinha','observacoesEntrega'],obrigatorios);
    if(typeof v.cep!=='string'||!/^\d{8}$/.test(v.cep)||typeof v.telefone!=='string'||!/^\d{10,11}$/.test(v.telefone)||!UFS.has(v.uf))falhar();
    return {tipo:'entrega',nomeCliente:texto(v.nomeCliente,100,true),telefone:v.telefone,cep:v.cep,
      endereco:texto(v.endereco,200,true),numero:texto(v.numero,15,true),bairro:texto(v.bairro,100,true),cidade:texto(v.cidade,100,true),uf:v.uf,
      complementoEndereco:opcional(v.complementoEndereco,120),observacoesCozinha:opcional(v.observacoesCozinha,400),observacoesEntrega:opcional(v.observacoesEntrega,300)};
  }
  falhar();
}

/** Nenhum estado financeiro é aceito do cliente. O troco é derivado, não enviado. */
export function validarIntencaoPagamentoV2(v,totalEsperado){
  if(!centavos(totalEsperado,1)||!OBJ(v))falhar();
  if(v.momento==='depois'){
    campos(v,['momento']);return {momento:'depois'};
  }
  campos(v,['momento','parcelas']);
  if(v.momento!=='antes'||!Array.isArray(v.parcelas)||v.parcelas.length<1||v.parcelas.length>2)falhar();
  const parcelas=v.parcelas.map(p=>{
    if(!OBJ(p)||!METODOS_PAGAMENTO.includes(p.metodo)||!centavos(p.valorCentavos,1))falhar();
    if(p.metodo==='dinheiro'){
      campos(p,['metodo','valorCentavos','recebidoInformadoCentavos']);
      if(!centavos(p.recebidoInformadoCentavos,p.valorCentavos))falhar();
      return {metodo:p.metodo,valorCentavos:p.valorCentavos,recebidoInformadoCentavos:p.recebidoInformadoCentavos};
    }
    campos(p,['metodo','valorCentavos']);return {metodo:p.metodo,valorCentavos:p.valorCentavos};
  });
  if(new Set(parcelas.map(p=>p.metodo)).size!==parcelas.length||parcelas.reduce((s,p)=>s+p.valorCentavos,0)!==totalEsperado)falhar();
  return {momento:'antes',parcelas};
}

export function validarSolicitacaoCriacaoV2(v){
  campos(v,['versaoContrato','estabelecimentoId','chaveIdempotencia','itens','conferencia','atendimento','pagamento']);
  if(v.versaoContrato!==VERSAO_CONTRATO_CRIACAO)falhar();
  const base=validarSolicitacaoCriacao({estabelecimentoId:v.estabelecimentoId,chaveIdempotencia:v.chaveIdempotencia,itens:v.itens});
  campos(v.conferencia,['totalEsperadoCentavos','unitariosEsperadosCentavos','frete'],['totalEsperadoCentavos','unitariosEsperadosCentavos']);
  const frete=v.conferencia.frete;
  if(frete!==undefined&&(!fretePedidoValido(frete)||v.atendimento?.tipo!=='entrega'))falhar();
  const {totalEsperadoCentavos,unitariosEsperadosCentavos}=v.conferencia;
  if(!centavos(totalEsperadoCentavos,1)||!Array.isArray(unitariosEsperadosCentavos)||unitariosEsperadosCentavos.length!==base.itens.length||
    !unitariosEsperadosCentavos.every(n=>centavos(n))||base.itens.reduce((s,l,i)=>s+l.quantidade*unitariosEsperadosCentavos[i],0)+(frete?.valorCentavos??0)!==totalEsperadoCentavos)falhar();
  return {versaoContrato:VERSAO_CONTRATO_CRIACAO,...base,conferencia:{totalEsperadoCentavos,unitariosEsperadosCentavos:[...unitariosEsperadosCentavos],...(frete?{frete:freteAvulso(frete)?{tipo:'avulso',revisao:frete.revisao,revisaoOrigem:frete.revisaoOrigem,valorCentavos:frete.valorCentavos,distanciaKm:null,tempoMin:frete.tempoMin,tempoMax:frete.tempoMax,autorUid:frete.autorUid}:{bairroId:frete.bairroId,revisao:frete.revisao,valorCentavos:frete.valorCentavos,distanciaKm:frete.distanciaKm,tempoMin:frete.tempoMin,tempoMax:frete.tempoMax}}:{})},
    atendimento:validarAtendimentoCriacaoV2(v.atendimento),pagamento:validarIntencaoPagamentoV2(v.pagamento,totalEsperadoCentavos)};
}

/** Hash futuro: inclui atendimento, intenção de pagamento e conferência, mas não a chave.
 * Canonicaliza seleções pelo algoritmo existente; a ordem das linhas e parcelas importa.
 * Não registrar o JSON canônico em logs (pode conter dados pessoais).
 */
export function intencaoCanonicaV2(v){
  const p=validarSolicitacaoCriacaoV2(v);
  const base=JSON.parse(intencaoCanonica({estabelecimentoId:p.estabelecimentoId,chaveIdempotencia:p.chaveIdempotencia,itens:p.itens}));
  return JSON.stringify({versaoContrato:p.versaoContrato,...base,conferencia:p.conferencia,atendimento:p.atendimento,pagamento:p.pagamento});
}

/** Chamar APENAS depois do recálculo pelo catálogo confiável, antes do commit.
 * A conferência não define preço: serve para impedir gravação de valores inesperados.
 */
export function conferirPrecosCriacaoV2(entrada,linhasCalculadas,freteAutorizado){
  const p=validarSolicitacaoCriacaoV2(entrada);
  if(!Array.isArray(linhasCalculadas)||linhasCalculadas.length!==p.itens.length||linhasCalculadas.some((l,i)=>!OBJ(l)||l.itemId!==p.itens[i].itemId||l.quantidade!==p.itens[i].quantidade||!centavos(l.unitarioCentavos)||!centavos(l.subtotalCentavos)||l.subtotalCentavos!==l.unitarioCentavos*l.quantidade))
    throw new FalhaPedido(503,'Não foi possível conferir o pedido calculado.','snapshot_invalido');
  if((p.conferencia.frete!==undefined||freteAutorizado!==undefined)&&!mesmoFrete(p.conferencia.frete,freteAutorizado))throw new FalhaPedido(409,'O frete mudou. Volte ao atendimento e recalcule.','frete_alterado');
  const total=linhasCalculadas.reduce((s,l)=>s+l.subtotalCentavos,0)+(freteAutorizado?.valorCentavos??0);
  if(!centavos(total,1)||total!==p.conferencia.totalEsperadoCentavos||linhasCalculadas.some((l,i)=>l.unitarioCentavos!==p.conferencia.unitariosEsperadosCentavos[i]))
    throw new FalhaPedido(409,'Os preços do Cardápio mudaram. Revise e confirme novamente.','preco_divergente');
  return total;
}

/** Snapshot de intenção, nunca liquidação. Confirmar pagamentos pertence à 4.6. */
export function projetarIntencaoPagamentoV2(entrada,totalCalculado){
  const p=validarSolicitacaoCriacaoV2(entrada);
  if(totalCalculado!==p.conferencia.totalEsperadoCentavos)throw new FalhaPedido(409,'Revise o total do pedido.','preco_divergente');
  if(p.pagamento.momento==='depois')return {situacao:'a_confirmar',momento:'depois'};
  return {situacao:'a_confirmar',momento:'antes',parcelas:p.pagamento.parcelas.map(parcela=>({
    ...parcela,trocoPrevistoCentavos:parcela.metodo==='dinheiro'?parcela.recebidoInformadoCentavos-parcela.valorCentavos:0,
    integracaoPendente:METODOS_ONLINE.includes(parcela.metodo)
  }))};
}
