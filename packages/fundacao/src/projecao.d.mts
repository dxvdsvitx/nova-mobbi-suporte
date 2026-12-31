export const ESQUEMA_PROJECAO: 1;
export type Proveniencia = 'worker' | 'firebase' | 'migracao';
export type Projecao = {
  esquema: 1;
  revisao: number;
  proveniencia: Proveniencia;
  atualizadoEm: number | { toMillis(): number };
};
export function validarProjecao(doc: unknown): Projecao;
export function projecaoVigente(projecao: Projecao, revisaoEsperada: number): boolean;
export function projecaoMaisNova(a: Projecao, b: Projecao): Projecao;
