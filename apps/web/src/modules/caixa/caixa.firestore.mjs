/** V135 — adaptador online. Sem UI, polling, cron, fallback ou fila offline. */
import {collection,doc,getDocFromServer,getDocsFromServer,limit,orderBy,query,runTransaction,serverTimestamp,startAfter} from 'firebase/firestore';
import {caminhosCaixa,validarContextoCaixa,validarTentativaCaixa,validarControleCaixa,validarSessaoCaixa,planejarAberturaCaixa,planejarFechamentoCaixa} from './caixa.model.mjs';
export const LIMITE_HISTORICO_CAIXA=15;
const dados=s=>s.exists()?s.data():null;
export async function lerControleCaixa(db,tenant){return validarControleCaixa(dados(await getDocFromServer(doc(db,caminhosCaixa(tenant).controle))));}
export async function lerSessaoCaixa(db,tenant,sessaoId){const s=dados(await getDocFromServer(doc(db,caminhosCaixa(tenant,sessaoId).sessao)));return s===null?null:validarSessaoCaixa(s,tenant,sessaoId);}
export async function lerHistoricoCaixa(db,tenant,antesDe){
  if(antesDe!==undefined&&(!Number.isInteger(antesDe)||antesDe<1||antesDe>2147483647))throw Error('Cursor inválido.');
  const q=query(collection(db,caminhosCaixa(tenant).colecao),orderBy('versaoAbertura','desc'),...(antesDe===undefined?[]:[startAfter(antesDe)]),limit(LIMITE_HISTORICO_CAIXA));
  const snap=await getDocsFromServer(q),sessoes=snap.docs.map(s=>validarSessaoCaixa(s.data(),tenant,s.id));
  return {sessoes,proximoCursor:sessoes.length===LIMITE_HISTORICO_CAIXA?sessoes.at(-1).versaoAbertura:null};
}
async function transacionar(db,tenant,uid,tentativa,planejar,conferirSessao){
  validarContextoCaixa(tenant,uid);validarTentativaCaixa(tentativa);
  const paths=caminhosCaixa(tenant,tentativa.sessaoId),controle=doc(db,paths.controle),sessao=doc(db,paths.sessao);
  conferirSessao();
  return runTransaction(db,async tx=>{
    const c=dados(await tx.get(controle)),s=dados(await tx.get(sessao));
    conferirSessao();
    const p=planejar({tenant,uid,tentativa,controle:c,sessao:s,agora:serverTimestamp()});
    if(!p.repetido){tx.set(controle,p.controle);tx.set(sessao,p.sessao);}
    return {sessaoId:p.sessaoId,situacao:p.situacao,versao:p.versao,repetido:p.repetido};
  },{maxAttempts:1});
}
export function abrirCaixa(db,tenant,uid,tentativa,conferirSessao=()=>{}){return transacionar(db,tenant,uid,tentativa,planejarAberturaCaixa,conferirSessao);}
export function fecharCaixa(db,tenant,uid,tentativa,conferirSessao=()=>{}){return transacionar(db,tenant,uid,tentativa,planejarFechamentoCaixa,conferirSessao);}
