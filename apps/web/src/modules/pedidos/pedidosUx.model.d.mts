import type {ResumoFilaPedido} from './pedidosFila.model.mjs';
export type AcaoPreviaPedido='aceitar'|'finalizar'|'cancelar';
export type PerfilPreviaPedido='atendimento'|'cozinha';
export type CancelamentoPrevia={motivo:string;comentario:string;perfil:PerfilPreviaPedido};
export const MOTIVOS_CANCELAMENTO:readonly string[];
export function motivosCancelamento(perfil:PerfilPreviaPedido):readonly string[];
export function cancelamentoValido(d?:CancelamentoPrevia):boolean;
export function criarPreviaPedidos(agora?:number):ResumoFilaPedido[];
export function simularAcaoPedido(lista:ResumoFilaPedido[],id:string,acao:AcaoPreviaPedido,cancelamento?:CancelamentoPrevia,agora?:number):ResumoFilaPedido[];
