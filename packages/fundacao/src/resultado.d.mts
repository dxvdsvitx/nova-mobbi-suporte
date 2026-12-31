export const CODIGOS: Readonly<{ OK: 'OK'; DUPLICADO: 'DUPLICADO'; CONFLITO: 'CONFLITO'; NEGADO: 'NEGADO'; INVALIDO: 'INVALIDO'; INDISPONIVEL: 'INDISPONIVEL' }>;
export type CodigoResultado = 'OK' | 'DUPLICADO' | 'CONFLITO' | 'NEGADO' | 'INVALIDO' | 'INDISPONIVEL';
export type ResultadoOk = { ok: true; codigo: 'OK' | 'DUPLICADO'; comandoId: string; versao: number; dados: unknown };
export type ResultadoErro = { ok: false; codigo: 'CONFLITO' | 'NEGADO' | 'INVALIDO' | 'INDISPONIVEL'; mensagem: string; comandoId: string | null };
export type Resultado = ResultadoOk | ResultadoErro;
export function resultadoOk(entrada: { comandoId: string; versao: number; dados?: unknown; duplicado?: boolean }): ResultadoOk;
export function resultadoErro(codigo: CodigoResultado, mensagem: string, comandoId?: string | null): ResultadoErro;
export function ehResultado(valor: unknown): valor is Resultado;
