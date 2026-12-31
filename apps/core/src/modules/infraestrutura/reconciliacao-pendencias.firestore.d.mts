import type {Firestore} from 'firebase/firestore';
import type {Pendencia} from './reconciliacao-lote.model.mjs';
export function lerPendencias(db:Firestore,tenant?:string,cursor?:string,estado?:'pendente'|'divergente'):Promise<Pendencia[]>;
