import {LIMITE_MARCADORES_CF} from './vg-atencao.model.mjs';
import {getAuth} from 'firebase/auth';
import {doc,collection,getDocFromServer,getDocsFromServer,getCountFromServer,where,query,orderBy,documentId,startAt,endAt,limit} from 'firebase/firestore';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {getWebFirestore} from '../../services/firebase-firestore';
import {modoPagamentoDireto,pagamentoDiretoCandidato} from './recebimento-direto.service';
import {VG_COLECAO,intervaloVg,painelVgDireto} from './visao-geral-direta.model.mjs';
const erro=()=>Error('Dados financeiros temporariamente indisponíveis. Atualize a consulta.');
const hoje=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Rio_Branco',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export async function transporteVgDireto(t:string,u:string,entrada:object):Promise<Response|null>{
 if(!pagamentoDiretoCandidato(t,u))return null;
 const sessao=()=>{if(getAuth(getWebFirebaseApp()).currentUser?.uid!==u||!navigator.onLine)throw erro();};
 sessao();
 const modo=await modoPagamentoDireto(t,u);if(!modo.ativa)return null;
 if((entrada as {acao?:string}).acao!=='resumo'||(entrada as {periodo?:string}).periodo!=='todos')throw erro();
 const db=getWebFirestore(),r=(c:string,k:string)=>doc(db,'estabelecimentos',t,c,k);
 const ler=async(c:string,k:string)=>(await getDocFromServer(r(c,k))).data()??null;
 const estado=async()=>{
  sessao();
  const [m,c,h,a]=await Promise.all([modoPagamentoDireto(t,u),ler('financeiroContingenciaCemConfig','atual'),ler('financeiroContingenciaControle','atual'),ler('financeiroApoioEscopo','cf_contas')]);
  const dia=hoje(),i=intervaloVg(dia);
  if(!m.ativa||m.versao!==modo.versao||c?.esquema!==1||c.visaoVersao!==m.versao||typeof c.visaoDesde!=='string'||c.visaoDesde>i.inicio||!a||a.esquema!==1||!Array.isArray(a.registros)||a.registros.length>200||!Number.isSafeInteger(a.revisao)||!Number.isSafeInteger(h?.ordem??0))throw erro();
  const atencao=c.vgAtencao===true;
  const cf=atencao?await ler('financeiroConciliacaoControle','atual'):null;
  const pedidos=atencao?(await getDocFromServer(doc(db,'estabelecimentos',t,VG_COLECAO,String(m.versao),'resumos','pedidos'))).data():null;
  if(atencao&&(!pedidos||pedidos.esquema!==1||!Number.isSafeInteger(cf?.revisao??0)))throw erro();
  return {dia,i,atencao,cfRev:cf?.revisao??0,pedidos,ordem:h?.ordem??0,cadRev:a.revisao,vencimentos:c.vgVencimentos===true,contas:a.registros as {id:string;nome:string}[]};
 };
 const e=await estado(),v=String(modo.versao);
 const diasRef=collection(db,'estabelecimentos',t,VG_COLECAO,v,'dias');
 const [ds,contas,alerta,vencimentos,contagens]=await Promise.all([
  getDocsFromServer(query(diasRef,orderBy(documentId()),startAt(e.i.inicio),endAt(e.i.fim),limit(100))),
  Promise.all(e.contas.map(async c=>{const s=await ler('financeiroContingenciaCemSaldos',c.id);if(!s||s.esquema!==1||s.estabelecimentoId!==t||s.contaId!==c.id||!Number.isSafeInteger(s.saldoCentavos)||!Number.isSafeInteger(s.ordem)||s.ordem>e.ordem)throw erro();return {id:c.id,nome:c.nome,valor:s.saldoCentavos as number};})),
  getDocFromServer(doc(db,'estabelecimentos',t,VG_COLECAO,v,'resumos','alertas')).then(s=>s.data()??null).catch((e:{code?:string})=>{if(e.code==='permission-denied')return null;throw e;}),
  e.vencimentos?Promise.all(['cap','car'].map(k=>getDocFromServer(doc(db,'estabelecimentos',t,VG_COLECAO,v,'vencimentos',k)).then(s=>{const d=s.data();if(d?.esquema!==1||!Number.isSafeInteger(d.ordem)||d.ordem>e.ordem||!d.dias)throw erro();return d.dias;}))):Promise.resolve(null),
  e.atencao?Promise.all(['cfMov','cfRep'].map(k=>getCountFromServer(query(collection(db,'estabelecimentos',t,VG_COLECAO,v,k),where('pendente','==',true),limit(LIMITE_MARCADORES_CF))).then(s=>s.data().count))):Promise.resolve(null)
 ]);
 const fim=await estado();sessao();
 if(ds.size>=100||fim.dia!==e.dia||fim.ordem!==e.ordem||fim.vencimentos!==e.vencimentos||fim.atencao!==e.atencao||fim.cfRev!==e.cfRev||JSON.stringify(fim.pedidos)!==JSON.stringify(e.pedidos)||fim.cadRev!==e.cadRev||JSON.stringify(fim.contas)!==JSON.stringify(e.contas))throw erro();
 const dias=ds.docs.map(s=>{const d=s.data();if(d.data!==s.id)throw erro();return d;});
 return Response.json(painelVgDireto({hoje:e.dia,ordem:e.ordem,dias,contas,atencao:contagens?{pedidos:e.pedidos,movimentos:contagens[0],repasses:contagens[1]}:null,vencimentos:vencimentos?{cap:vencimentos[0],car:vencimentos[1]}:null,alertas:alerta?.hoje===e.dia&&alerta.marca?.ordem===e.ordem?alerta.alertas:null}));
}
