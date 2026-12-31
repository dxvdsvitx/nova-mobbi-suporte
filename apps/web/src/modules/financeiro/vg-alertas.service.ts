import {doc,getDocFromServer,runTransaction,type Transaction} from 'firebase/firestore';
import {getWebFirestore} from '../../services/firebase-firestore';
import {deltaVencimentos,vencimentoCap,vencimentoCar,vencimentoImplicito,type DiasVencimentos} from './vg-alertas.model.mjs';
const erro=()=>Error('Dados de atenção financeira temporariamente indisponíveis. Atualize a consulta.');
const vg=(t:string,v:number,c:string,k:string)=>doc(getWebFirestore(),'estabelecimentos',t,'financeiroContingenciaVg',String(v),c,k);
export const refVencimentos=(t:string,v:number,k:string)=>vg(t,v,'vencimentos',k);
const prova=(t:string,v:number,p:any,h:number)=>vg(t,v,'provasCap',p.operacaoId+'_'+h);
const head=(t:string)=>doc(getWebFirestore(),'estabelecimentos',t,'financeiroContingenciaControle','atual');
const canon=(x:any):string=>Array.isArray(x)?'['+x.map(canon).join(',')+']':x&&typeof x==='object'?'{' + Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x);
function mapa(a:any,ordem:number):DiasVencimentos{if(a?.esquema!==1||!Number.isSafeInteger(a.ordem)||a.ordem>ordem||!a.dias||Object.keys(a.dias).length>4000)throw erro();return a.dias;}
export async function provaVencimentosCap(t:string,v:number,u:string,p:any,ordemBase:number,o:any,inicio:number,fim:number,serie?:{antes:any[];depois:any[]}){
 if(fim<inicio)return null;
 const pr=prova(t,v,p,ordemBase),vr=refVencimentos(t,v,'cap'),tipo=serie?'serie':'extra';
 for(let i=0;i<=fim-inicio+2;i++){
  const pronta=await runTransaction(getWebFirestore(),async tx=>{
   const [h,a,b]=await Promise.all([tx.get(head(t)),tx.get(pr),tx.get(vr)]);
   if((h.data()?.ordem??0)!==ordemBase)throw erro();
   const base={esquema:1,atorUid:u,ordemBase,solicitacao:p,inicio,fim,tipo};
   if(!a.exists()){tx.set(pr,{...base,contagem:inicio-1,dias:mapa(b.data(),ordemBase),data:''});return false;}
   const {contagem,dias,data,...cabeca}=a.data();
   if(canon(cabeca)!==canon(base)||!Number.isSafeInteger(contagem)||contagem<inicio-1||contagem>fim)throw erro();
   if(contagem===fim)return true;
   const n=contagem+1,antes=serie&&n<=o.materializadas?vencimentoCap(serie.antes[n-1]):null,depois=serie?vencimentoCap(serie.depois[n-1]):vencimentoImplicito(o,n);
   if(!depois)throw erro();tx.update(pr,{contagem:n,dias:deltaVencimentos(dias,antes,depois),data:depois.data});return false;
  },{maxAttempts:3});
  if(pronta)return pr;
 }
 throw erro();
}
export function gravarVencimentos(tx:Transaction,t:string,v:number,k:'cap'|'car',z:any,base:any,antes:any,provaDados?:any){
 const dias=mapa(base,z.intent.ordem-1);
 let d=dias;
 if(k==='car')d=deltaVencimentos(dias,vencimentoCar(antes),vencimentoCar(z.shadow.registro));
 else if(z.serieNova&&['gerar','previsao','encerrar'].includes(z.intent.acao)) {
  if(provaDados?.contagem!==provaDados?.fim||provaDados.ordemBase!==z.intent.ordem-1)throw erro();d=provaDados.dias;
 }else{
  if(provaDados){if(provaDados.contagem!==provaDados.fim||provaDados.ordemBase!==z.intent.ordem-1)throw erro();d=provaDados.dias;}
  d=deltaVencimentos(d,vencimentoCap(antes),vencimentoCap(z.shadow.obrigacao));
 }
 tx.set(refVencimentos(t,v,k),{esquema:1,ordem:z.intent.ordem,intencaoId:z.id,dias:d});
}
