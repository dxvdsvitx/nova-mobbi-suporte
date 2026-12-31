export const TIPOS_CAIXA: Readonly<{ ABRIR: 'caixa.abrir'; FECHAR: 'caixa.fechar' }>;
export type TipoCaixa = 'caixa.abrir' | 'caixa.fechar';
export function validarParametrosCaixa(tipo: string, parametros: unknown): { sessaoId: string; versaoEsperada: number };
export function planejarCaixa(tipo: string, parametros: Record<string, unknown>, estado?: Record<string, unknown>, opcoes?: { tenant?: string; uid?: string; agora?: number }): { repetido: boolean; dados: Record<string, unknown> | null; resultado: Record<string, unknown> };
