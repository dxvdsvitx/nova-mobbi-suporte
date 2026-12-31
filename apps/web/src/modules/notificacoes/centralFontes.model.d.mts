export type FonteCentral = { id: string; secao: string; prefixo: string | null };
export const FONTES_CENTRAL: readonly FonteCentral[];
export function fonteDoAviso(id: string): string | null;
export function mesclarAvisos<T extends { id: string; data: number }>(listas: T[][], limite?: number): T[];
