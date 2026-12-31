/** V126 — adaptador SDK compartilhado com a homologação. Somente chamadas explícitas. */
import {collection,doc,getDocFromServer,getDocsFromServer,limit,orderBy,query,runTransaction,serverTimestamp,startAfter} from 'firebase/firestore';
import {CAMINHO_CONTINGENCIA,LIMITE_HISTORICO_REAL,planejarControleReal,validarControleReal,HISTORICO_POR_PAGINA,validarCursorHistorico,paginarHistoricoReal} from './contingencia-real.model.mjs';
function decodificar(s){
  if(!s.exists())return null;
  const d=s.data();if(!validarControleReal(d))throw Error('Controle inválido.');return d;
}
export async function lerControle(db){return decodificar(await getDocFromServer(doc(db,CAMINHO_CONTINGENCIA)));}
export async function lerHistorico(db){
  const snaps=await getDocsFromServer(query(collection(db,`${CAMINHO_CONTINGENCIA}/eventos`),orderBy('versao','desc'),limit(LIMITE_HISTORICO_REAL)));
  return snaps.docs.map(s=>{const d=decodificar(s);if(!d||d.eventoId!==s.id)throw Error('Histórico inválido.');return d;});
}
// Separado da leitura legada de até 20, usada pelas homologações existentes.
export async function lerHistoricoPagina(db,antesDe){
  validarCursorHistorico(antesDe);
  const snaps=await getDocsFromServer(query(collection(db,`${CAMINHO_CONTINGENCIA}/eventos`),orderBy('versao','desc'),
    ...(antesDe===undefined?[]:[startAfter(antesDe)]),limit(HISTORICO_POR_PAGINA+1)));
  const registros=snaps.docs.map(s=>{const d=decodificar(s);if(!d||d.eventoId!==s.id)throw Error('Histórico inválido.');return d;});
  return paginarHistoricoReal(registros,antesDe);
}
export async function transacionarControle(db,atorUid,args,projetar=false){
  const ref=doc(db,CAMINHO_CONTINGENCIA),evento=doc(collection(ref,'eventos'));
  await runTransaction(db,async tx=>{
    const atual=decodificar(await tx.get(ref));
    const dados={...planejarControleReal(atual,{...args,atorUid,eventoId:evento.id},true),atualizadoEm:serverTimestamp()};
    tx.set(ref,dados);tx.set(evento,dados);
    if(projetar)tx.set(doc(db,'infraestruturaWeb/pedidosContingencia'),{ativa:dados.ativa,versao:dados.versao});
  },{maxAttempts:1});
}
