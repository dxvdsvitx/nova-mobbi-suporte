import type {Firestore} from 'firebase/firestore';
import type {ControleCaixa,SessaoCaixa,TentativaCaixa,ComprovanteCaixa} from './caixa.model.mjs';
export const LIMITE_HISTORICO_CAIXA:15;
export function lerControleCaixa(db:Firestore,tenant:string):Promise<ControleCaixa|null>;
export function lerSessaoCaixa(db:Firestore,tenant:string,sessaoId:string):Promise<SessaoCaixa|null>;
export function lerHistoricoCaixa(db:Firestore,tenant:string,antesDe?:number):Promise<{sessoes:SessaoCaixa[];proximoCursor:number|null}>;
export function abrirCaixa(db:Firestore,tenant:string,uid:string,tentativa:TentativaCaixa,conferirSessao?:()=>void):Promise<ComprovanteCaixa>;
export function fecharCaixa(db:Firestore,tenant:string,uid:string,tentativa:TentativaCaixa,conferirSessao?:()=>void):Promise<ComprovanteCaixa>;
