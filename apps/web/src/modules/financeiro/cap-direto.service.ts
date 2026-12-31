import {refVencimentos,provaVencimentosCap,gravarVencimentos} from './vg-alertas.service';
import {gravarEfeitoDireto} from './cem-efeito-direto.service';
import {getAuth} from 'firebase/auth';
import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,orderBy,query,runTransaction,serverTimestamp,startAfter,where} from 'firebase/firestore';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {getWebFirestore} from '../../services/firebase-firestore';
import {modoPagamentoDireto,pagamentoDiretoCandidato} from './recebimento-direto.service';
import {prepararCapDireto,repetirCapDireto,ACOES_SERIE,LIMITE_SERIE_DIRETA,origemCapEfetiva,obrigacaoCapCompleta,previaCapDireta} from './cap-direto.model.mjs';
import {valorItens,mesSomado} from './contas-pagar.model.mjs';
import {consultarCapDireto} from './cap-direto-leitura.mjs';
const shadow='financeiroContingenciaCapObrigacoes',config='financeiroContingenciaCapConfig',provas='financeiroContingenciaCapProvas',nfe='financeiroContingenciaCapNfe',series='financeiroContingenciaCapSeries',provasSerie='financeiroContingenciaCapSerieProvas';
const canon=(x:any):string=>Array.isArray(x)?'['+x.map(canon).join(',')+']':x&&typeof x==='object'?'{' + Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x);
const erro=()=>Error('Operação temporariamente indisponível. Atualize a consulta.');
const ref=(t:string,c:string,i:string)=>doc(getWebFirestore(),'estabelecimentos',t,c,i);
const pol=()=>doc(getWebFirestore(),'infraestruturaWeb','pedidosContingencia');
const hoje=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Rio_Branco',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function sessao(t:string,u:string){
 const x=getAuth(getWebFirebaseApp()).currentUser;if(!pagamentoDiretoCandidato(t,u)||x?.uid!==u||!x.email||!navigator.onLine)throw erro();return {uid:u,email:x.email.toLowerCase()};
}
export async function transporteCapDireto(t:string,u:string,entrada:Record<string,any>):Promise<Response|null>{
 if(!pagamentoDiretoCandidato(t,u))return null;
 const ident=sessao(t,u),modo=await modoPagamentoDireto(t,u);if(!modo.ativa)return null;
 const db=getWebFirestore(),ler=async(c:string,i:string)=>(await getDocFromServer(ref(t,c,i))).data()??null;
 const cfg=await ler(config,'atual');
 const vgAtivo=(await ler('financeiroContingenciaCemConfig','atual'))?.vgVencimentos===true;
 if(cfg?.esquema!==1)throw erro();
 if(['listar','consultar'].includes(entrada.acao)){
  const [acesso,convite,plano]=await Promise.all([getDocFromServer(doc(db,'acessosWeb',u)),getDocFromServer(doc(db,'convitesWeb',ident.email)),getDocFromServer(doc(db,'planosWeb',t))]);
  const estado=async()=>{sessao(t,u);const [m,c,h,r]=await Promise.all([modoPagamentoDireto(t,u),ler(config,'atual'),ler('financeiroContingenciaControle','atual'),ler('financeiroPagarControle','atual')]);return {ativa:m.ativa,versao:m.versao,config:c?.esquema??0,avancado:c?.avancado===true,recorrencias:c?.recorrencias===true,ordem:h?.ordem??0,capRev:r?.revisao??0};};
  const listar=async(c:string,cursor:string,n:number,filtro?:{beneficiario:string})=>{
   const rs=await getDocsFromServer(query(collection(db,'estabelecimentos',t,c),...(filtro?[where('modelo.beneficiario','==',filtro.beneficiario)]:[]),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(n)));
   return rs.docs.map(d=>({id:d.id,dados:d.data()}));
  };
  const r=await consultarCapDireto({tenant:t,ident,uidResponsavel:import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID,entrada,ler,listar,estado,acesso:acesso.data(),convite:convite.data(),plano:plano.data()});
  sessao(t,u);return Response.json(r);
 }
 const repetir=async(d:any,p:any)=>repetirCapDireto(d,p,u,ident.email,t,ACOES_SERIE.includes(p.acao)?await ler(provasSerie,p.operacaoId+'_'+(d.ordem-1)):null);
 if(entrada.acao==='situacao-operacao'){
  const p=entrada.solicitacao;if(!p||!/^[A-Za-z0-9_-]{1,80}$/.test(p.operacaoId))throw erro();
  const d=await ler('financeiroContingenciaIntencoes','cap_'+p.operacaoId);sessao(t,u);
  return Response.json(d?{registrada:true,resultado:await repetir(d,p)}:{registrada:false});
 }
 if(!['criar','baixar','editar','cancelar','reverter',...ACOES_SERIE].includes(entrada.acao)||!/^[A-Za-z0-9_-]{1,80}$/.test(entrada.origem)||!/^[A-Za-z0-9_-]{1,80}$/.test(entrada.operacaoId))throw erro();
 const grupo=ACOES_SERIE.includes(entrada.acao),n=entrada.acao==='criar'||grupo?1:entrada.numero;if(!Number.isSafeInteger(n)||n<1||n>120000)throw erro();
 const k=entrada.origem+'-'+n,ir=ref(t,'financeiroContingenciaIntencoes','cap_'+entrada.operacaoId),hr=ref(t,'financeiroContingenciaControle','atual'),sr=ref(t,shadow,k);
 const avancado=cfg.avancado===true,compra=entrada.acao==='criar'&&entrada.entrada?.tipo==='compra',parcelada=entrada.acao==='criar'&&entrada.entrada?.repeticao==='parcelada';
 const anterior=await getDocFromServer(ir);
 if(anterior.exists())return Response.json(await repetir(anterior.data(),entrada));
 const recorrencias=avancado&&cfg.recorrencias===true,mensal=entrada.acao==='criar'&&entrada.entrada?.repeticao==='mensal';
 if(grupo){
  if(!recorrencias)throw erro();
  const [h0,o0,primeira,s0]=await Promise.all([ler('financeiroContingenciaControle','atual'),ler('financeiroPagarOrigens',entrada.origem),ler(shadow,entrada.origem+'-1'),ler(series,entrada.origem)]);
  const o=origemCapEfetiva(o0,primeira,s0);
  if(!o||o.materializadas>LIMITE_SERIE_DIRETA||o.materializadas<1)throw erro();
  const registros:any[]=[];
  for(let i=1;i<=o.materializadas;i+=20){
   const parte=await Promise.all(Array.from({length:Math.min(20,o.materializadas-i+1)},async(_,j)=>{
    const k=entrada.origem+'-'+(i+j),[c,s]=await Promise.all([ler('financeiroPagarObrigacoes',k),ler(shadow,k)]);
    const d=obrigacaoCapCompleta(t,k,c,s,o0,primeira,s0);if(!d)throw erro();return d;
   }));registros.push(...parte);
  }
  const dia=hoje(),z=prepararCapDireto({tenant:t,...ident,modo,head:h0,entrada,origem:o0,primeira,serie:s0,registros,hoje:dia,criadoEm:serverTimestamp(),avancado,recorrencias});
  if(z.semAlteracao){const h=await ler('financeiroContingenciaControle','atual');if(canon(h)!==canon(h0))throw erro();return Response.json(z.resultado);}
  const fim=z.serieNova.registros.length,ordemBase=h0?.ordem??0,pr=ref(t,provasSerie,entrada.operacaoId+'_'+ordemBase);
  const base={esquema:1,estabelecimentoId:t,atorUid:u,versao:modo.versao,solicitacao:z.intent.entrada,ordemBase,origemAntes:o,dia,fim,dataUltima:mesSomado(o.primeiroVencimento,fim-1),dataProxima:mesSomado(o.primeiroVencimento,fim)};
  for(let j=0;j<=fim+2;j++){
   const pronta=await runTransaction(db,async tx=>{
    const [m,i,h,a]=await Promise.all([tx.get(pol()),tx.get(ir),tx.get(hr),tx.get(pr)]);sessao(t,u);
    if(i.exists())return true;
    if(m.data()?.ativa!==true||m.data()?.versao!==modo.versao||h.data()?.ordem!==ordemBase||hoje()!==dia)throw erro();
    if(!a.exists()){tx.set(pr,{...base,validada:0,contagem:0,registros:[],anterior:null});return false;}
    const {validada,contagem,registros:rs,anterior,...cabeca}=a.data();
    if(canon(cabeca)!==canon(base)||!Number.isSafeInteger(contagem)||contagem<0||contagem>fim||canon(rs)!==canon(z.serieNova.registros.slice(0,contagem)))throw erro();
    if(validada<2){tx.update(pr,{validada:validada+1});return false;}
    if(contagem===fim)return true;
    const antes=registros[contagem]??previaCapDireta(t,o,contagem+1);
    tx.update(pr,{contagem:contagem+1,registros:rs.concat([z.serieNova.registros[contagem]]),anterior:antes});return false;
   },{maxAttempts:3});if(pronta)break;
  }
  const vgPr=vgAtivo?await provaVencimentosCap(t,modo.versao,u,z.intent.entrada,ordemBase,o,1,fim,{antes:registros,depois:z.serieNova.registros}):null;
  const resultado=await runTransaction(db,async tx=>{
   const [m,i,h,c,cf]=await Promise.all([tx.get(pol()),tx.get(ir),tx.get(hr),tx.get(ref(t,config,'atual')),tx.get(ref(t,'financeiroContingenciaCemConfig','atual'))]);sessao(t,u);
   if(i.exists())return repetirCapDireto(i.data(),entrada,u,ident.email,t,{contagem:fim,fim});
   if(m.data()?.ativa!==true||m.data()?.versao!==modo.versao||c.data()?.recorrencias!==true||h.data()?.ordem!==ordemBase||hoje()!==dia)throw erro();
   if(cf.data()?.vgVencimentos===true){if(!vgPr)throw erro();const [vg,pv]=await Promise.all([tx.get(refVencimentos(t,modo.versao,'cap')),tx.get(vgPr)]);gravarVencimentos(tx,t,modo.versao,'cap',z,vg.data(),null,pv.data());}
   tx.set(ir,z.intent);tx.set(hr,z.head);tx.set(ref(t,series,entrada.origem),z.serieNova);await gravarEfeitoDireto(tx,t,z,{config:cf.data(),hoje:dia});return z.resultado;
  },{maxAttempts:3});sessao(t,u);window.dispatchEvent(new Event('mobbi:diario-financeiro-local'));return Response.json(resultado);
 }
 // Prova incremental restrita, sem efeito financeiro; o registro e os saldos
 // continuam sendo gravados em um único commit, com um único ID de operação.
 if(compra||parcelada||mensal){
  if(!avancado||mensal&&!recorrencias)throw erro();
  const p={...entrada,estabelecimentoId:t},itens=entrada.entrada.itens;
  if(compra)valorItens(itens);
  const deps=['cap_fornecedores','cap_pessoas','cap_categorias',...(entrada.baixa?['cap_contas']:[])];
  const a=await Promise.all(deps.map(d=>ler('financeiroApoioEscopo',d)));
  const origem=prepararCapDireto({tenant:t,...ident,modo,head:null,entrada,apoio:Object.fromEntries(deps.map((d,j)=>[d,a[j]])),hoje:hoje(),criadoEm:null,avancado:true,recorrencias}).shadow.origemNova;
  const pr=ref(t,provas,entrada.operacaoId);
  const base={esquema:1,tipo:entrada.entrada.tipo,estabelecimentoId:t,atorUid:u,versao:modo.versao,solicitacao:p};
  for(let j=0;j<=itens.length+3;j++){
   const pronta=await runTransaction(db,async tx=>{
    const [m,i,a]=await Promise.all([tx.get(pol()),tx.get(ir),tx.get(pr)]);sessao(t,u);
    if(m.data()?.ativa!==true||m.data()?.versao!==modo.versao)throw erro();
    if(i.exists())return true;
    if(!a.exists()){tx.set(pr,{...base,contagem:0,total:0,validada:false,origem:null});return false;}
    const d=a.data(),{contagem,total,validada,origem:origemProvada,...cabeca}=d;
    if(canon(cabeca)!==canon(base)||!Number.isSafeInteger(contagem)||contagem<0||contagem>itens.length||!Number.isSafeInteger(total))throw erro();
    if(!validada){tx.update(pr,{validada:true});return false;}
    if(contagem<itens.length){tx.update(pr,{contagem:contagem+1,total:total+valorItens([itens[contagem]])});return false;}
    if(!origemProvada){tx.update(pr,{origem});return false;}
    if(canon(origemProvada)!==canon(origem))throw erro();
    return true;
   },{maxAttempts:3});
   if(pronta)break;
  }
 }
 let vgExtra:Awaited<ReturnType<typeof provaVencimentosCap>>=null;
 if(vgAtivo&&(parcelada||entrada.revisao===0&&n>1)){
  const [h0,o0,p0,s0,pr0]=await Promise.all([ler('financeiroContingenciaControle','atual'),ler('financeiroPagarOrigens',entrada.origem),ler(shadow,entrada.origem+'-1'),ler(series,entrada.origem),parcelada?ler(provas,entrada.operacaoId):Promise.resolve(null)]);
  const o=parcelada?pr0?.origem:origemCapEfetiva(o0,p0,s0);if(!o)throw erro();
  vgExtra=await provaVencimentosCap(t,modo.versao,u,{...entrada,estabelecimentoId:t,...(['cancelar','reverter'].includes(entrada.acao)?{motivo:entrada.motivo.trim()}: {})},h0?.ordem??0,o,parcelada?2:o.materializadas+1,parcelada?o.materializadas:n-1);
 }
 const resultado=await runTransaction(db,async tx=>{
  const [m,i,cfg]=await Promise.all([tx.get(pol()),tx.get(ir),tx.get(ref(t,config,'atual'))]);sessao(t,u);
  if(m.data()?.ativa!==true||m.data()?.versao!==modo.versao||cfg.data()?.esquema!==1)throw erro();
  if(i.exists())return repetirCapDireto(i.data(),entrada,u,ident.email,t);
  const deps:string[]=entrada.acao==='criar'?['cap_fornecedores','cap_pessoas','cap_categorias']:[];if(entrada.baixa)deps.push('cap_contas');
  const [h,o,r,s,cf,primeira,serie,...a]=await Promise.all([tx.get(hr),tx.get(ref(t,'financeiroPagarOrigens',entrada.origem)),tx.get(ref(t,'financeiroPagarObrigacoes',k)),tx.get(sr),tx.get(ref(t,'financeiroContingenciaCemConfig','atual')),tx.get(ref(t,shadow,entrada.origem+'-1')),cfg.data()?.recorrencias===true?tx.get(ref(t,series,entrada.origem)):Promise.resolve(null),...deps.map(d=>tx.get(ref(t,'financeiroApoioEscopo',d)))]);
  sessao(t,u);const z=prepararCapDireto({tenant:t,...ident,modo,head:h.data()??null,entrada,origem:o.data()??null,canon:r.data()??null,shadow:s.data()??null,primeira:primeira.data()??null,serie:serie?.data()??null,avancado:cfg.data()?.avancado===true,recorrencias:cfg.data()?.recorrencias===true,apoio:Object.fromEntries(deps.map((d,j)=>[d,a[j].data()])),hoje:hoje(),criadoEm:serverTimestamp()});
  if(cf.data()?.vgVencimentos===true){const [vg,pv]=await Promise.all([tx.get(refVencimentos(t,modo.versao,'cap')),vgExtra?tx.get(vgExtra):Promise.resolve(null)]);const antes=entrada.acao==='criar'||entrada.revisao===0?null:obrigacaoCapCompleta(t,k,r.data()??null,s.data()??null,o.data()??null,primeira.data()??null,serie?.data()??null);gravarVencimentos(tx,t,modo.versao,'cap',z,vg.data(),antes,pv?.data());}
  tx.set(ir,z.intent);tx.set(sr,z.shadow);if(z.serieNova)tx.set(ref(t,series,entrada.origem),z.serieNova);
  const chave=z.shadow.origemNova?.documentoCompra?.chave;
  if(entrada.acao==='criar'&&chave)tx.set(ref(t,nfe,chave),{estabelecimentoId:t,origem:entrada.origem,intencaoId:z.id});tx.set(hr,z.head);await gravarEfeitoDireto(tx,t,z,{config:cf.data(),hoje:hoje()});return z.resultado;
 },{maxAttempts:3});
 sessao(t,u);window.dispatchEvent(new Event('mobbi:diario-financeiro-local'));return Response.json(resultado);
}
