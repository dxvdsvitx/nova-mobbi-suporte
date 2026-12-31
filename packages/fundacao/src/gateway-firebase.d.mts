import type { Comando } from './comando.d.mts';
import type { Resultado } from './resultado.d.mts';
export type GatewayFirebase = {
  nome: 'firebase';
  executar(comando: Comando, contexto: { id: string; impressao: string }): Promise<Resultado>;
};
export function criarGatewayFirebase(entrada: {
  executarTransacao: (comando: Comando, contexto: { id: string; impressao: string }) => Promise<Resultado>;
}): GatewayFirebase;
