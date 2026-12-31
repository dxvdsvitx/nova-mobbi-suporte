import {colecaoFonteCf,marcadorCf,VG_ATENCAO_COLECAO} from './vg-atencao.model.mjs';
import {getAuth} from 'firebase/auth';
import {doc,collection,getDocFromServer,getDocsFromServer,query,orderBy,documentId,startAfter,where,limit,runTransaction,serverTimestamp} from 'firebase/firestore';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {getWebFirestore} from '../../services/firebase-firestore';
import {modoPagamentoDireto,pagamentoDiretoCandidato} from './recebimento-direto.service';
import {permissaoConcedida,permissoesDoVinculo} from '../usuarios/permissoes.model.mjs';
import type {VinculoWeb} from '../../services/acesso-estabelecimento';
import {CF_COLECOES,fontesCfDireto,consultarCfDireto,prepararCfDireto,repetirCfDireto} from './cf-direto.model.mjs';
import {canonFinanceiro} from '../../../../../infra/cloudflare/pedidos/src/recebimento-direto-contrato.mjs';
const erro=()=>Error('Dados de conciliação temporariamente indisponíveis. Atualize a consulta.');
const hoje=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Rio_Branco',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const ref=(t:string,c:string,k:string)=>doc(getWebFirestore(),'estabelecimentos',t,c,k);
const pol=()=>doc(getWebFirestore(),'infraestruturaWeb','pedidosContingencia');
const {reg,aud,ctrl,cfg}=CF_COLECOES;
export async function transporteCfDireto(t:string,u:string,entrada:Record<string,any>):Promise<Response|null>{
 if(!pagamentoDiretoCandidato(t,u))return null;
 const db=getWebFirestore(),sessao=()=>{const x=getAuth(getWebFirebaseApp()).currentUser;if(!pagamentoDiretoCandidato(t,u)||x?.uid!==u||!x.email||!navigator.onLine)throw erro();return {uid:u,email:x.email.toLowerCase()};};
 const ident=sessao(),modo=await modoPagamentoDireto(t,u);if(!modo.ativa)return null;
 const v=(await getDocFromServer(doc(db,'acessosWeb',u))).data();if(!v||v.uid!==u||v.email!==ident.email||v.estabelecimentoId!==t||v.ativo!==true||v.revogado===true)throw erro();
 const permissoes:string[]=v.papel==='responsavel'&&v.gestaoWeb!==true?['consultar','conferir','revisar']:[];
 // Permissões reais vêm do convite aceito, nunca de valores presentes na tela.
 if(v.papel!=='responsavel'||v.gestaoWeb===true){
  const c=(await getDocFromServer(doc(db,'convitesWeb',ident.email))).data(),p=permissoesDoVinculo(v as VinculoWeb,c);
  permissoes.push(...['consultar','conferir','revisar'].filter(a=>permissaoConcedida(p,'financeiro.conciliacao.'+a)));
 }
 if(!permissoes.includes('consultar'))throw erro();
 const ler=async(c:string,k:string)=>(await getDocFromServer(ref(t,c,k))).data()??null;
 const estado=async()=>{sessao();const [m,c,h,a,f,i,car,apoio]=await Promise.all([modoPagamentoDireto(t,u),ler(cfg,'atual'),ler('financeiroContingenciaControle','atual'),ler('financeiroContingenciaControle','aplicado'),ler(ctrl,'atual'),ler('financeiroCemIndice','atual'),ler('financeiroCarControle','atual'),ler('financeiroApoioEscopo','cf_contas')]);if(m.versao!==modo.versao||c?.versao!==m.versao)throw erro();return {ativa:m.ativa,versao:m.versao,config:c?.esquema,ordem:h?.ordem??0,aplicado:a?.ordem??0,cfRev:f?.revisao??0,indiceRev:i?.revisao??0,carRev:car?.revisao??0,cadRev:apoio?.revisao??0};};
 const listar=async(c:string,cursor:string,n:number)=>{const q=await getDocsFromServer(query(collection(db,'estabelecimentos',t,c),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(n)));return q.docs.map(d=>({id:d.id,dados:d.data()}));};
 const listarEfeitos=async(n:number,l:number)=>{const q=await getDocsFromServer(query(collection(db,'estabelecimentos',t,'financeiroContingenciaCemEfeitos'),where('ordem','>',n),orderBy('ordem'),limit(l)));return q.docs.map(d=>({id:d.id,dados:d.data()}));};
 const ctx={tenant:t,ler,listar,listarEfeitos,estado,hoje:hoje()};
 if(entrada.acao==='listar')return Response.json(await consultarCfDireto(ctx,entrada,permissoes));
 if(entrada.acao!=='conferir'||!/^[A-Za-z0-9_-]{1,80}$/.test(entrada.operacaoId)||!/^c_[a-f0-9]{64}$/.test(entrada.id))throw erro();
 const ar=ref(t,aud,entrada.operacaoId),rr=ref(t,reg,entrada.id),cr=ref(t,ctrl,'atual');
 const anterior=await getDocFromServer(ar);if(anterior.exists())return Response.json(repetirCfDireto(anterior.data(),entrada,u,t,permissoes));
 const ds=await fontesCfDireto({...ctx,aba:entrada.tipo,inicio:entrada.data,fim:entrada.data}),linha=ds.linhas.find((x:any)=>x.r.id===entrada.id);if(!linha)throw erro();
 const r=await runTransaction(db,async tx=>{
  const [m,c,h,a,conf,prev,novo,ix,car,apoio,vg]=await Promise.all([tx.get(pol()),tx.get(ref(t,cfg,'atual')),tx.get(ref(t,'financeiroContingenciaControle','atual')),tx.get(ref(t,'financeiroContingenciaControle','aplicado')),tx.get(cr),tx.get(rr),tx.get(ar),tx.get(ref(t,'financeiroCemIndice','atual')),tx.get(ref(t,'financeiroCarControle','atual')),tx.get(ref(t,'financeiroApoioEscopo','cf_contas')),tx.get(ref(t,'financeiroContingenciaCemConfig','atual'))]);sessao();
  if(novo.exists())return repetirCfDireto(novo.data(),entrada,u,t,permissoes);
  const e=ds.estado;if(m.data()?.ativa!==true||m.data()?.versao!==modo.versao||c.data()?.versao!==modo.versao||c.data()?.esquema!==1||(h.data()?.ordem??0)!==e.ordem||(a.data()?.ordem??0)!==e.aplicado||(conf.data()?.revisao??0)!==e.cfRev||(ix.data()?.revisao??0)!==e.indiceRev||(car.data()?.revisao??0)!==e.carRev||(apoio.data()?.revisao??0)!==e.cadRev||canonFinanceiro(prev.data()??null)!==canonFinanceiro(linha.anterior))throw erro();
  const z=prepararCfDireto({tenant:t,ident:{...ident,nome:typeof v.nome==='string'&&v.nome?v.nome:ident.email},entrada,linha,controle:conf.data()??null,modo,hoje:hoje(),permissoes,criadoEm:serverTimestamp()});
  if(vg.data()?.vgAtencao===true){
   const col=colecaoFonteCf(z.registro.registro.tipo);if(!col||vg.data()?.visaoVersao!==modo.versao)throw erro();
   tx.set(doc(db,'estabelecimentos',t,VG_ATENCAO_COLECAO,String(modo.versao),col,z.registro.registro.id),marcadorCf(false,'cf',z.controle.revisao));
  }
  tx.set(rr,z.registro);tx.set(ar,z.auditoria);tx.set(cr,z.controle);return z.resultado;
 },{maxAttempts:3});
 sessao();window.dispatchEvent(new Event('mobbi:diario-financeiro-local'));return Response.json(r);
}
