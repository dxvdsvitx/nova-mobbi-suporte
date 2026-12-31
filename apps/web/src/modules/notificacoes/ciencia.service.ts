import {doc,onSnapshot,runTransaction,serverTimestamp} from 'firebase/firestore';
import {getWebFirestore} from '../../services/firebase-firestore';
import {normalizarCiencias,registrarCiencia,mesclarCiencias,type CienciasNotificacoes} from './ciencia.model.mjs';
const ref=(tenant:string,uid:string)=>doc(getWebFirestore(),'estabelecimentos',tenant,'notificacoesCiencia',uid);
/** Ciência individual unificada: estabelecimento + usuário + aviso.
 * Sobrevive a reload, troca de dispositivo, sessão e alternância de modo. */
export function observarCiencia(tenant:string,uid:string,receber:(c:CienciasNotificacoes|null)=>void,falha:(erro?:unknown)=>void){
 if(!tenant||!uid){receber({});return ()=>{};}
 return onSnapshot(ref(tenant,uid),{includeMetadataChanges:true},s=>{
  if(s.metadata.fromCache){receber(null);return;}
  if(s.metadata.hasPendingWrites)return;
  try{receber(normalizarCiencias(s.data()?.ciencias??{}));}catch(e){falha(e);}
 },erro=>falha(erro));
}
export async function marcarCiencia(tenant:string,uid:string,ids:string[],visiveis:string[],marcadores:Record<string,string>={}){
 return runTransaction(getWebFirestore(),async tx=>{
  const r=ref(tenant,uid),s=await tx.get(r);
  const anteriores=normalizarCiencias(s.data()?.ciencias??{});
  const agora=Date.now();
  const registradas=registrarCiencia(anteriores,ids,{agora,marcadores});
  const ciencias=mesclarCiencias(registradas,ids,visiveis,{agora});
  if(JSON.stringify(ciencias)!==JSON.stringify(anteriores))tx.set(r,{ciencias,atualizadoEm:serverTimestamp()});
  return ciencias;
 });
}