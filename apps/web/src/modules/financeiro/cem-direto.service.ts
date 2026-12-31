import {getAuth} from 'firebase/auth';
import {collection,doc,getDocFromServer,getDocsFromServer,limit,orderBy,query,runTransaction,serverTimestamp,where} from 'firebase/firestore';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {getWebFirestore} from '../../services/firebase-firestore';
import {modoPagamentoDireto,pagamentoDiretoCandidato} from './recebimento-direto.service';
import {prepararCemDireto,repetirCemDireto,deltaHistoricoCem} from './cem-direto.model.mjs';
import {consultarCemDireto,contasCemDireto} from './cem-direto-leitura.mjs';
import {gravarEfeitoDireto} from './cem-efeito-direto.service';
const canon=(x:any):string=>Array.isArray(x)?'['+x.map(canon).join(',')+']':x&&typeof x==='object'?'{' + Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x);
const erro=()=>Error('Operação temporariamente indisponível. Atualize a consulta.');
const ref=(t:string,c:string,i:string)=>doc(getWebFirestore(),'estabelecimentos',t,c,i);
const pol=()=>doc(getWebFirestore(),'infraestruturaWeb','pedidosContingencia');
const hoje=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Rio_Branco',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export async function transporteCemDireto(t:string,u:string,entrada:Record<string,any>):Promise<Response|null>{
 if(!pagamentoDiretoCandidato(t,u))return null;
 const sessao=()=>{const x=getAuth(getWebFirebaseApp()).currentUser;if(!pagamentoDiretoCandidato(t,u)||x?.uid!==u||!x.email||!navigator.onLine)throw erro();return {uid:u,email:x.email.toLowerCase()};};
 const ident=sessao(),modo=await modoPagamentoDireto(t,u);if(!modo.ativa)return null;
 const db=getWebFirestore(),ler=async(c:string,i:string)=>(await getDocFromServer(ref(t,c,i))).data()??null;
 const cfg=await ler('financeiroContingenciaCemConfig','atual');if(cfg?.esquema!==1)throw erro();
 if(['resumo','pagina'].includes(entrada.acao)){
  const estado=async()=>{sessao();const [m,c,h,a,cap,cem]=await Promise.all([modoPagamentoDireto(t,u),ler('financeiroContingenciaCemConfig','atual'),ler('financeiroContingenciaControle','atual'),ler('financeiroContingenciaControle','aplicado'),ler('financeiroPagarControle','atual'),ler('financeiroCemControle','atual')]);return {ativa:m.ativa,config:c?.esquema??0,versao:m.versao,ordem:h?.ordem??0,aplicado:a?.ordem??0,capRev:cap?.revisao??0,cemRev:cem?.revisao??0};};
  const listarEfeitos=async(n:number,l:number)=>(await getDocsFromServer(query(collection(db,'estabelecimentos',t,'financeiroContingenciaCemEfeitos'),where('ordem','>',n),orderBy('ordem'),limit(l)))).docs.map(d=>({id:d.id,dados:d.data()}));
  const r=await consultarCemDireto({tenant:t,entrada,ler,listarEfeitos,estado,hoje:hoje()});sessao();return Response.json(r);
 }
 if(!['registrar','estornar'].includes(entrada.acao)||!/^[A-Za-z0-9_-]{1,80}$/.test(entrada.operacaoId))throw erro();
 const ir=ref(t,'financeiroContingenciaIntencoes','cem_'+entrada.operacaoId),hr=ref(t,'financeiroContingenciaControle','atual');
 // Saldo na data da transferência: fotografia auditada da última recuperação
 // mais todos os efeitos autenticados até a cabeça atual, em ordem inversa.
 const retro=entrada.acao==='registrar'&&entrada.dados?.tipo==='transferencia'&&entrada.dados.data!==hoje();
 let saldoHistorico:number|undefined,ordemRetro:number|undefined;
 if(retro){
  const p=structuredClone({...entrada,estabelecimentoId:t}) as Record<string,any>;
  p.dados.descricao=p.dados.descricao.trim();p.dados.valor=p.dados.valor.trim();
  if(cfg.historico!==true||cfg.versaoHistorico!==modo.versao||p.dados.data>hoje()||!/^\d{4}-\d{2}-\d{2}$/.test(p.dados.data)||!/^[A-Za-z0-9_-]{1,80}$/.test(p.dados.contaId))throw erro();
  const anterior=await getDocFromServer(ir);if(anterior.exists())return Response.json(repetirCemDireto(anterior.data(),entrada,u,ident.email,t));
  const h=await ler('financeiroContingenciaControle','atual'),ordem=h?.ordem??0,ultimo=h?.ultimoId??'';
  if(!Number.isSafeInteger(ordem)||ordem<cfg.ordemBase||ordem-cfg.ordemBase>2000)throw erro();
  ordemRetro=ordem;
  const dia=p.dados.data<=cfg.diaBase?p.dados.data:cfg.diaBase;
  const f=await ler('financeiroContingenciaCemHistorico',modo.versao+'_'+dia.slice(0,7)),saldo=f?.saldos?.[p.dados.contaId]?.[dia];
  if(f?.versao!==modo.versao||f?.ordemBase!==cfg.ordemBase||!Number.isSafeInteger(saldo))throw erro();
  const pr=ref(t,'financeiroContingenciaCemRetroProvas',entrada.operacaoId+'_'+ordem);
  const base={esquema:1,estabelecimentoId:t,atorUid:u,versao:modo.versao,solicitacao:p,ordemBase:ordem};
  for(let j=0;j<=ordem-cfg.ordemBase+2;j++){
   const r=await runTransaction(db,async tx=>{
    const [m,i,h,a]=await Promise.all([tx.get(pol()),tx.get(ir),tx.get(hr),tx.get(pr)]);sessao();
    if(i.exists())return {repetida:i.data()};
    if(m.data()?.ativa!==true||m.data()?.versao!==modo.versao||(h.data()?.ordem??0)!==ordem)throw erro();
    if(!a.exists()){tx.set(pr,{...base,cursorOrdem:ordem,cursorId:ultimo,saldo});return null;}
    const {cursorOrdem,cursorId,saldo:atual,...cabeca}=a.data();
    if(canon(cabeca)!==canon(base)||!Number.isSafeInteger(cursorOrdem)||cursorOrdem<cfg.ordemBase||cursorOrdem>ordem||!Number.isSafeInteger(atual))throw erro();
    if(cursorOrdem===cfg.ordemBase){if(cursorId!==cfg.ultimoIdBase)throw erro();return {saldo:atual};}
    const e=(await tx.get(ref(t,'financeiroContingenciaCemEfeitos',cursorId))).data();
    if(!e||e.ordem!==cursorOrdem||e.intencaoId!==cursorId||typeof e.anteriorId!=='string')throw erro();
    const novo=atual+deltaHistoricoCem(e,p.dados.contaId,p.dados.data);if(!Number.isSafeInteger(novo))throw erro();
    tx.update(pr,{cursorOrdem:cursorOrdem-1,cursorId:e.anteriorId,saldo:novo});return null;
   },{maxAttempts:3});
   if(r?.repetida)return Response.json(repetirCemDireto(r.repetida,entrada,u,ident.email,t));
   if(r&&Number.isSafeInteger(r.saldo)){saldoHistorico=r.saldo;break;}
  }
  if(!Number.isSafeInteger(saldoHistorico))throw erro();
 }
 const r=await runTransaction(db,async tx=>{
  const [m,i,c,h,a]=await Promise.all([tx.get(pol()),tx.get(ir),tx.get(ref(t,'financeiroContingenciaCemConfig','atual')),tx.get(hr),tx.get(ref(t,'financeiroApoioEscopo','cem_contas'))]);sessao();
  if(m.data()?.ativa!==true||m.data()?.versao!==modo.versao||c.data()?.esquema!==1)throw erro();
  if(i.exists())return repetirCemDireto(i.data(),entrada,u,ident.email,t);
  if(retro&&(h.data()?.ordem??0)!==ordemRetro)throw erro();
  let original=null,estornado=false;const saldos:Record<string,number>={};
  if(entrada.acao==='estornar'){
   const k=entrada.movimentoId;if(!/^cem_[A-Za-z0-9_-]{1,90}$/.test(k))throw erro();
   const [x,y,z,w]=await Promise.all([tx.get(ref(t,'financeiroCemMovimentos',k.slice(4))),tx.get(ref(t,'financeiroContingenciaCemEfeitos',k)),tx.get(ref(t,'financeiroCemEstornos',k)),tx.get(ref(t,'financeiroContingenciaCemEstornos',k))]);original=x.data()?.movimento??y.data()?.movimento??null;estornado=z.exists()||w.exists();
  }else if(entrada.dados?.tipo==='transferencia'){
   const k=entrada.dados.contaId;if(!/^[A-Za-z0-9_-]{1,80}$/.test(k))throw erro();const x=await tx.get(ref(t,'financeiroContingenciaCemSaldos',k));if(!Number.isSafeInteger(x.data()?.saldoCentavos))throw erro();saldos[k]=x.data()!.saldoCentavos;
  }
  const z=prepararCemDireto({tenant:t,...ident,modo,head:h.data()??null,entrada,contas:contasCemDireto(a.data(),t),saldos,saldoHistorico,original,estornado,hoje:hoje(),criadoEm:serverTimestamp()});
  tx.set(ir,z.intent);tx.set(hr,z.head);await gravarEfeitoDireto(tx,t,z,{config:c.data(),hoje:hoje(),original});return z.resultado;
 },{maxAttempts:3});
 sessao();window.dispatchEvent(new Event('mobbi:diario-financeiro-local'));return Response.json(r);
}
