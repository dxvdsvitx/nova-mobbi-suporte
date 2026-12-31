import type {ResumoFilaPedido} from './pedidosFila.model.mjs';
export type FiltroAtendimento='todos'|'local'|'retirada'|'entrega';
export function filtrarPedidosFila(pedidos:ResumoFilaPedido[],busca?:string,tipo?:FiltroAtendimento):ResumoFilaPedido[];

export function contadorAbaPedidos(situacao: string, ativa: string, previa: ReadonlyArray<{situacao:string}> | undefined, habilitada: boolean, fila: {carregando:boolean;erro:string;mais:boolean;pedidos:ReadonlyArray<unknown>;totalConfirmado?:number|null}, contagens?:Readonly<Partial<Record<string,number>>>): {texto:string;descricao:string};
