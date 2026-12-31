export type AcaoPreferencia='aceitar'|'finalizar'|'cancelar'|'cobrar';
export const ACOES_PREFERENCIAS:readonly [AcaoPreferencia,string][];
export function validarOcultas(v:unknown):AcaoPreferencia[];
export function mostrarAcao(papel:string,concedida:boolean,ocultas:readonly AcaoPreferencia[]|null,acao:AcaoPreferencia):boolean;
