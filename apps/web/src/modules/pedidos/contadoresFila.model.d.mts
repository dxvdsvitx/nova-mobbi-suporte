import type {SituacaoFilaPedido} from './pedidosFila.model.mjs';
import type {EstadoFila} from './filasSincronizadas.model.mjs';
export type Contadores3F={estabelecimentoId:string;esquema:1;escopo:'piloto-3cd';revisao:number;totais:Record<SituacaoFilaPedido,number>};
export const CAMINHO_CONTADORES_3F:'pedidosResumo/contadores';
export function normalizarContadores3F(tenant:string,d:unknown):Contadores3F|null;
export function transicionarContadores3F(tenant:string,d:unknown,anterior:SituacaoFilaPedido,proxima:SituacaoFilaPedido,contexto?:string|null):Contadores3F;
export function totalFilaConfirmado(fila:EstadoFila,total:unknown):number|null;
