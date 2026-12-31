import type {DocumentData,QueryDocumentSnapshot,QuerySnapshot,Unsubscribe} from 'firebase/firestore';
import type {ResumoFilaPedido,SituacaoFilaPedido} from './pedidosFila.model.mjs';
import type {CursorFila} from './pedidosFila.service';
import type {Contadores3F} from './contadoresFila.model.mjs';
export type EstadoFila={pedidos:ResumoFilaPedido[];carregando:boolean;erro:string;mais:boolean;cursor?:CursorFila;carregandoMais:boolean;totalConfirmado?:number|null};
export type EstadoFilas=Record<SituacaoFilaPedido,EstadoFila>;
export function estadoFilaNovo():EstadoFila;
export function estadoFilasNovo():EstadoFilas;
export function criarFilasSincronizadas(deps:{
 observar:(situacao:SituacaoFilaPedido,receber:(snapshot:QuerySnapshot<DocumentData>)=>void,falha:(erro:Error)=>void)=>Unsubscribe;
 paginaSeguinte:(situacao:SituacaoFilaPedido,cursor:CursorFila)=>Promise<QuerySnapshot<DocumentData>>;
 lerPagina:(docs:QueryDocumentSnapshot<DocumentData>[],situacao:SituacaoFilaPedido)=>Pick<EstadoFila,'pedidos'|'mais'|'cursor'>;
 mensagem:(erro:unknown)=>string;
 publicar:(filas:EstadoFilas)=>void;
 observarTotais?:(receber:(r:Contadores3F|null)=>void)=>Unsubscribe;
}):{parar:()=>void;carregarMais:(situacao:SituacaoFilaPedido,encontrar?:(p:ResumoFilaPedido)=>boolean)=>Promise<void>};
