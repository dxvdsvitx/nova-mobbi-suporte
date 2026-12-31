/** Cancelamento definitivo da entrega pela Gestão de entregas:
 * integra pedido comercial e financeiro na mesma transação do Delivery.
 * Reaproveita o estado derivado existente — nada é movimentado aqui:
 *   pago (pagamento.situacao === 'confirmado') -> pedido cancelado gera
 *     Estorno pendente (situacao 'cancelado' + pagamento 'confirmado').
 *   não pago (pagamento.situacao === 'a_confirmar') -> pedido cancelado encerra
 *     a cobrança pendente (deixa de ser 'finalizado' + 'a_confirmar').
 * Preserva caixaSessaoId/numeroPedido, pagamento, itens e histórico. */
import {projetarPedido3B} from '../../../../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
import {CAMINHO_CONTADORES_3F,transicionarContadores3F} from '../../../../apps/web/src/modules/pedidos/contadoresFila.model.mjs';
import {CONTEXTO_CANCELAMENTO_ENTREGA,proximaSituacaoPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {FalhaPedido} from './operacao.mjs';
export const MOTIVO_CANCELAMENTO_ENTREGA='Imprevisto operacional da loja';
const idSessao=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
const conflito=(m='Pedido da entrega indisponível para cancelamento. Atualize a consulta.')=>new FalhaPedido(409,m,'cancelamento_entrega');
const canon=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?`[${v.map(canon).join(',')}]`:`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
/** Lê os documentos do pedido na transação atual (antes de qualquer escrita). */
export async function lerPedidoCancelamentoEntrega(tx,tenant,pedidoId,controle){
 const b='estabelecimentos/'+tenant;
 const [pedido,operacional,valores,contadores]=await tx.ler([b+'/pedidos/'+pedidoId,b+'/pedidosOperacionais/'+pedidoId,b+'/pedidosOperacionaisValores/'+pedidoId,b+'/'+CAMINHO_CONTADORES_3F]);
 if(!pedido||pedido.estabelecimentoId!==tenant||!idSessao(pedido.caixaSessaoId))throw conflito('Pedido da entrega indisponivel.');
 const [sessao]=await tx.ler([b+'/caixas/'+pedido.caixaSessaoId]);
 return {pedido,operacional,valores,contadores,origem:{controle,sessao}};
}
/** Valida e planeja o cancelamento do pedido vinculado à entrega cancelada.
 * Retorna patch, projeções, evento e resumo; não grava nada. */
export function planejarCancelamentoPedidoEntrega({tenant,pedidoId,pedido,operacional,valores,contadores,entregaCancelada,motivoEntrega,atorUid,perfil,origem}){
 if(!pedido||pedido.estabelecimentoId!==tenant)throw conflito('Pedido da entrega não encontrado.');
 if(pedido.situacao!=='finalizado')throw conflito('O pedido não está finalizado para cancelamento pela entrega.');
 if(pedido.atendimento?.tipo!=='entrega')throw conflito('Pedido não é de entrega.');
 if(pedido.versaoContrato!==2)throw conflito('Pedido fora do contrato de entrega.');
 if(!Number.isSafeInteger(pedido.versao)||pedido.versao<1)throw conflito();
 if(!entregaCancelada||entregaCancelada.status!=='cancelado')throw conflito('Entrega não cancelada.');
 if(!['cozinha','atendimento'].includes(perfil))throw conflito('Perfil inválido.');
 const comentario=String(motivoEntrega??'').trim();
 if(!comentario||comentario.length>300)throw new FalhaPedido(400,'Motivo do cancelamento inválido.','entrada_operacional');
 const proxima=proximaSituacaoPedido(pedido.situacao,'cancelar',CONTEXTO_CANCELAMENTO_ENTREGA);
 if(proxima!=='cancelado')throw conflito();
 let atual;try{atual=projetarPedido3B(tenant,pedidoId,pedido);}catch{throw conflito('Pedido inconsistente.');}
 if(canon(operacional)!==canon(atual.operacional)||canon(valores)!==canon(atual.valores))throw conflito('Projeção do pedido inconsistente.');
 const patch={situacao:'cancelado',versao:pedido.versao+1,motivoCancelamento:MOTIVO_CANCELAMENTO_ENTREGA,comentarioCancelamento:comentario};
 let proj;try{proj=projetarPedido3B(tenant,pedidoId,{...pedido,...patch});}catch{throw conflito('Pedido inconsistente.');}
 if(entregaCancelada.caixaId!==undefined&&entregaCancelada.caixaId!==pedido.caixaSessaoId)throw conflito('Entrega fora do caixa de origem.');
 const {resumo,origemFechada}=origem?planejarCaixaCancelamento({tenant,pedido,contadores,...origem}):{resumo:transicionarContadores3F(tenant,contadores,'finalizado','cancelado',CONTEXTO_CANCELAMENTO_ENTREGA),origemFechada:false};
 const evento={tipo:'operacao',acao:'cancelar',atorUid,perfil,versao:patch.versao,anterior:'finalizado',proxima:'cancelado',motivo:MOTIVO_CANCELAMENTO_ENTREGA,comentario};
 return {patch,projecoes:proj,evento,resumo,ajusteOrigem:origemFechada?{caixaSessaoId:pedido.caixaSessaoId,numeroPedido:pedido.numeroPedido,atorUid,versao:patch.versao}:null};
}
/** Decide o efeito no expediente sem usar o resumo de outro caixa. */
export function planejarCaixaCancelamento({tenant,pedido,controle,sessao,contadores}) {
 const sid=pedido.caixaSessaoId;
 if(!sid||sessao?.sessaoId!==sid||sessao.estabelecimentoId!==tenant||
    !Number.isSafeInteger(pedido.numeroPedido)||pedido.numeroPedido<1||
    !Number.isSafeInteger(sessao.ultimoNumeroPedido)||sessao.ultimoNumeroPedido<pedido.numeroPedido)throw conflito('Caixa de origem inconsistente.');
 if(sessao.situacao==='fechado'){
  if(!sessao.fechadoEm)throw conflito('Fechamento da origem inconsistente.');
  return {resumo:undefined,origemFechada:true};
 }
 if(sessao.situacao!=='aberto'||controle!==undefined&&(controle?.situacao!=='aberto'||controle.sessaoId!==sid||controle.versao!==sessao.versaoAbertura))throw conflito('Caixa de origem indisponivel.');
 return {resumo:transicionarContadores3F(tenant,contadores,'finalizado','cancelado',CONTEXTO_CANCELAMENTO_ENTREGA),origemFechada:false};
}
