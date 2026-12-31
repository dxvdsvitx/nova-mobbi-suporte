export const COLECAO_EVENTOS_DELIVERY: string;
export function idEventoDelivery(tipo: string, corridaId: string): string;
export function materializarAvisoDelivery(tipo: string, corrida: Record<string, unknown>, estabelecimentoId: string, ticket?: string | number): { id: string; dados: Record<string, unknown> } | null;
export function normalizarAvisoDeliveryPersistido(tenant: string, id: string, d: Record<string, unknown>, dataMs: number): { id: string; corridaId: string; tipo: string; codigo: string; data: number; referencia: string; descricao: string } | null;
export function criarDetectorTempo(opcoes?: { agora?: () => number }): {
  atualizar: (entregas: unknown[]) => { eventos: { tipo: string; id: string; ticket: string; bairro: string; data: number }[]; pronto: boolean; proximoVencimento: number | null };
  limpar: () => void;
};
