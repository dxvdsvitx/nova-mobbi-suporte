export type TipoSomPedido = 'novo'|'finalizado';
export type ModoSomPedido = 'uma-vez'|'repetir';
export type ConfigSomPedido = {ativo:boolean;modo:ModoSomPedido};
export type PreferenciasSomPedidos = Record<TipoSomPedido,ConfigSomPedido>;
export const SOM_PEDIDOS_PADRAO:Readonly<PreferenciasSomPedidos>;
export const SOM_PEDIDOS_ARQUIVOS:Readonly<Record<TipoSomPedido,string>>;
export function normalizarPreferenciasSom(valor:unknown):PreferenciasSomPedidos;
export function chavePreferenciasSom(usuarioId:string,estabelecimentoId:string):string|null;
export function tipoSomParaMudanca(evento?:{inicial?:boolean;adicionado?:boolean;anterior?:string|null;atual?:string}):TipoSomPedido|null;

export const ATRASO_REPETICAO_FINALIZADO_MS: number;
export function atrasoRepeticaoSom(tipo:TipoSomPedido,modo:ModoSomPedido):number|null;
