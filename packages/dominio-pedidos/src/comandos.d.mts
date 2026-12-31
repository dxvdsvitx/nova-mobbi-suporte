export const TIPOS_PEDIDOS: Readonly<{ TRANSICAO: 'pedidos.transicao'; CRIAR: 'pedidos.criar' }>;
export type TipoPedidos = 'pedidos.transicao' | 'pedidos.criar';
export function validarParametrosPedidos(tipo: string, parametros: unknown): { pedidoId: string; versao: number; acao: string; motivo?: string; comentario?: string };
export function planejarPedidos(tipo: string, parametros: Record<string, unknown>, estado?: Record<string, unknown>, opcoes?: { tenant?: string; uid?: string; agora?: number }): { repetido: boolean; dados: Record<string, unknown> | null; resultado: Record<string, unknown> };
