export function consultarContingenciaFinanceiraPiloto(p:{modulo:string;entrada:object;ident:{uid:string;email:string};token:string;versao:number}):Promise<{dados:Record<string,unknown>}>;
export function consultarModoFinanceiroPiloto(p:{ident:{uid:string;email:string};token:string}):Promise<{ativa:boolean;versao:number}>;
