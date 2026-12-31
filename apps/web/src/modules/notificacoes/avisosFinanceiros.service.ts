import {collection,doc,query,where,orderBy,limit,onSnapshot,runTransaction,serverTimestamp} from 'firebase/firestore';
import {getWebFirestore} from '../../services/firebase-firestore';
import {avisoFinanceiro,CONSULTAS_FINANCEIRAS,JANELA_FINANCEIRA,mesclarLeiturasFinanceiras,type EventoFinanceiro} from './avisosFinanceiros.model.mjs';
import type {TipoAvisoFinanceiro} from './catalogo.model.mjs';
type FalhaFinanceira=(erro?:unknown,origem?:string)=>void;
function diagnosticar(origem:string,erro?:unknown){
 if(!import.meta.env.DEV)return;
 const codigo=erro&&typeof erro==='object'&&'code' in erro?String((erro as {code:unknown}).code):'';
 const mensagem=erro instanceof Error?erro.message:String(erro??'');
 console.warn('[Mobbi] Avisos financeiros: falha',{origem,codigo,mensagem});
}
export function observarPendencias(tenant:string,tipo:TipoAvisoFinanceiro,caixaAberto:string|null,receber:(v:EventoFinanceiro[]|null)=>void,falha:FalhaFinanceira){
 const c=CONSULTAS_FINANCEIRAS[tipo];if(!c){receber([]);return ()=>{};}const db=getWebFirestore();
 return onSnapshot(query(collection(db,'estabelecimentos',tenant,'pedidosOperacionaisValores'),where('esquemaProjecao','==',1),where('situacao','==',c.situacao),where('pagamento.situacao','==',c.pagamento),...(tipo==='recebimento_pendente'&&caixaAberto?[where('caixaSessaoId','!=',caixaAberto),orderBy('caixaSessaoId','asc')]:[]),orderBy('atualizadoEm','desc'),limit(JANELA_FINANCEIRA)),{includeMetadataChanges:true},s=>{
 if(s.metadata.fromCache||s.metadata.hasPendingWrites){receber(null);return;}
 const lista=s.docs.map(d=>avisoFinanceiro(tenant,d.id,d.data(),tipo));if(lista.some(a=>a===null)){diagnosticar('validacao:'+tipo);falha(null,'validacao:'+tipo);return;}receber(lista.filter((a):a is EventoFinanceiro=>a!==null));},erro=>{diagnosticar('consulta:'+tipo,erro);falha(erro,'consulta:'+tipo);});
}
const ref=(tenant:string,uid:string)=>doc(getWebFirestore(),'estabelecimentos',tenant,'notificacoesLeiturasFinanceiro',uid);
export function observarLeiturasFinanceiras(tenant:string,uid:string,receber:(ids:string[]|null)=>void,falha:FalhaFinanceira){return onSnapshot(ref(tenant,uid),{includeMetadataChanges:true},s=>{if(s.metadata.fromCache){receber(null);return;}if(s.metadata.hasPendingWrites)return;const ids=s.data()?.lidos??[];if(!Array.isArray(ids)||ids.length>200||ids.some(x=>typeof x!=='string')){diagnosticar('validacao:leituras');falha(null,'validacao:leituras');return;}receber(ids);},erro=>{diagnosticar('consulta:leituras',erro);falha(erro,'consulta:leituras');});}
export async function marcarLeiturasFinanceiras(tenant:string,uid:string,ids:string[],visiveis:string[]){return runTransaction(getWebFirestore(),async tx=>{const r=ref(tenant,uid),s=await tx.get(r),anteriores=s.data()?.lidos??[],lidos=mesclarLeiturasFinanceiras(anteriores,ids,visiveis);if(JSON.stringify(lidos)!==JSON.stringify(anteriores))tx.set(r,{lidos,atualizadoEm:serverTimestamp()});});}
