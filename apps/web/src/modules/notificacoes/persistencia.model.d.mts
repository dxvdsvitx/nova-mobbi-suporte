import type {EventoPedido,AvisoPedido} from './eventosPedidos.model.mjs';
export const LIMITE_HISTORICO:number;
export const LIMITE_LIDOS:number;
export const COLECAO_AVISOS:string;
export const COLECAO_LEITURAS:string;
export const COLECAO_NOVOS:string;
export const COLECAO_LEITURAS_NOVOS:string;
export function normalizarAvisoNovo3H2(id:string,d:unknown):EventoPedido;
export function normalizarAvisoPersistido(id:string,d:unknown):EventoPedido;
export function mesclarLeituras(anteriores:unknown,novas:string[],visiveis:string[]):string[];
export function aplicarLeituras(eventos:EventoPedido[],lidos:string[]):AvisoPedido[];
export function criarDetectorPersistido(tipoSom?:'novo'|'finalizado'):{limpar:()=>void;receber:(eventos:EventoPedido[])=>EventoPedido|null};

export function normalizarAvisoOperacional3H2B1(id:string,d:unknown):EventoPedido;
export function materializarAviso(id:string,projecao:unknown,evento:unknown):{id:string;dados:Record<string,unknown>}|null;
export function materializarAvisoOperacionalRefinado(id:string,projecao:unknown,evento:unknown):{id:string;dados:Record<string,unknown>};
