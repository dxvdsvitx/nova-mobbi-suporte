export type EstadoFonte='carregando'|'disponivel'|'indisponivel'|'sem_autorizacao';
export const ESTADOS_FONTE:Readonly<{carregando:'carregando';disponivel:'disponivel';indisponivel:'indisponivel';semAutorizacao:'sem_autorizacao'}>;
export type FonteEstado = { estado: EstadoFonte; pronto: boolean; erro: string };
export type EstadoCentral<T = unknown> = {
  fontes: { pedidos: FonteEstado; financeiro: FonteEstado; delivery: FonteEstado };
  pronto: boolean;
  erro: string;
  avisos: T[];
};
export function combinarEstadoCentral<T = unknown>(entrada: {
  pedidos?: { pronto?: boolean; erro?: string; estado?: EstadoFonte; avisos?: T[] } | null;
  financeiro?: { pronto?: boolean; erro?: string; estado?: EstadoFonte; avisos?: T[] } | null;
  delivery?: T[] | { pronto?: boolean; erro?: string; estado?: EstadoFonte; avisos?: T[] } | null;
}): EstadoCentral<T>;