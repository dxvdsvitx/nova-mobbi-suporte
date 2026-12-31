import {gravarEfeitoDireto} from './cem-efeito-direto.service';
import {getAuth} from 'firebase/auth';
import {doc,getDocFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
import {getWebFirebaseApp,capLocal} from '../../services/firebase-auth';
import {getWebFirestore} from '../../services/firebase-firestore';
import {conferirRepeticaoDireta,pagamentoEfetivoDireto,prepararRecebimentoDireto} from './recebimento-direto.model.mjs';
import type {ResumoFilaPedido} from '../pedidos/pedidosFila.model.mjs';
const TENANT='0MDFf7OZb2iDZSBPABP5';
export function pagamentoDiretoCandidato(t:string,u:string){return !capLocal&&import.meta.env.DEV&&import.meta.env.VITE_MOBBI_FINANCEIRO_OPERACIONAL_CANDIDATO==='1'&&import.meta.env.VITE_MOBBI_CONTINGENCIA_FINANCEIRA_ATIVA==='1'&&import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID==='gestao-mobbi-v2'&&t===TENANT&&t===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT&&!!u&&window.isSecureContext;}
function sessao(t:string,u:string){const x=getAuth(getWebFirebaseApp()).currentUser;if(!pagamentoDiretoCandidato(t,u)||x?.uid!==u||!x.email||!navigator.onLine)throw Error('Sessão indisponível.');return {uid:u,email:x.email.toLowerCase()};}
const ref=(t:string,c:string,i:string)=>doc(getWebFirestore(),'estabelecimentos',t,c,i);
const pol=()=>doc(getWebFirestore(),'infraestruturaWeb','pedidosContingencia');
export async function modoPagamentoDireto(t:string,u:string){sessao(t,u);const p=(await getDocFromServer(pol())).data();sessao(t,u);if(typeof p?.ativa!=='boolean'||!Number.isSafeInteger(p.versao)||p.versao<1)throw Error('Não foi possível confirmar a disponibilidade.');return {ativa:p.ativa as boolean,versao:p.versao as number};}
export async function receberDireto(t:string,u:string,entrada:Record<string,any>):Promise<Response|null>{
 const ident=sessao(t,u),modo=await modoPagamentoDireto(t,u);if(!modo.ativa)return null;
 const pid=entrada.pedidoId;
 if(typeof pid!=='string'||!/^p_[a-f0-9]{48}$/.test(pid)||!['receber','estornar'].includes(entrada.acao)||entrada.revisaoFinanceira!==(entrada.acao==='receber'?0:1))throw Error('Operação inválida.');
 const id='pedido_'+pid+'_'+(entrada.revisaoFinanceira+1);
 const ir=ref(t,'financeiroContingenciaIntencoes',id),hr=ref(t,'financeiroContingenciaControle','atual'),fr=ref(t,'pedidosOperacionaisValores',pid),sr=ref(t,'financeiroContingenciaPagamentos',pid),cr=ref(t,'caixaControle','atual');
 const resultado=await runTransaction(getWebFirestore(),async tx=>{
  sessao(t,u);const [politica,anterior]=await Promise.all([tx.get(pol()),tx.get(ir)]);
  const atual=politica.data();if(atual?.ativa!==true||atual.versao!==modo.versao)throw Error('Dados atualizados. Consulte novamente.');
  if(anterior.exists())return conferirRepeticaoDireta(anterior.data(),entrada,u,ident.email,t);
  const [h,f,s,c,cfg,cf]=await Promise.all([tx.get(hr),tx.get(fr),tx.get(sr),tx.get(cr),tx.get(ref(t,'financeiroContingenciaCarConfig','atual')),tx.get(ref(t,'financeiroContingenciaCemConfig','atual'))]);sessao(t,u);
  if(!f.exists()||!c.exists())throw Error('Pedido indisponível.');
  const p=prepararRecebimentoDireto({tenant:t,...ident,modo,head:h.data()??null,entrada:{...entrada,estabelecimentoId:t},fonte:f.data(),shadow:s.data()??null,caixa:c.data(),criadoEm:serverTimestamp(),carIntegrado:cfg.data()?.esquema===2});
  const canonPedido=cf.data()?.esquema===1&&entrada.acao==='estornar'?(await tx.get(ref(t,'financeiroCarPedidos',pid))).data()??null:null;
  const hoje=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Rio_Branco',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  tx.set(ir,p.intent);tx.set(sr,p.shadow);tx.set(hr,p.head);await gravarEfeitoDireto(tx,t,p,{config:cf.data(),hoje,fontePedido:f.data(),canonPedido});return p.resultado;
 },{maxAttempts:3});
 sessao(t,u);window.dispatchEvent(new Event('mobbi:diario-financeiro-local'));return Response.json(resultado);
}
export async function pagamentosDiretos(t:string,u:string,ids:string[]):Promise<Record<string,ResumoFilaPedido>|null>{
 if(!(await modoPagamentoDireto(t,u)).ativa)return null;
 if(ids.length>100||ids.some(i=>!/^p_[a-f0-9]{48}$/.test(i)))throw Error('Consulta inválida.');
 const modo=await modoPagamentoDireto(t,u);
 const registros=await Promise.all(ids.map(async id=>{const [f,s]=await Promise.all([getDocFromServer(ref(t,'pedidosOperacionaisValores',id)),getDocFromServer(ref(t,'financeiroContingenciaPagamentos',id))]);if(!f.exists())return null;
  try{const r=pagamentoEfetivoDireto(t,id,f.data(),s.data()??null).pedido;return [id,r] as const;}catch{return null;}
 }));
 sessao(t,u);const depois=await modoPagamentoDireto(t,u);if(!depois.ativa||depois.versao!==modo.versao)throw Error('Dados atualizados. Consulte novamente.');
 return Object.fromEntries(registros.filter((x):x is NonNullable<typeof x>=>x!==null));
}
