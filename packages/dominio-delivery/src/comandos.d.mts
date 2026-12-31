export const TIPOS_FRETES: Readonly<{ BAIRRO: 'delivery.fretes.bairro'; MAPEAR: 'delivery.fretes.mapear'; REAJUSTAR: 'delivery.fretes.reajustar'; RESOLVER_ORIGEM: 'delivery.fretes.resolver-origem' }>;
export type TipoFretes = 'delivery.fretes.bairro' | 'delivery.fretes.mapear' | 'delivery.fretes.reajustar' | 'delivery.fretes.resolver-origem';
export const TIPOS_DELIVERY: Readonly<{ CORRIDA: 'delivery.corrida.operar'; IMPRESSAO: 'delivery.impressao.consultar' }>;
export type TipoDelivery = 'delivery.corrida.operar' | 'delivery.impressao.consultar';
export function validarParametrosFretes(tipo: string, parametros: unknown): Record<string, unknown>;
export function planejarFretes(tipo: string, parametros: Record<string, unknown>, estado?: Record<string, unknown>, opcoes?: { ator?: { uid: string }; agora?: number; configuracoesAtivas?: boolean }): { dados: Record<string, unknown> | null; resultado: Record<string, unknown> };
export function validarParametrosDelivery(tipo: string, parametros: unknown): Record<string, unknown>;
export function planejarDelivery(tipo: string, parametros: Record<string, unknown>, estado?: Record<string, unknown>, opcoes?: { tenant?: string; uid?: string; agora?: number; ator?: { uid?: string; nome?: string } }): { repetido: boolean; dados: Record<string, unknown> | null; resultado: Record<string, unknown> };
