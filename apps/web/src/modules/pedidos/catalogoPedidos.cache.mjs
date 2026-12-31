import { normalizarBusca } from '../cardapio/cardapio.model.mjs';

/** Cache VOLÁTIL, exclusivo da tela de Pedidos: não guarda catálogo em disco. */
export const CATALOGO_CACHE_TTL_MS = 90_000;
export const CATALOGO_CACHE_MAX_FILTROS = 8;
export const CATALOGO_CACHE_MAX_ITENS = 60;

export function chaveFiltroCatalogo(busca = '', categoriaId = '') {
  return JSON.stringify([String(categoriaId || ''), normalizarBusca(busca).slice(0, 120)]);
}

/**
 * A lista completa (cursor ausente) também pode responder a filtros mais
 * restritos SEM novas leituras. Nunca filtrar localmente páginas parciais como
 * se fossem o catálogo inteiro.
 *
 * A instância deve morar em useRef de um componente com key UID + tenant,
 * nunca em um singleton global compartilhado entre estabelecimentos.
 */
export function criarCacheCatalogo({ agora = () => Date.now(), ttlMs = CATALOGO_CACHE_TTL_MS,
  maxFiltros = CATALOGO_CACHE_MAX_FILTROS, maxItens = CATALOGO_CACHE_MAX_ITENS } = {}) {
  const entradas = new Map();
  const pendentes = new Map();
  function valido(chave) {
    const entrada = entradas.get(chave);
    if (!entrada) return null;
    if (entrada.expira <= agora()) { entradas.delete(chave); return null; }
    entradas.delete(chave);
    entradas.set(chave, entrada); // LRU: movimenta o filtro usado para o fim
    return entrada;
  }
  function ler(busca = '', categoriaId = '') {
    const termo = normalizarBusca(busca).slice(0, 120);
    const chave = chaveFiltroCatalogo(termo, categoriaId);
    const exato = valido(chave);
    if (exato) return { itens: [...exato.itens], proximo: exato.proximo, origem: 'exata' };
    // Só é completo quando há ausência CONFIRMADA do cursor seguinte.
    for (const categoriaFonte of [categoriaId, '']) {
      const fonte = valido(chaveFiltroCatalogo('', categoriaFonte));
      if (!fonte || fonte.proximo !== undefined) continue;
      const itens = fonte.itens.filter(item => (!categoriaId || item.categoriaId === categoriaId)
        && (!termo || typeof item.nomeBusca === 'string' && item.nomeBusca.startsWith(termo)));
      return { itens, proximo: undefined, origem: 'local' };
    }
    return null;
  }
  function guardar(busca, categoriaId, pagina) {
    if (!pagina || !Array.isArray(pagina.itens) || pagina.itens.length > maxItens) return false;
    const chave = chaveFiltroCatalogo(busca, categoriaId);
    entradas.delete(chave);
    entradas.set(chave, { itens: [...pagina.itens], proximo: pagina.proximo, expira: agora() + ttlMs });
    while (entradas.size > maxFiltros) entradas.delete(entradas.keys().next().value);
    return true;
  }
  /** Dedupe: A → B → A durante uma requisição aproveita a mesma Promise de A. */
  function consultar(busca, categoriaId, lerRemoto) {
    const chave = chaveFiltroCatalogo(busca, categoriaId);
    const existente = ler(busca, categoriaId);
    if (existente) return Promise.resolve(existente);
    const pendente = pendentes.get(chave);
    if (pendente) return pendente;
    const promessa = Promise.resolve().then(lerRemoto).then(pagina => {
      guardar(busca, categoriaId, pagina);
      return { itens: pagina.itens, proximo: pagina.proximo, origem: 'remota' };
    });
    pendentes.set(chave, promessa);
    // O finally é associado ao MESMO resultado consumido; não cria rejeição
    // solta no navegador quando uma consulta falha antes de ser aguardada.
    const concluida = promessa.finally(() => { if (pendentes.get(chave) === concluida) pendentes.delete(chave); });
    pendentes.set(chave, concluida);
    return concluida;
  }
  return { ler, guardar, consultar, tamanho: () => entradas.size };
}
