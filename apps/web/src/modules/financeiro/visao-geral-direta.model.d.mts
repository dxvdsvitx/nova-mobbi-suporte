import type {PainelVisao} from './visao-geral.service';
export const VG_COLECAO:string;
export const VG_CAMPOS:string[];
export function intervaloVg(hoje:string):{inicio:string;fim:string};
export function deltaVg(z:any,e:any,contexto?:Record<string,any>):(Record<string,number>&{data:string})|null;
export function planejarVgDireta(tenant:string,versao:number,fontes:any,marca:any,opcoes?:{vencimentos?:boolean;atencao?:boolean}):{config:Record<string,any>;writes:{path:string;dados:Record<string,any>}[]};
export function painelVgDireto(args:Record<string,any>):PainelVisao;
