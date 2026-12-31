export const CENTAVOS_MAX: number;
export function ehCentavos(valor: unknown, opcoes?: { negativo?: boolean }): boolean;
export function exigirCentavos(valor: unknown, opcoes?: { negativo?: boolean; campo?: string }): number;
export function somarCentavos(...valores: number[]): number;
export function subtrairCentavos(a: number, b: number): number;
export function multiplicarCentavos(valor: number, quantidade: number): number;
export function distribuirCentavos(total: number, partes: number): number[];
export function formatarCentavos(valor: number): string;
