/** Pedidos Etapa 1 — leitura piloto de documentos oficiais, sem gravações. */
import {collection,limit,orderBy,query,startAfter,where} from 'firebase/firestore';
import {idPedidosValido} from './pedidos.model.mjs';
import {PEDIDOS_FILA_PAGINA,PEDIDOS_FILA_SITUACOES} from './pedidosFila.model.mjs';
export function construirConsultaFila(db,estabelecimentoId,situacao,cursor,origem='pedidos',sessaoId){
  if(!idPedidosValido(estabelecimentoId)||!PEDIDOS_FILA_SITUACOES.includes(situacao))throw Error('Consulta de pedidos inválida.');
  if(!['pedidos','pedidosOperacionais','pedidosOperacionaisValores'].includes(origem))throw Error('Origem de fila inválida.');
  const ref=collection(db,'estabelecimentos',estabelecimentoId,origem);
  const campo=situacao==='novo'?'criadoEm':'atualizadoEm';
  if(cursor&&cursor.ref.parent.path!==ref.path)throw Error('Cursor fora do estabelecimento.');
  return query(ref,where('situacao','==',situacao),...(sessaoId?[where('caixaSessaoId','==',sessaoId)]:[]),orderBy(campo,'desc'),...(cursor?[startAfter(cursor)]:[]),limit(PEDIDOS_FILA_PAGINA+1));
}
