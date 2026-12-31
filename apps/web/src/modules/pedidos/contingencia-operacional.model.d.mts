import type {ResumoFilaPedido} from './pedidosFila.model.mjs';
export function lerProjecaoIntegrada(id:string,d:unknown,tenant:string,particao:'operacional'|'financeira'):ResumoFilaPedido|null;
export function lerProjecaoFilaIntegrada(id:string,d:unknown,tenant:string,particao:'operacional'|'financeira'):ResumoFilaPedido|null;
export const ANCORA_CONTINGENCIA:string;
export function prepararCriacaoIntegrada(tx:unknown,args:unknown):Promise<any>;
export function prepararTransicaoIntegrada(args:unknown):any;
