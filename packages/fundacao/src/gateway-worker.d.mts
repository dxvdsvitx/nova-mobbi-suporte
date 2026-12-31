import type { Comando } from './comando.d.mts';
import type { Resultado } from './resultado.d.mts';
export type GatewayWorker = {
  nome: 'worker';
  executar(comando: Comando, contexto: { id: string; impressao: string }): Promise<Resultado>;
};
export function criarGatewayWorker(entrada: {
  endpoint: string;
  obterToken: () => Promise<string> | string;
  caminho?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): GatewayWorker;
