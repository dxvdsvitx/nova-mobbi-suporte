/** Paginação local: a API busca 15+1, mas a interface mostra UMA página de até 15.
 * Não pede novos documentos ao voltar para páginas já carregadas. */
export function recortarPaginaCatalogo(itens, pagina, tamanho = 15) {
  if (!Array.isArray(itens) || !Number.isInteger(pagina) || pagina < 0 ||
      !Number.isInteger(tamanho) || tamanho < 1) return [];
  return itens.slice(pagina * tamanho, (pagina + 1) * tamanho);
}

export function temPaginaSeguinte(itens, pagina, cursor, tamanho = 15) {
  if (!Array.isArray(itens) || !Number.isInteger(pagina) || pagina < 0 ||
      !Number.isInteger(tamanho) || tamanho < 1) return false;
  return itens.length > (pagina + 1) * tamanho || cursor !== undefined && cursor !== null;
}
