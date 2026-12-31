import {collection,doc,query,orderBy,where,limit,onSnapshot,runTransaction,serverTimestamp} from 'firebase/firestore';
import {getWebFirestore} from '../../services/firebase-firestore';
import {COLECAO_AVISOS,COLECAO_LEITURAS,LIMITE_HISTORICO,normalizarAvisoPersistido,normalizarAvisoOperacional3H2B1,COLECAO_NOVOS,COLECAO_LEITURAS_NOVOS,mesclarLeituras} from './persistencia.model.mjs';
import type {EventoPedido} from './eventosPedidos.model.mjs';
export function observarHistorico(tenant:string,uid:string,receber:(avisos:EventoPedido[]|null)=>void,ler:((ids:string[]|null)=>void)|null,falha:()=>void,novos=false,sessaoId?:string){
 const db=getWebFirestore();
 const a=onSnapshot(query(collection(db,'estabelecimentos',tenant,novos?COLECAO_NOVOS:COLECAO_AVISOS),...(sessaoId?[where('cicloVida.caixaSessaoId','==',sessaoId)]:[]),orderBy('criadoEm','desc'),limit(LIMITE_HISTORICO)),{includeMetadataChanges:true},s=>{
  if(s.metadata.hasPendingWrites)return;
  if(s.metadata.fromCache){receber(null);return;}
  try{receber(s.docs.map(d=>{const v=d.data();return (novos?normalizarAvisoOperacional3H2B1:normalizarAvisoPersistido)(d.id,{...v,data:v.criadoEm?.toMillis()});}));}catch{falha();}
 },falha);
 if(!ler)return ()=>{a();};
 const b=onSnapshot(doc(db,'estabelecimentos',tenant,novos?COLECAO_LEITURAS_NOVOS:COLECAO_LEITURAS,uid),{includeMetadataChanges:true},s=>{
  if(s.metadata.hasPendingWrites)return;
  if(s.metadata.fromCache){ler(null);return;}
  const ids=s.data()?.lidos??[];
  if(!Array.isArray(ids)||ids.length>200||ids.some(x=>typeof x!=='string')){falha();return;}
  ler(ids);
 },falha);
 return ()=>{a();b();};
}
/** Somente os avisos (sem leitura): a ciência individual vem de notificacoesCiencia. */
export function observarAvisosPedidos(tenant:string,uid:string,receber:(avisos:EventoPedido[]|null)=>void,falha:()=>void,novos=false,sessaoId?:string){
 return observarHistorico(tenant,uid,receber,null,falha,novos,sessaoId);
}
export async function marcarLeituras(tenant:string,uid:string,ids:string[],visiveis:string[],novos=false){
 const db=getWebFirestore(),ref=doc(db,'estabelecimentos',tenant,novos?COLECAO_LEITURAS_NOVOS:COLECAO_LEITURAS,uid);
 return runTransaction(db,async tx=>{const s=await tx.get(ref);const anteriores=s.data()?.lidos??[];
  const lidos=mesclarLeituras(anteriores,ids,visiveis);
  if(JSON.stringify(lidos)!==JSON.stringify(anteriores))tx.set(ref,{lidos,atualizadoEm:serverTimestamp()});
  return lidos;
 });
}
