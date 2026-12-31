import type {Firestore} from 'firebase/firestore';
import type {ControleReal,PaginaHistoricoReal} from './contingencia-real.model.mjs';
export type AlteracaoControle={versaoEsperada:number;ativa:boolean;motivo:string};
export function lerControle(db:Firestore):Promise<ControleReal|null>;
export function lerHistorico(db:Firestore):Promise<ControleReal[]>;
export function lerHistoricoPagina(db:Firestore,antesDe?:number):Promise<PaginaHistoricoReal>;
export function transacionarControle(db:Firestore,atorUid:string,args:AlteracaoControle,projetar?:boolean):Promise<void>;
