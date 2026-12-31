export const REFERENCIAS_3B:Readonly<Record<string,number>>;
export const COLECOES_3B:readonly ['pedidosOperacionais','pedidosOperacionaisValores'];
export type OrigemFila='pedidos'|'pedidosOperacionais'|'pedidosOperacionaisValores';
export function origemFilaColaborador(p:{ativo:boolean;tenant:string;piloto:string|undefined;consultar:boolean;valores:boolean}):Exclude<OrigemFila,'pedidos'>|null;
export function projetarPedido3B(tenant:string,id:string,doc:unknown):{operacional:unknown;valores:unknown};
