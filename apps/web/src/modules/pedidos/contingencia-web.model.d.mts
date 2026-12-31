import type {ProjecaoContingencia} from './contingencia-web.firestore.mjs';
export function selecionarRota<T>(o:{ler:()=>Promise<ProjecaoContingencia>;normal:()=>Promise<T>;direta:(p:ProjecaoContingencia)=>Promise<T>}):Promise<T>;
export const CAMINHO_PROJECAO:string;
export function validarProjecao(d:unknown):{ativa:boolean;versao:number};
