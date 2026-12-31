import {cacheWeb,podeCacheWeb} from '../../services/cache-sessao';
import { collection, getDocsFromServer as getDocs, limit, query, startAfter, where } from 'firebase/firestore';
import { getWebFirestore } from '../../services/firebase-firestore';
import { listarItens, type CursorItem, type FiltrosItens, type Item } from '../cardapio/cardapio.service';
import { normalizarBusca, CARDAPIO_PAGINA } from '../cardapio/cardapio.model.mjs';
import { coletarPaginaCategoria } from './catalogoPedidos.model.mjs';

/**
 * Consulta EXCLUSIVA do seletor de Pedidos. Não altera o Cardápio homologado.
 * Categoria + orderBy(nomeBusca) depende de índice composto ainda NÃO publicado.
 * Com categoria, usa apenas índice automático de categoriaId e cursor por ID.
 * Se também houver texto, filtra o prefixo nos lotes lidos, até 3 lotes
 * de no máximo 16 docs por busca explícita. Carregar mais continua a busca.
 * Ordenação alfabética é local a cada página; não global nesta alternativa.
 * Sem cron, polling, leituras infinitas ou publicações de índice.
 */
export async function listarItensParaPedido(estabelecimentoId:string, filtros:FiltrosItens, cursor?:CursorItem):Promise<{itens:Item[];proximo?:CursorItem}> {
 if (!filtros.categoriaId) return listarItens(estabelecimentoId,filtros,cursor);
 return (cacheWeb.consultar('cardapio-itens',[estabelecimentoId,"pedido",filtros.busca,filtros.tipo,filtros.categoriaId,cursor?.id??null],async()=>{
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(estabelecimentoId) || !/^[A-Za-z0-9_-]{1,128}$/.test(filtros.categoriaId))
    throw new Error('Estabelecimento ou categoria inválidos.');
  const termo=normalizarBusca(filtros.busca).slice(0,120);
  const colecao=collection(getWebFirestore(),'estabelecimentos',estabelecimentoId,'cardapioItens');
  return coletarPaginaCategoria<Item,CursorItem>(async(posicao,limiteBusca)=>{
    const resposta=await getDocs(query(colecao,where('categoriaId','==',filtros.categoriaId),
      ...(posicao?[startAfter(posicao)]:[]),limit(limiteBusca)));
    return resposta.docs.map(d=>({valor:{id:d.id,...d.data()} as Item,cursor:d}));
  },termo,cursor,CARDAPIO_PAGINA,termo?3:1);
},{ttl:30_000,permitido:podeCacheWeb(estabelecimentoId)}));
}
