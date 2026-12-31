/** Prova sequencial do caixa terminal. A cozinha continua sem acesso aos valores.
 * Nenhum valor é publicado até o fechamento atômico. */
import {doc,collection,getDocFromServer,getDocsFromServer,query,where,orderBy,documentId,startAfter,limit,runTransaction} from 'firebase/firestore';
import {chaveProvaCaixa,pedidoFechamento,VG_ATENCAO_COLECAO} from '../financeiro/vg-atencao.model.mjs';
const erro=()=>Error('O movimento mudou. Consulte o caixa novamente.');
export async function prepararAtencaoCaixa(db,t,uid,tentativa,modo,conferir=()=>{}){
 const b='estabelecimentos/'+t,r=p=>doc(db,b+'/'+p),ler=async p=>(await getDocFromServer(r(p))).data()??null;
 const cfg=await ler('financeiroContingenciaCemConfig/atual');if(cfg?.vgAtencao!==true)return null;
 if(cfg.visaoVersao!==modo.versao)throw erro();
 const sid=tentativa.sessaoId,cp='caixaControle/atual',rp='pedidosResumo/contadores',hp='financeiroContingenciaControle/atual';
 const [c,s,rr,h]=await Promise.all([ler(cp),ler('caixas/'+sid),ler(rp),ler(hp)]);
 conferir();
 if(s?.situacao==='fechado')return null;
 const ordem=h?.ordem??0,rev=rr?.revisao,total=s?.ultimoNumeroPedido;
 if(c?.sessaoId!==sid||c.versao!==tentativa.versaoEsperada||c.situacao!=='aberto'||s?.situacao!=='aberto'||rr?.totais?.novo!==0||rr?.totais?.confirmado!==0||rev!==tentativa.revisaoEsperada||!Number.isSafeInteger(total)||total<0||total>2000)throw erro();
 const rows=[];let cursor;
 for(;;){
  conferir();
  const ss=await getDocsFromServer(query(collection(db,b,'pedidosOperacionaisValores'),where('caixaSessaoId','==',sid),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(16)));
  rows.push(...ss.docs.map(d=>({id:d.id,numero:d.data().numeroPedido})));if(rows.length>total)throw erro();
  if(ss.size<16)break;cursor=ss.docs.at(-1);
 }
 rows.sort((a,b)=>a.numero-b.numero);if(rows.length!==total||rows.some((x,i)=>x.numero!==i+1))throw erro();
 const path=VG_ATENCAO_COLECAO+'/'+modo.versao+'/provasCaixa/'+chaveProvaCaixa(sid,rev,ordem),pr=r(path);
 const base={esquema:1,atorUid:uid,sessaoId:sid,caixaVersao:c.versao,pedidosRev:rev,ordemBase:ordem,total};
 for(let i=0;i<=total+1;i++){
  const done=await runTransaction(db,async tx=>{
   const read=async ref=>(await tx.get(ref)).data()??null;
   const [a,q,cc,rs]=await Promise.all([read(pr),read(r(hp)),read(r(cp)),read(r(rp))]);conferir();
   if((q?.ordem??0)!==ordem||cc?.versao!==c.versao||cc?.situacao!=='aberto'||rs?.revisao!==rev)throw erro();
   if(!a){tx.set(pr,{...base,cursor:0,pedidoId:'',valor:0,qtd:0});return false;}
   if(Object.entries(base).some(([k,v])=>a[k]!==v)||!Number.isSafeInteger(a.cursor)||a.cursor<0||a.cursor>total)throw erro();
   if(a.cursor===total)return true;
   const id=rows[a.cursor].id,[f,shadow]=await Promise.all([read(r('pedidosOperacionaisValores/'+id)),read(r('financeiroContingenciaPagamentos/'+id))]);
   if(f?.caixaSessaoId!==sid||f.numeroPedido!==a.cursor+1)throw erro();
   const d=pedidoFechamento(f,shadow);
   tx.update(pr,{cursor:a.cursor+1,pedidoId:id,valor:a.valor+d.valor,qtd:a.qtd+d.qtd});return false;
  },{maxAttempts:3});
  if(done)return {path,ordem,rev,versao:modo.versao};
 }
 throw erro();
}
