export const CATALOGO_CACHE_TTL_MS: number;
export const CATALOGO_CACHE_MAX_FILTROS: number;
export const CATALOGO_CACHE_MAX_ITENS: number;
export function chaveFiltroCatalogo(busca?: string, categoriaId?: string): string;
export type PaginaCache<TItem, TCursor> = { itens: TItem[]; proximo?: TCursor };
export type CacheCatalogo<TItem, TCursor> = {
  ler(busca?: string, categoriaId?: string): (PaginaCache<TItem, TCursor> & { origem: 'exata' | 'local' }) | null;
  guardar(busca: string, categoriaId: string, pagina: PaginaCache<TItem, TCursor>): boolean;
  consultar(busca: string, categoriaId: string, lerRemoto: () => Promise<PaginaCache<TItem, TCursor>>): Promise<PaginaCache<TItem, TCursor> & { origem: 'exata' | 'local' | 'remota' }>;
  tamanho(): number;
};
export function criarCacheCatalogo<TItem = unknown, TCursor = unknown>(opcoes?: {
  agora?: () => number;
  ttlMs?: number;
  maxFiltros?: number;
  maxItens?: number;
}): CacheCatalogo<TItem, TCursor>;
