import type {ModoSomPedido,TipoSomPedido,PreferenciasSomPedidos} from './pedidosSom.model.mjs';
export function modoSomReal(tipo:TipoSomPedido,modo:ModoSomPedido):ModoSomPedido;
export function pendentesAceite(fila?:{carregando:boolean;erro:string;pedidos:unknown[];mais?:boolean}|null):number|null;
export function criarPoliticaToques():{atualizar:(dados:{ativo:boolean;pendentesNovos:number|null;evento:{tipo:TipoSomPedido;id:string}|null;eventos?:{tipo:TipoSomPedido;id:string}[];config:PreferenciasSomPedidos;novoTocando:boolean})=>{pararNovos:boolean;pararFinalizados:boolean;tocar:TipoSomPedido|null}};
