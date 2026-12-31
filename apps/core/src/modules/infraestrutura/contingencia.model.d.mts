export type EventoPrevia={ativa:boolean;motivo:string;quando:number};
export type EstadoPrevia={ativa:boolean;historico:EventoPrevia[]};
export const MOTIVO_MAX:number;
export const HISTORICO_MAX:number;
export function estadoInicialContingencia():EstadoPrevia;
export function normalizarMotivo(valor:unknown):string|null;
export function transicaoPrevia(estado:EstadoPrevia, dados:{previa:boolean;ativa:boolean;motivo:string;agora:number}):EstadoPrevia;
