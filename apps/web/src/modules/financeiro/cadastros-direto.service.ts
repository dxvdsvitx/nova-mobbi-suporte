import {getAuth} from 'firebase/auth';
import {doc,getDocFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {getWebFirestore} from '../../services/firebase-firestore';
import {modoPagamentoDireto,pagamentoDiretoCandidato} from './recebimento-direto.service';
import {SECOES_DIRETAS,CAD_SHADOW,CAD_PROVAS,cadastroEfetivo,listarCadastrosDireto,prepararCadastroDireto,passoCadastroDireto,repetirCadastroDireto} from './cadastros-direto.model.mjs';
import {gravarEfeitoDireto} from './cem-efeito-direto.service';
const ref=(t:string,c:string,k:string)=>doc(getWebFirestore(),'estabelecimentos',t,c,k);
const pol=()=>doc(getWebFirestore(),'infraestruturaWeb','pedidosContingencia');
const canon=(x:any):string=>Array.isArray(x)?'['+x.map(canon).join(',')+']':x&&typeof x==='object'?'{' + Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x);
const erro=()=>Error('Operação temporariamente indisponível. Atualize a consulta.');
const hoje=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Rio_Branco',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export async function transporteCadastrosDireto(t:string,u:string,entrada:Record<string,any>):Promise<Response|null>{
 if(!pagamentoDiretoCandidato(t,u))return null;
 const sessao=()=>{const x=getAuth(getWebFirebaseApp()).currentUser;if(!pagamentoDiretoCandidato(t,u)||x?.uid!==u||!x.email||!navigator.onLine)throw erro();return {uid:u,email:x.email.toLowerCase()};};
 const ident=sessao(),modo=await modoPagamentoDireto(t,u);if(!modo.ativa)return null;
 const db=getWebFirestore(),ler=async(c:string,k:string)=>(await getDocFromServer(ref(t,c,k))).data()??null;
 const cr=ref(t,'financeiroContingenciaCadConfig','atual'),hr=ref(t,'financeiroContingenciaControle','atual');
 const estado=async()=>{const [m,c,h]=await Promise.all([modoPagamentoDireto(t,u),ler('financeiroContingenciaCadConfig','atual'),ler('financeiroContingenciaControle','atual')]);sessao();if(!m.ativa||m.versao!==modo.versao||c?.esquema!==1||c?.versao!==modo.versao)throw erro();return h;};
 const h=await estado();
 const docs=Object.fromEntries(await Promise.all(SECOES_DIRETAS.map(async s=>{const [c,a]=await Promise.all([ler('financeiroCadastros',s),ler(CAD_SHADOW,s)]);return [s,cadastroEfetivo(t,s,c,a,modo.versao)];})));
 if(canon(h)!==canon(await estado()))throw erro();
 if(entrada.acao==='listar')return Response.json(listarCadastrosDireto(docs));
 if(entrada.acao==='excluir')return Response.json({erro:'Exclusão temporariamente indisponível. Tente novamente mais tarde.',codigo:'cadastros_financeiros'},{status:409});
 if(!['criar','editar','status'].includes(entrada.acao)||!/^[A-Za-z0-9_-]{1,80}$/.test(entrada.operacaoId))throw erro();
 const ir=ref(t,'financeiroContingenciaIntencoes','cadastros_'+entrada.operacaoId);
 const ja=await getDocFromServer(ir);if(ja.exists())return Response.json(repetirCadastroDireto(ja.data(),entrada,u,ident.email,t,docs));
 const z=prepararCadastroDireto({tenant:t,...ident,modo,head:h,entrada,docs,hoje:hoje(),criadoEm:serverTimestamp(),carIntegrado:true});
 const pr=ref(t,CAD_PROVAS,entrada.operacaoId+'_'+(z.head.ordem-1));
 let pronta=false;
 for(let j=0;j<=z.total+5;j++){
  pronta=await runTransaction(db,async tx=>{
   const [m,c,head,anterior,a]=await Promise.all([tx.get(pol()),tx.get(cr),tx.get(hr),tx.get(ir),tx.get(pr)]);sessao();
   if(anterior.exists())return true;
   if(m.data()?.ativa!==true||m.data()?.versao!==modo.versao||c.data()?.versao!==modo.versao||(head.data()?.ordem??0)!==z.prova.ordemBase)throw erro();
   if(!a.exists()){tx.set(pr,z.prova);return false;}
   const d=a.data(),{etapa,cursor,vinculo,...resto}=d,{etapa:_,cursor:__,vinculo:___,...base}=z.prova;
   if(canon(resto)!==canon(base)||!Number.isSafeInteger(cursor)||cursor<0||cursor>z.total||![0,1,2,3,4].includes(etapa))throw erro();
   if(etapa<3){tx.update(pr,{etapa:etapa+1});return false;}
   if(cursor===z.total){if(etapa===4)return true;tx.update(pr,{etapa:4});return false;}
   const n=passoCadastroDireto(z,d);tx.update(pr,{cursor:n.cursor,vinculo:n.vinculo});return false;
  },{maxAttempts:3});if(pronta)break;
 }
 if(!pronta)throw erro();
 const r=await runTransaction(db,async tx=>{
  const [m,c,head,anterior,cf]=await Promise.all([tx.get(pol()),tx.get(cr),tx.get(hr),tx.get(ir),tx.get(ref(t,'financeiroContingenciaCemConfig','atual'))]);sessao();
  if(anterior.exists())return repetirCadastroDireto(anterior.data(),entrada,u,ident.email,t,docs);
  if(m.data()?.ativa!==true||m.data()?.versao!==modo.versao||c.data()?.versao!==modo.versao||(head.data()?.ordem??0)!==z.prova.ordemBase)throw erro();
  tx.set(ir,z.intent);tx.set(hr,z.head);tx.set(ref(t,CAD_SHADOW,entrada.secao),z.shadow);for(const a of z.apoio)tx.set(ref(t,'financeiroApoioEscopo',a.id),a.dados);
  await gravarEfeitoDireto(tx,t,z,{config:cf.data(),hoje:hoje()});if(z.saldo&&cf.data()?.esquema===1)tx.set(ref(t,'financeiroContingenciaCemSaldos',entrada.id),z.saldo);return z.resultado;
 },{maxAttempts:3});
 sessao();window.dispatchEvent(new Event('mobbi:diario-financeiro-local'));return Response.json(r);
}
