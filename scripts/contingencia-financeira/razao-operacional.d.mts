export function abrirRazaoOperacional(args:{token:string;ident:{uid:string;email:string};versao:number;fetcher?:typeof fetch}):Promise<{
 head:{ordem:number;ultimoId:string};
 serverTime:string;
 pendentes:unknown[];
 consultar(modulo:string,entrada:object):Promise<unknown>;
 preparar(modulo:string,entrada:object):Promise<{resultado:unknown;efeitos:string|null;instante:string;repetida?:boolean;entrada:object}>;
 pagamentos(ids:string[]):Promise<Record<string,import('../../apps/web/src/modules/pedidos/pedidosFila.model.mjs').ResumoFilaPedido>>;
 fechar():Promise<void>;
}>;
