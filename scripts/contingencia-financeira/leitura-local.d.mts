export function consultarContingenciaFinanceiraLocal(p:{modulo:string;entrada:object;ident:{uid:string;email:string};token:string;versao:number}):Promise<{dados:Record<string,unknown>}>;
export function consultarModoFinanceiroServidor(p:{ident:{uid:string;email:string};token:string}):Promise<{ativa:boolean;versao:number}>;
