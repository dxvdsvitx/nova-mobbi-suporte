/** V134 — consulta explícita e indexada; não busca a coleção de estabelecimentos. */
import {collection,collectionGroup,documentId,getDocsFromServer,limit,orderBy,query,startAfter,where} from 'firebase/firestore';
import {identificarPendencia,TAMANHO_PAGINA_PENDENCIAS} from './reconciliacao-lote.model.mjs';
export async function lerPendencias(db,tenant,cursor,estado='pendente'){
  if(!['pendente','divergente'].includes(estado))throw Error('Estado inválido.');
  if(tenant!==undefined&&(typeof tenant!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(tenant)))throw Error('Identificação inválida.');
  if(cursor!==undefined&&(typeof cursor!=='string'||!/^estabelecimentos\/[A-Za-z0-9_-]{1,128}\/pedidosContingencia\/p_[a-f0-9]{48}$/.test(cursor)||(tenant&&!cursor.startsWith(`estabelecimentos/${tenant}/pedidosContingencia/`))))throw Error('Cursor inválido.');
  const ref=tenant?collection(db,'estabelecimentos',tenant,'pedidosContingencia'):collectionGroup(db,'pedidosContingencia');
  const base=query(ref,where('estadoConciliacao','==',estado),orderBy(documentId()),limit(TAMANHO_PAGINA_PENDENCIAS));
  const s=await getDocsFromServer(cursor?query(base,startAfter(tenant?cursor.split('/').at(-1):cursor)):base);
  return s.docs.map(d=>identificarPendencia(d.ref.path,d.data(),estado));
}
