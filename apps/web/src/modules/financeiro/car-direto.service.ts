/** Candidato de CAR manual: SDK autenticado, sem Worker e sem credenciais administrativas. */
import {gravarEfeitoDireto} from './cem-efeito-direto.service';
import {getAuth} from 'firebase/auth';
import type {VinculoWeb} from '../../services/acesso-estabelecimento';
import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,orderBy,query,runTransaction,serverTimestamp,startAfter,where} from 'firebase/firestore';
import type {QueryConstraint,QueryDocumentSnapshot,DocumentData} from 'firebase/firestore';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {getWebFirestore} from '../../services/firebase-firestore';
import {modoPagamentoDireto,pagamentoDiretoCandidato} from './recebimento-direto.service';
import {permissaoConcedida,permissoesDoVinculo} from '../usuarios/permissoes.model.mjs';
import {refVencimentos,gravarVencimentos} from './vg-alertas.service';
import {prepararCarDireto,repetirCarDireto,receitaEfetiva} from './car-direto.model.mjs';
import {consultarCarDireto} from './car-direto-leitura.mjs';
import {consultarPedidosCarDireto} from './car-pedidos-direto-leitura.mjs';
import {prepararRepasseDireto,repetirRepasseDireto,planoEfetivoRepasse,COLECAO_REPASSES_DIRETOS} from './car-repasses-direto.model.mjs';
const shadow='financeiroContingenciaCarReceitas',config='financeiroContingenciaCarConfig';
const acoes=['criar','receber','solicitar-estorno','cancelar-solicitacao-estorno','estornar'];
const leituras=['opcoes','listar','consultar','pedidos-integrados'];
const repasses=['liquidar-parcela','devolver-parcela'];
const erro=()=>Error('Dados temporariamente indisponíveis. Atualize a consulta.');
const hoje=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Rio_Branco',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const ref=(t:string,c:string,i:string)=>doc(getWebFirestore(),'estabelecimentos',t,c,i);
const pol=()=>doc(getWebFirestore(),'infraestruturaWeb','pedidosContingencia');
function sessao(t:string,u:string){
 const x=getAuth(getWebFirebaseApp()).currentUser;
 if(!pagamentoDiretoCandidato(t,u)||x?.uid!==u||!x.email||!navigator.onLine)throw erro();
 return {uid:u,email:x.email.toLowerCase()};
}
export async function transporteCarDireto(t:string,u:string,entrada:Record<string,any>):Promise<Response|null>{
 if(!pagamentoDiretoCandidato(t,u)||![...acoes,...leituras,...repasses].includes(entrada.acao))return null;
 const ident=sessao(t,u),modo=await modoPagamentoDireto(t,u);
 if(!modo.ativa)return null;
 const cfg=(await getDocFromServer(ref(t,config,'atual'))).data();
 if(![1,2].includes(cfg?.esquema))throw erro();
 const dono=ident.uid===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID;
 if(cfg?.esquema===1&&(repasses.includes(entrada.acao)||entrada.acao==='pedidos-integrados'||dono&&leituras.includes(entrada.acao)))return null;
 if(repasses.includes(entrada.acao)){
  if(!/^p_[a-f0-9]{48}$/.test(entrada.pedidoId)||!/^[A-Za-z0-9_-]{1,80}$/.test(entrada.operacaoId))throw erro();
  const pid=entrada.pedidoId,ir=ref(t,'financeiroContingenciaIntencoes','car_'+entrada.operacaoId),hr=ref(t,'financeiroContingenciaControle','atual'),sr=ref(t,COLECAO_REPASSES_DIRETOS,pid);
  const resultado=await runTransaction(getWebFirestore(),async tx=>{
   const [m,i,conf]=await Promise.all([tx.get(pol()),tx.get(ir),tx.get(ref(t,config,'atual'))]);
   sessao(t,u);if(m.data()?.ativa!==true||m.data()?.versao!==modo.versao||conf.data()?.esquema!==2)throw erro();
   if(i.exists())return repetirRepasseDireto(i.data(),entrada,u,ident.email,t);
   const [h,f,p,c,s,cond,cf]=await Promise.all([tx.get(hr),tx.get(ref(t,'pedidosOperacionaisValores',pid)),tx.get(ref(t,'financeiroContingenciaPagamentos',pid)),tx.get(ref(t,'financeiroCarPedidos',pid)),tx.get(sr),tx.get(ref(t,config,'condicoesPedidos')),tx.get(ref(t,'financeiroContingenciaCemConfig','atual'))]);
   const z=prepararRepasseDireto({tenant:t,...ident,modo,head:h.data()??null,entrada,fonte:f.data(),pagamento:p.data()??null,canon:c.data()??null,shadow:s.data()??null,condicoes:cond.data(),hoje:hoje(),criadoEm:serverTimestamp()});
   const parcelaRepasse=cf.data()?.esquema===1?planoEfetivoRepasse({tenant:t,pid,fonte:f.data(),pagamento:p.data()??null,canon:c.data()??null,shadow:s.data()??null,condicoes:cond.data()})?.parcelas[entrada.parcela]:null;
   tx.set(ir,z.intent);tx.set(sr,z.shadow);tx.set(hr,z.head);await gravarEfeitoDireto(tx,t,z,{config:cf.data(),hoje:hoje(),fontePedido:f.data(),parcelaRepasse});return z.resultado;
  },{maxAttempts:3});
  sessao(t,u);window.dispatchEvent(new Event('mobbi:diario-financeiro-local'));return Response.json(resultado);
 }
 if(acoes.includes(entrada.acao)){
  if(!/^[A-Za-z0-9_-]{1,80}$/.test(entrada.receitaId)||!/^[A-Za-z0-9_-]{1,80}$/.test(entrada.operacaoId))throw erro();
  const ir=ref(t,'financeiroContingenciaIntencoes','car_'+entrada.operacaoId),hr=ref(t,'financeiroContingenciaControle','atual'),rr=ref(t,'financeiroCarReceitas',entrada.receitaId),sr=ref(t,shadow,entrada.receitaId);
  const resultado=await runTransaction(getWebFirestore(),async tx=>{
   const [p,i,cfg]=await Promise.all([tx.get(pol()),tx.get(ir),tx.get(ref(t,config,'atual'))]);sessao(t,u);
   if(p.data()?.ativa!==true||p.data()?.versao!==modo.versao||![1,2].includes(cfg.data()?.esquema))throw erro();
   if(i.exists())return repetirCarDireto(i.data(),entrada,u,ident.email,t);
   const deps:string[]=[];
   if(entrada.acao==='criar')deps.push('car-lancar_categorias',...(entrada.dados?.clienteId?['car-lancar_pessoas']:[]));
   if(entrada.acao==='receber'||entrada.acao==='criar'&&entrada.baixa!==null)deps.push('car-receber_formas-de-pagamento','car-receber_contas');
   const [h,r,s,cf,...cad]=await Promise.all([tx.get(hr),tx.get(rr),tx.get(sr),tx.get(ref(t,'financeiroContingenciaCemConfig','atual')),...deps.map(k=>tx.get(ref(t,'financeiroApoioEscopo',k)))]);
   const vg=cf.data()?.vgVencimentos===true?await tx.get(refVencimentos(t,modo.versao,'car')):null;
   sessao(t,u);
   const z=prepararCarDireto({tenant:t,...ident,modo,head:h.data()??null,entrada,fonte:r.data()??null,shadow:s.data()??null,apoio:Object.fromEntries(deps.map((k,j)=>[k,cad[j].data()])),hoje:hoje(),criadoEm:serverTimestamp()});
   if(vg)gravarVencimentos(tx,t,modo.versao,'car',z,vg.data(),receitaEfetiva(t,entrada.receitaId,r.data()??null,s.data()??null));
   tx.set(ir,z.intent);tx.set(sr,z.shadow);tx.set(hr,z.head);await gravarEfeitoDireto(tx,t,z,{config:cf.data(),hoje:hoje()});return z.resultado;
  },{maxAttempts:3});
  sessao(t,u);window.dispatchEvent(new Event('mobbi:diario-financeiro-local'));return Response.json(resultado);
 }
 const db=getWebFirestore(),v=(await getDocFromServer(doc(db,'acessosWeb',u))).data();
 if(!v||v.uid!==u||v.estabelecimentoId!==t||v.email!==ident.email||v.ativo!==true||v.revogado===true)throw erro();
 const p=v.papel==='responsavel'&&v.uid===u?['financeiro.consultar','financeiro.lancar','financeiro.receber','financeiro.estornar','financeiro.cancelar-solicitacao-estorno']:
  permissoesDoVinculo(v as VinculoWeb,(await getDocFromServer(doc(db,'convitesWeb',ident.email))).data());
 const permissoes=['financeiro.consultar','financeiro.lancar','financeiro.receber','financeiro.estornar','financeiro.cancelar-solicitacao-estorno'].filter(k=>permissaoConcedida(p,k));
 const ler=async(c:string,i:string)=>(await getDocFromServer(ref(t,c,i))).data()??null;
 const estado=async()=>{
  sessao(t,u);const [m,c,h,r]=await Promise.all([modoPagamentoDireto(t,u),ler(config,'atual'),ler('financeiroContingenciaControle','atual'),ler('financeiroCarControle','atual')]);
  return {ativa:m.ativa,versao:m.versao,config:c?.esquema??0,ordem:h?.ordem??0,carRev:r?.revisao??0};
 };
 const listar=async(c:string,cursor:string,n:number)=>{
  const res=await getDocsFromServer(query(collection(db,'estabelecimentos',t,c),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(n)));
  return res.docs.map(d=>({id:d.id,dados:d.data()}));
 };
 let r;
 if(entrada.acao==='pedidos-integrados'){
  if(!permissoes.includes('financeiro.consultar'))throw erro();
  const estadoPedidos=async()=>({...await estado(),caixa:await ler('caixaControle','atual'),transicao:(await ler('contingenciaTransicoes','atual'))?.revisao??0});
  const listarPedidos=async(tipo:string,caixa:Record<string,any>)=>{
   const c=tipo==='sombras'?'financeiroContingenciaPagamentos':'pedidosOperacionaisValores',f:QueryConstraint[]=[];
   if(tipo==='pagos')f.push(where('esquemaProjecao','==',1),where('pagamento.situacao','in',['confirmado','estornado']));
   if(tipo==='finalizados'){f.push(where('situacao','==','finalizado'));if(caixa.situacao==='aberto')f.push(where('caixaSessaoId','!=',caixa.sessaoId),orderBy('caixaSessaoId'));}
   f.push(orderBy(documentId()));
   const resultados:{id:string,dados:Record<string,any>}[]=[];
   let cursor:QueryDocumentSnapshot<DocumentData>|undefined;
   for(;;){
    const q=await getDocsFromServer(query(collection(db,'estabelecimentos',t,c),...f,...(cursor?[startAfter(cursor)]:[]),limit(100)));
    resultados.push(...q.docs.map(d=>({id:d.id,dados:d.data()})));
    if(resultados.length>1000)throw erro();if(q.size<100)break;cursor=q.docs.at(-1);
   }
   return resultados;
  };
  r=await consultarPedidosCarDireto({tenant:t,entrada,ler,listarPedidos,estado:estadoPedidos});
 }else r=await consultarCarDireto({tenant:t,entrada,ler,listar,estado,permissoes,hoje:hoje()});
 sessao(t,u);return Response.json(r);
}
