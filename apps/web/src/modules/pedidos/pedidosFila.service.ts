/** Piloto somente leitura: SDK autenticado, sem cache como confirmação ou escrita. */
import {doc,getDocsFromServer,onSnapshot,type DocumentData,type QueryDocumentSnapshot,type QuerySnapshot,type Unsubscribe} from 'firebase/firestore';
import {getWebFirestore} from '../../services/firebase-firestore';
import {type SituacaoFilaPedido} from './pedidosFila.model.mjs';
import {construirConsultaFila} from './pedidosFila.query.mjs';
import {CAMINHO_CONTADORES_3F,normalizarContadores3F,type Contadores3F} from './contadoresFila.model.mjs';
import type {OrigemFila} from './pedidosProjecao.model.mjs';
export type CursorFila=QueryDocumentSnapshot<DocumentData>;
// Diagnóstico local de chamadas do SDK, não é medidor de cobrança do Firestore.
const diagnostico={assinaturasIniciadas:0,assinaturasEncerradas:0,consultasPaginacao:0,snapshotsConfirmados:0,alteracoesRecebidas:0,assinaturasContadores:0,encerramentosContadores:0};
export function diagnosticoFila3CDB(){return import.meta.env.DEV?{...diagnostico}:null;}
export function observarFilaPedidos(estabelecimentoId:string,situacao:SituacaoFilaPedido,
  receber:(snapshot:QuerySnapshot<DocumentData>)=>void,falha:(erro:Error)=>void,origem:OrigemFila='pedidos',sessaoId?:string):Unsubscribe{
  const consulta=construirConsultaFila(getWebFirestore(),estabelecimentoId,situacao,undefined,origem,sessaoId);
  if(import.meta.env.DEV)diagnostico.assinaturasIniciadas++;
  const cancelar=onSnapshot(consulta,{includeMetadataChanges:true},snapshot=>{
    if(import.meta.env.DEV&&!snapshot.metadata.fromCache&&!snapshot.metadata.hasPendingWrites){diagnostico.snapshotsConfirmados++;diagnostico.alteracoesRecebidas+=snapshot.docChanges().length;}
    receber(snapshot);
  },falha);
  return ()=>{if(import.meta.env.DEV)diagnostico.assinaturasEncerradas++;cancelar();};
}
export async function paginaSeguintePedidos(estabelecimentoId:string,situacao:SituacaoFilaPedido,cursor:CursorFila,origem:OrigemFila='pedidos',sessaoId?:string){
  if(import.meta.env.DEV)diagnostico.consultasPaginacao++;
  return getDocsFromServer(construirConsultaFila(getWebFirestore(),estabelecimentoId,situacao,cursor,origem,sessaoId));
}

/** Uma assinatura de documento por escopo autorizado, somente com flag. */
export function observarContadores3F(tenant:string,receber:(r:Contadores3F|null)=>void):Unsubscribe{
  const ref=doc(getWebFirestore(),`estabelecimentos/${tenant}/${CAMINHO_CONTADORES_3F}`);
  if(import.meta.env.DEV)diagnostico.assinaturasContadores++;
  const stop=onSnapshot(ref,{includeMetadataChanges:true},s=>{if(!s.metadata.hasPendingWrites)receber(s.exists()&&!s.metadata.fromCache?normalizarContadores3F(tenant,s.data()):null);},()=>receber(null));
  return ()=>{if(import.meta.env.DEV)diagnostico.encerramentosContadores++;stop();};
}
