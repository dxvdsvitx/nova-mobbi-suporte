export const CF_COLECOES:{reg:string;aud:string;ctrl:string;cfg:string};
export function fontesCfDireto(ctx:Record<string,any>):Promise<any>;
export function consultarCfDireto(ctx:Record<string,any>,entrada:Record<string,any>,permissoes:string[]):Promise<any>;
export function prepararCfDireto(ctx:Record<string,any>):any;
export function repetirCfDireto(d:any,p:any,u:string,t:string,permissoes:string[]):any;
