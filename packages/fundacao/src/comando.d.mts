export const ESQUEMA_COMANDO: 1;
export const TAMANHO_MAX_PARAMETROS: 400000;
export type Comando = {
  esquema: 1;
  tenantId: string;
  atorUid: string;
  tipo: string;
  chaveIdempotencia: string;
  parametros: Record<string, unknown>;
  versaoEsperada: number;
  modoVersao: number;
};
export function serializarCanonico(valor: unknown, profundidade?: number): string;
export function normalizarParametros(valor: unknown): Record<string, unknown>;
export function validarComando(cmd: unknown): Comando;
export function idDoComando(cmd: unknown): Promise<string>;
export function impressaoDoComando(cmd: unknown): Promise<string>;
