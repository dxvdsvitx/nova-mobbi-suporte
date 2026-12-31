import type {TipoAviso,TipoAvisoFinanceiro,TipoAvisoDelivery} from './catalogo.model.mjs';
export type CorNotificacao='roxo'|'amarelo'|'verde'|'vermelho';
export type NomeIconeLucide='plus'|'clipboard-check'|'check'|'x'|'wallet'|'refresh-ccw'|'calendar-x'|'file-warning'|'bike'|'hourglass'|'timer'|'undo-2';
// Derivado do catálogo de domínio: novo tipo exige definição visual correspondente.
export type TipoVisualNotificacao=TipoAviso|TipoAvisoFinanceiro|TipoAvisoDelivery;
export type ElementoSvg={tag:'path';d:string}|{tag:'rect';width:number;height:number;x:number;y:number;rx?:number;ry?:number}|{tag:'circle';cx:number;cy:number;r:number}|{tag:'line';x1:number;x2:number;y1:number;y2:number};
export const PALETA_NOTIFICACOES:Readonly<Record<CorNotificacao,Readonly<{fundo:string;cor:string}>>>;
export const ICONES_LUCIDE:Readonly<Record<NomeIconeLucide,readonly ElementoSvg[]>>;
export const VISUAL_NOTIFICACOES:Readonly<Record<TipoVisualNotificacao,Readonly<{icone:NomeIconeLucide;cor:CorNotificacao}>>>;
export function visualDoTipo(tipo:string):Readonly<{icone:NomeIconeLucide;cor:CorNotificacao}>|null;
export function paletaDoTipo(tipo:string):Readonly<{fundo:string;cor:string}>|null;