/** 3B: projeções de leitura; somente o servidor pode materializá-las. */
import {motivosCancelamento} from './pedidosUx.model.mjs';
import {normalizarResumoPedido,dataPedidoMs} from './pedidosFila.model.mjs';
export const REFERENCIAS_3B=Object.freeze({'20E687AC':2900,'DAF80BED':6990,'A5792C4F':6990,'8FB51512':5000});
export const COLECOES_3B=Object.freeze(['pedidosOperacionais','pedidosOperacionaisValores']);
export function origemFilaColaborador({ativo,tenant,piloto,consultar,valores}){
  return ativo&&tenant&&tenant===piloto&&consultar?(valores?'pedidosOperacionaisValores':'pedidosOperacionais'):null;
}
export function projetarPedido3B(tenant,id,doc){
  const r=normalizarResumoPedido(id,doc);
  if(!r||doc.estabelecimentoId!==tenant||doc.origem!=='atendimento'||!r.atendimento||!Number.isSafeInteger(doc.versao)||doc.versao<1||!Number.isFinite(dataPedidoMs(doc.criadoEm))||!Number.isFinite(dataPedidoMs(doc.atualizadoEm)))throw Error('Pedido canônico inconsistente.');
  const a=r.atendimento;
  const base={esquemaProjecao:1,origem:'local',estabelecimentoId:tenant,situacao:r.situacao,versao:r.versao,criadoEm:doc.criadoEm,atualizadoEm:doc.atualizadoEm,
    ...(r.numeroPedido===undefined?{}:{numeroPedido:r.numeroPedido,caixaSessaoId:r.caixaSessaoId}),
    atendimento:{tipo:a.tipo,referencia:a.referencia,previsao:a.previsao,observacoesCozinha:a.observacoesCozinha},
    itens:r.itens.map(i=>({nome:i.nome,quantidade:i.quantidade,variacao:i.variacao?{nome:i.variacao}:null,escolhas:i.escolhas.map(e=>({nome:e.nome,quantidade:e.quantidade}))}))};
  // Nenhum mapa bruto é propagado, inclusive itens, opções e atendimento.
  if(r.situacao==='cancelado'&&r.motivoCancelamento)base.motivoCancelamento=motivosCancelamento('cozinha').includes(r.motivoCancelamento)?r.motivoCancelamento:'Cancelado pelo atendimento';
  const valores={...base,...(r.situacao==='cancelado'&&r.motivoCancelamento?{motivoCancelamento:r.motivoCancelamento,comentarioCancelamento:r.comentarioCancelamento||''}:{}),totalCentavos:r.totalCentavos,...(r.frete?{frete:r.frete}:{}),pagamento:{situacao:r.pagamento,momento:r.momentoPagamento,parcelas:r.parcelas,...(r.revisaoFinanceira!==undefined?{revisaoFinanceira:r.revisaoFinanceira}:{})},
    itens:base.itens.map((i,n)=>({...i,unitarioCentavos:doc.itens[n].unitarioCentavos,subtotalCentavos:r.itens[n].subtotalCentavos}))};
  return {operacional:base,valores};
}
