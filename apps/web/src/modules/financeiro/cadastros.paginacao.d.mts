export const CADASTROS_POR_PAGINA: 10;
export function paginarCadastros<T>(registros: readonly T[], pagina?: number, porPagina?: number): {
  atual: number; total: number; totalPaginas: number; inicio: number; fim: number; numeros: number[]; visiveis: T[];
};
