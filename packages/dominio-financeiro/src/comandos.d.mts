export const TIPOS_FINANCEIRO: Readonly<{
  CADASTROS: 'financeiro.cadastros.salvar';
  CAR: 'financeiro.car.manual';
  CAP: 'financeiro.cap.obrigacao';
  CEM: 'financeiro.cem.movimento';
  CF: 'financeiro.cf.conferir';
  VG: 'financeiro.vg.consultar';
}>;
export type TipoFinanceiro = 'financeiro.cadastros.salvar' | 'financeiro.car.manual' | 'financeiro.cap.obrigacao' | 'financeiro.cem.movimento' | 'financeiro.cf.conferir' | 'financeiro.vg.consultar';
export function validarParametrosFinanceiro(tipo: string, parametros: unknown): Record<string, unknown>;
export function planejarFinanceiro(tipo: string, parametros: Record<string, unknown>, estado?: Record<string, unknown>, opcoes?: { tenant?: string; uid?: string; agora?: number; hoje?: string }): { repetido: boolean; dados: Record<string, unknown> | null; resultado: Record<string, unknown> };
