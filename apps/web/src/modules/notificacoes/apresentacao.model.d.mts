import type {SecaoNotificacao} from './catalogo.model.mjs';
import type {ResumoFilaPedido} from '../pedidos/pedidosFila.model.mjs';
export const LIMITE_SININHO:number;
export const AVISOS_POR_PAGINA:number;
export function avisosDaSecao<T extends {codigo:string}>(avisos:T[],secao?:SecaoNotificacao):T[];
export function paginarAvisos<T>(avisos:T[],pagina?:number):{itens:T[];pagina:number;totalPaginas:number;inicio:number;fim:number};
export function formatarDataAviso(data:number):string;
export function descreverPedidoAviso(p:ResumoFilaPedido,exibirValores?:boolean):string;
