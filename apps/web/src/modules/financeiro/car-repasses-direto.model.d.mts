export const COLECAO_REPASSES_DIRETOS:string;
export function planoEfetivoRepasse(p:Record<string,any>):{revisao:number;parcelas:Record<string,any>[]} | null;
export function prepararRepasseDireto(p:Record<string,any>):{id:string,intent:Record<string,any>,head:Record<string,any>,shadow:Record<string,any>,resultado:{id:string,revisao:number,estado:string,repetida:boolean}};
export function repetirRepasseDireto(d:Record<string,any>,entrada:Record<string,any>,uid:string,email:string,t:string):{id:string,revisao:number,estado:string,repetida:boolean};
