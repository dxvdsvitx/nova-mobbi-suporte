import type {ResumoFilaPedido} from '../pedidos/pedidosFila.model.mjs';
export function pagamentoEfetivoDireto(t:string,pid:string,f:Record<string,any>,s:Record<string,any>|null):{pedido:ResumoFilaPedido;pg:unknown;total:number};
export function prepararRecebimentoDireto(p:Record<string,any>):{id:string;intent:Record<string,any>;head:Record<string,any>;shadow:Record<string,any>;resultado:{id:string;revisaoFinanceira:number;repetida:boolean}};
export function conferirRepeticaoDireta(d:Record<string,any>,entrada:Record<string,any>,uid:string,email:string,t:string):{id:string;revisaoFinanceira:number;repetida:boolean};
