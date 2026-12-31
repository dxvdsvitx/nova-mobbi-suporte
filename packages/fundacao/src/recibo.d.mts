export const ESQUEMA_RECIBO: 1;
export type Recibo = { esquema: 1; comandoId: string; atorUid: string; impressao: string; versao: number; dados?: unknown };
export function caminhoDoRecibo(tenantId: string, comandoId: string): string;
export function validarRecibo(doc: unknown): Recibo;
export function executarComRecibo(entrada: {
  ler: (caminho: string) => Promise<Recibo | null>;
  gravar: (caminho: string, doc: Recibo) => void;
  caminho: string;
  comando: unknown;
  id: string;
  impressao: string;
  aplicar: () => Promise<{ versao: number; dados?: unknown }> | { versao: number; dados?: unknown };
}): Promise<import('./resultado.d.mts').Resultado>;
