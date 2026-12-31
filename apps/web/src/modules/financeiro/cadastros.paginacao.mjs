export const CADASTROS_POR_PAGINA = 10;
export function paginarCadastros(registros, pagina = 0, porPagina = CADASTROS_POR_PAGINA) {
  const tamanho = Number.isSafeInteger(porPagina) && porPagina > 0 ? porPagina : CADASTROS_POR_PAGINA;
  const total = registros.length;
  const totalPaginas = Math.max(1, Math.ceil(total / tamanho));
  const atual = Math.min(totalPaginas - 1, Math.max(0, Math.trunc(Number.isFinite(pagina) ? pagina : 0)));
  const inicio = atual * tamanho;
  const fim = Math.min(inicio + tamanho, total);
  const primeira = Math.max(0, Math.min(atual - 1, totalPaginas - 3));
  const numeros = Array.from({length: Math.min(totalPaginas, 3)}, (_, i) => primeira + i);
  return { atual, total, totalPaginas, inicio: total ? inicio + 1 : 0, fim, numeros, visiveis: registros.slice(inicio, fim) };
}
