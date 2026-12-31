import type {Firestore} from 'firebase/firestore';
import type {TentativaCaixa} from './caixa.model.mjs';
export type ProvaAtencaoCaixa={path:string;ordem:number;rev:number;versao:number};
export function prepararAtencaoCaixa(db:Firestore,t:string,uid:string,tentativa:TentativaCaixa&{revisaoEsperada?:number},modo:{ativa:boolean;versao:number},conferir?:()=>void):Promise<ProvaAtencaoCaixa|null>;
