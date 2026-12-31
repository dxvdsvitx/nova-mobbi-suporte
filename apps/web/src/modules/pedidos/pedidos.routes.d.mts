export type AbaPedidos = 'novos' | 'confirmados' | 'finalizados' | 'cancelados';
export const PEDIDOS_HOME:string;
export const PEDIDOS_ABAS:ReadonlyArray<{key:AbaPedidos;situacao:import('./pedidos.model.mjs').SituacaoPedido;label:string;href:string}>;
export function resolverRotaPedidosWeb(path:string):AbaPedidos|null;
