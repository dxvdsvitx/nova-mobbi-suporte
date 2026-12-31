import type {Firestore} from 'firebase/firestore';
import type {RegistroV2,ComprovanteCriacao} from '../comanda/registroPedido.model.mjs';
import type {ResultadoConciliacao} from '../comanda/conciliacaoRegistro.model.mjs';
export type ProjecaoContingencia={ativa:boolean;versao:number};
export function lerProjecaoWeb(db:Firestore):Promise<ProjecaoContingencia>;
export function registrarProvisorio(db:Firestore,corpo:RegistroV2,uid:string,politica:ProjecaoContingencia,conferirSessao?:()=>void,indexarPendencia?:boolean,numeracaoAtiva?:boolean):Promise<ComprovanteCriacao>;
export function consultarProvisorio(db:Firestore,tenant:string,uid:string,chave:string,hash?:string):Promise<ResultadoConciliacao|null>;
export function consultarOficial(db:Firestore,tenant:string,uid:string,chave:string):Promise<ResultadoConciliacao|null>;
