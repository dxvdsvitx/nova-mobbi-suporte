import type {Firestore,Query,DocumentData,QueryDocumentSnapshot} from 'firebase/firestore';
import type {SituacaoFilaPedido} from './pedidosFila.model.mjs';
import type {OrigemFila} from './pedidosProjecao.model.mjs';
export function construirConsultaFila(db:Firestore,estabelecimentoId:string,situacao:SituacaoFilaPedido,cursor?:QueryDocumentSnapshot<DocumentData>,origem?:OrigemFila,sessaoId?:string):Query<DocumentData>;
