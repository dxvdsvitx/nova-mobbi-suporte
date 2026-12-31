import type { Comando } from './comando.d.mts';
import type { PoliticaModo, Transporte } from './modo.d.mts';
import type { Resultado } from './resultado.d.mts';
export const TRANSPORTES: Readonly<{ WORKER: 'worker'; FIREBASE: 'firebase' }>;
export type Gateway = { nome: Transporte; executar(comando: Comando, contexto: { id: string; impressao: string }): Promise<Resultado> };
export function selecionarGateway(politica: PoliticaModo, gateways: Partial<Record<Transporte, Gateway>>): Gateway | null;
export function executarComando(entrada: { comando: unknown; politica: unknown; gateways: Partial<Record<Transporte, Gateway>> }): Promise<Resultado>;
