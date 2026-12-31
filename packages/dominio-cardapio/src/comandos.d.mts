export const TIPOS_CARDAPIO: Readonly<{
  CATEGORIA_CRIAR: 'cardapio.categoria.criar';
  CATEGORIA_EDITAR: 'cardapio.categoria.editar';
  CATEGORIA_EXCLUIR: 'cardapio.categoria.excluir';
  ITEM_SALVAR: 'cardapio.item.salvar';
  ITEM_DISPONIBILIDADE: 'cardapio.item.disponibilidade';
  ITEM_EXCLUIR: 'cardapio.item.excluir';
}>;
export type TipoCardapio = 'cardapio.categoria.criar' | 'cardapio.categoria.editar' | 'cardapio.categoria.excluir' | 'cardapio.item.salvar' | 'cardapio.item.disponibilidade' | 'cardapio.item.excluir';
export function validarParametrosCardapio(tipo: string, parametros: unknown): Record<string, unknown>;
export function planejarCardapio(tipo: string, parametros: Record<string, unknown>, estado?: Record<string, unknown>, opcoes?: { agora?: Date }): { dados: Record<string, unknown> | null; resultado: Record<string, unknown>; excluir?: boolean; grupos?: unknown[] };
