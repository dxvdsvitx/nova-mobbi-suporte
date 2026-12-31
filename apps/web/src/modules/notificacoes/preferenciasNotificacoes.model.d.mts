import type {TipoAviso,TipoAvisoFinanceiro,TipoAvisoDelivery,Destinatarios} from './catalogo.model.mjs';
import type {TipoSomPedido} from '../pedidos/pedidosSom.model.mjs';
import type {EventoPedido} from './eventosPedidos.model.mjs';
export type PreferenciasNotificacoes={visuais:TipoAviso[];toques:TipoSomPedido[];financeiro?:TipoAvisoFinanceiro[];delivery?:{visuais:readonly TipoAvisoDelivery[];toques:readonly TipoAvisoDelivery[]}};
export const TIPOS_VISUAIS:readonly TipoAviso[];
export const TIPOS_TOQUES:readonly TipoSomPedido[];
export function rotuloEvento(t:TipoAviso):string;
export function validarPreferenciasNotificacoes(v:unknown):PreferenciasNotificacoes;
export function preferenciasLegadas(d:Destinatarios):PreferenciasNotificacoes;
export function preferenciasEfetivas(acesso:boolean,config:PreferenciasNotificacoes|null,destinos:Destinatarios):PreferenciasNotificacoes;
export function preferenciasFinanceirasPadrao(opcoes?:{responsavel?:boolean;autorizado?:boolean}):TipoAvisoFinanceiro[];
export function aplicarPadroesFinanceiros(config:PreferenciasNotificacoes|null|undefined,opcoes?:{responsavel?:boolean;autorizado?:boolean}):PreferenciasNotificacoes|null|undefined;
export function avisosDaParticao(lista:EventoPedido[],operacional:boolean,atendimento:boolean):EventoPedido[];

export const TIPOS_FINANCEIROS:readonly TipoAvisoFinanceiro[];
export const TIPOS_FINANCEIROS_LEGADOS:readonly TipoAvisoFinanceiro[];
export const TIPOS_FINANCEIROS_NOVOS:readonly TipoAvisoFinanceiro[];

export const TIPOS_VISUAIS_DELIVERY:readonly TipoAvisoDelivery[];
export const TIPOS_TOQUES_DELIVERY:readonly TipoAvisoDelivery[];