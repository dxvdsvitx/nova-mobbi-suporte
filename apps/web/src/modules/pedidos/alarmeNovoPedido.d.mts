export type AlarmeNovoPedido = {
  preparar: () => void;
  sincronizar: (opcoes?: { pendentes?: number | null; permitido?: boolean }) => boolean;
  reiniciar: () => void;
  parar: () => void;
  tocarAgora: () => Promise<boolean>;
  estaTocando: () => boolean;
  deveTocar: () => boolean;
  desbloquear: () => Promise<void>;
};
export const ALARME_RETRY_MS: number;
export function criarAlarmeNovoPedido(opcoes?: Record<string, unknown>): AlarmeNovoPedido;
export function obterAlarmeNovoPedido(opcoes?: Record<string, unknown>): AlarmeNovoPedido;
export function prepararDesbloqueioAlarme(): void;

