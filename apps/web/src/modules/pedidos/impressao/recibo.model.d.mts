import type {ResumoFilaPedido} from '../pedidosFila.model.mjs';
export type Via='cozinha'|'cliente';
export type ConfigImpressao={largura:58|80;tamanho:number;automatico:boolean;referencia:boolean;observacoes:boolean;atendimento:boolean};
export const CONFIG_IMPRESSAO:ConfigImpressao;
export function normalizarImpressao(v:unknown):ConfigImpressao;
export function podeImprimir(p:ResumoFilaPedido|null,via:Via,permissoes:{imprimir:boolean;valores:boolean}):boolean;
export function viaImpressaoPermitida(p:ResumoFilaPedido|null,perfil:'cozinha'|'atendimento',permissoes:{imprimir:boolean;valores:boolean}):Via|null;
export function montarRecibo(p:ResumoFilaPedido,via:Via,config:ConfigImpressao,detalhes?:unknown,nomeEstabelecimento?:string):unknown;
export function htmlRecibo(r:unknown,config:ConfigImpressao,logoData?:string,teste?:boolean):string;
