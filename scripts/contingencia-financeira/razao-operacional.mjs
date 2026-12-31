import {intencaoSequenciada,payloadRegistrado,instanteRegistrado} from '../../infra/cloudflare/pedidos/src/recebimento-direto-contrato.mjs';
import {projetarPedidoProvisorioFinanceiro} from '../../infra/cloudflare/pedidos/src/recebimentos-contingencia.mjs';
import {projetarPedido3B} from '../../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
import {normalizarResumoPedido} from '../../apps/web/src/modules/pedidos/pedidosFila.model.mjs';
/** Motor candidato: efeitos calculados pelos mesmos operadores do Worker, em
 * snapshot exclusivamente de leitura. O fetch remoto nunca recebe :commit.
 * O diário guarda a intenção, não uma cópia de saldo fornecida pelo cliente. */
import {abrirTransacaoPedidos,codificarCampos,decodificarCampos} from '../../infra/cloudflare/pedidos/src/firestore-rest.mjs';
import {CONSULTAS_CONTINGENCIA} from '../../infra/cloudflare/pedidos/src/contingencia-financeira-leitura.mjs';
import {assinaturaEfeitos} from '../../infra/cloudflare/pedidos/src/contingencia-financeira-efeitos.mjs';
import {lerIntencaoFinanceira,validarIntencaoFinanceira,operarIntencaoFinanceiraLocal,COLECAO_INTENCOES,COLECAO_RECIBOS,COLECAO_CONTROLE} from '../../infra/cloudflare/pedidos/src/contingencia-financeira-registro.mjs';
import {PROJETO,TENANT,DONO,ORIGIN,criarTransporteLeituraPiloto} from './leitura-piloto.mjs';
import {operarVisaoGeral} from '../../infra/cloudflare/pedidos/src/visao-geral.mjs';
import {operarCarManual} from '../../infra/cloudflare/pedidos/src/car-manual.mjs';
import {operarContasPagar} from '../../infra/cloudflare/pedidos/src/contas-pagar.mjs';
import {operarCem} from '../../infra/cloudflare/pedidos/src/contas-movimentacoes.mjs';
import {operarConciliacao} from '../../infra/cloudflare/pedidos/src/conciliacao-financeira.mjs';
import {operarCadastros} from '../../infra/cloudflare/pedidos/src/cadastros-financeiros.mjs';
const OPERADORES={'visao-geral':operarVisaoGeral,car:operarCarManual,'contas-a-pagar':operarContasPagar,'contas-e-movimentacoes':operarCem,conciliacao:operarConciliacao,cadastros:operarCadastros};
const ROOT=`projects/${PROJETO}/databases/(default)/documents`,BASE=`${ORIGIN}/v1/${ROOT}`,B=`estabelecimentos/${TENANT}`,POLITICA='infraestruturaWeb/pedidosContingencia';
const erro=()=>Error('Não foi possível confirmar os dados. Atualize antes de repetir.');
const ok=(x)=>{if(!x)throw erro();};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const json=d=>Response.json(d);
let cacheVerificado=null; // memória transitória; nunca localStorage nem credencial
const writable=new Set(['pedidos','pedidosOperacionaisValores','financeiroCaixas','financeiroCadastros','financeiroCadastrosAuditoria','financeiroPagarOrigens','financeiroPagarObrigacoes','financeiroPagarAuditoria','financeiroPagarMovimentos','financeiroPagarNfe','financeiroPagarControle','financeiroCemMovimentos','financeiroCemControle','financeiroCemIndice','financeiroCemMeses','financeiroCemPaginas','financeiroCemEstornos','financeiroCarReceitas','financeiroCarPedidos','financeiroCarControle','financeiroCarAuditoria','financeiroCarPedidoAuditoria','financeiroConciliacaoRegistros','financeiroConciliacaoAuditoria','financeiroConciliacaoControle']);
/** Consulta sem inventar filtros: o conjunto ordenado remoto é paginado até
 * completar a página após mudanças locais. Alterações podem entrar/sair do filtro. */
export async function abrirRazaoOperacional({token,ident,versao,fetcher=fetch}){
 const remote=criarTransporteLeituraPiloto({token,ident,fetcher}),headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
 const post=async(suffix,body)=>{const r=await remote(BASE+suffix,{method:'POST',headers,body:JSON.stringify(body)});if(!r.ok)throw erro();return r.json();};
 const start=await post(':beginTransaction',{}),transaction=start.transaction;ok(typeof transaction==='string'&&transaction);
 const overlay=new Map(),baseCache=new Map(),virtuais=new Set();let instante=new Date(),horaServidor=null,efeitos=null,fechado=false;
 const encerrar=async()=>{if(fechado)return;fechado=true;await post(':rollback',{transaction}).catch(()=>{});};
 const batch=async names=>{
  const faltantes=[...new Set(names.filter(n=>!overlay.has(n)&&!baseCache.has(n)))];
  if(faltantes.length){const rs=await post(':batchGet',{transaction,documents:faltantes});ok(Array.isArray(rs)&&rs.length===faltantes.length);const vistos=new Set();for(const r of rs){const n=r.found?.name??r.missing;ok(faltantes.includes(n)&&!vistos.has(n));vistos.add(n);baseCache.set(n,r.found??null);if(r.readTime&&Number.isFinite(Date.parse(r.readTime)))horaServidor??=new Date(r.readTime);}}
  return names.map(n=>overlay.has(n)?overlay.get(n):baseCache.get(n));
 };
 const caminho=p=>ROOT+'/'+p;
 const ler=async ps=>(await batch(ps.map(caminho))).map(d=>d?decodificarCampos(d.fields):null);
 const query=async(q)=>{
  const col=q.from?.[0]?.collectionId,prefix=caminho(B+'/'+col+'/'),lim=q.limit;
  ok(q.from.length===1&&q.orderBy?.length===1&&q.orderBy[0].field.fieldPath==='__name__'&&q.orderBy[0].direction==='ASCENDING'&&Number.isInteger(lim)&&lim>0);
  const f=q.where?.fieldFilter;ok(!q.where||f?.op==='EQUAL'&&typeof f.value?.stringValue==='string');
  const atende=d=>d&&d.name.startsWith(prefix)&&(!f||f.field.fieldPath.split('.').reduce((x,k)=>x?.[k],decodificarCampos(d.fields))===f.value.stringValue);
  const cursor=q.startAt?.values?.[0]?.referenceValue??'';ok(!q.startAt||q.startAt.before===false&&cursor.startsWith(prefix));
  let last=cursor;const docs=new Map();
  // O máximo de documentos substituídos que podem desaparecer da página
  // é o tamanho do overlay nessa coleção; não é necessário ler toda a base.
  let restantes=lim+[...overlay.keys()].filter(n=>n.startsWith(prefix)).length;
  while(restantes>0){
   const quantidade=Math.min(restantes,lim),sq={...q,limit:quantidade,...(last?{startAt:{values:[{referenceValue:last}],before:false}}:{})};
   const rs=await post('/'+B+':runQuery',{transaction,structuredQuery:sq});ok(Array.isArray(rs));
   const encontrados=rs.filter(r=>r.document).map(r=>r.document);ok(encontrados.length<=quantidade);
   for(const d of encontrados){ok(d.name>last&&atende(d));last=d.name;const efetivo=overlay.has(d.name)?overlay.get(d.name):d;if(atende(efetivo))docs.set(d.name,efetivo);}
   restantes-=encontrados.length;if(encontrados.length<quantidade)break;
  }
  for(const [n,d] of overlay)if(n>cursor&&atende(d))docs.set(n,d);
  return [...docs.values()].sort((a,b)=>cmp(a.name,b.name)).slice(0,lim).map(document=>({document}));
 };
 const virtual=async(url,opt)=>{
  ok(!fechado&&url.startsWith(BASE)&&opt.method==='POST'&&opt.headers.Authorization===headers.Authorization);
  const sufixo=url.slice(BASE.length),p=JSON.parse(opt.body);
  if(sufixo===':beginTransaction')return json({transaction:'virtual'});
  if(sufixo===':rollback')return json({});
  ok(p.transaction==='virtual');
  if(sufixo===':batchGet'){
   const nomes=p.documents,ps=nomes.map(n=>n.slice(ROOT.length+1)),mapeados=ps.map(x=>x==='infraestrutura/pedidosContingencia'?POLITICA:x===B?'planosWeb/'+TENANT:x),ds=await batch(mapeados.map(caminho));
   return json(ds.map((d,i)=>{let fields=d?.fields;if(ps[i]===B&&d)fields=codificarCampos({situacao:'ativo',plano:decodificarCampos(d.fields).plano});if(ps[i]==='infraestrutura/pedidosContingencia'){const modo=d&&decodificarCampos(d.fields);ok(modo?.ativa===true&&modo.versao===versao);fields=codificarCampos({...modo,ativa:false});}return fields?{found:{name:nomes[i],fields}}:{missing:nomes[i]};}));
  }
  if(sufixo==='/'+B+':runQuery')return json(await query(p.structuredQuery));
  if(sufixo.startsWith('/'+B+'/cardapioItens/')&&sufixo.endsWith(':runQuery'))return json(await post(sufixo,{transaction,structuredQuery:p.structuredQuery}));
  if(sufixo===':commit'){
   ok(efeitos===null&&Array.isArray(p.writes)&&p.writes.length>0);
   const nomes=p.writes.map(w=>w.update?.name),anteriores=await batch(nomes),alteracoes=new Map();
   for(let i=0;i<p.writes.length;i++){
    const w=p.writes[i],n=nomes[i];ok(typeof n==='string'&&n.startsWith(caminho(B+'/'))&&writable.has(n.slice(caminho(B+'/').length).split('/')[0])&&(n.slice(caminho(B+'/').length).split('/').length===2||/^pedidos\/p_[a-f0-9]{48}\/eventos\/financeiro-[12]$/.test(n.slice(caminho(B+'/').length)))&&!alteracoes.has(n)&&(!w.updateMask||w.updateMask.fieldPaths.length===1&&w.updateMask.fieldPaths[0]==='pagamento'&&/^(pedidos|pedidosOperacionaisValores)\/p_[a-f0-9]{48}$/.test(n.slice(caminho(B+'/').length)))&&typeof w.currentDocument?.exists==='boolean'&&w.currentDocument.exists===Boolean(anteriores[i]));
    const fields=w.updateMask?{...structuredClone(anteriores[i].fields),...structuredClone(w.update.fields)}:structuredClone(w.update.fields);for(const tr of w.updateTransforms??[]){ok(tr.setToServerValue==='REQUEST_TIME'&&!tr.fieldPath.includes('.'));fields[tr.fieldPath]={timestampValue:instante.toISOString()};}
    alteracoes.set(n,{name:n,fields});
   }
   efeitos=await assinaturaEfeitos(p.writes);for(const [n,d] of alteracoes)overlay.set(n,d);
   return json({writeResults:p.writes.map(()=>({})),commitTime:instante.toISOString()});
  }
  throw erro();
 };
 const abrir=(visao=false)=>abrirTransacaoPedidos(PROJETO,token,{origin:ORIGIN,fetcher:virtual,cemIndexado:true,carPilotoTenant:TENANT,conciliacaoPilotoTenant:TENANT,visaoGeralPilotoTenant:visao?TENANT:null,agoraCarPedidos:()=>instante});
 const simularPedido=(t,id,d)=>{ok(t===TENANT&&d.estabelecimentoId===t&&!virtuais.has(id));virtuais.add(id);for(const [col,dados] of [['pedidos',d],['pedidosOperacionaisValores',projetarPedido3B(t,id,d).valores]]){const n=caminho(B+'/'+col+'/'+id);overlay.set(n,{name:n,fields:codificarCampos(dados)});}};
 const carregarProvisorio=async(tx,id)=>{const [d,r]=await tx.ler([B+'/pedidosContingencia/'+id,B+'/reservasPedidos/'+id]);if(d?.estadoConciliacao!=='pendente')return null;const p=await projetarPedidoProvisorioFinanceiro(tx,TENANT,id,d,r);simularPedido(TENANT,id,p);return p;};
 const prepararTx=tx=>{
  tx.simularPedidoFinanceiro=simularPedido;tx.pedidoFinanceiroVirtual=id=>virtuais.has(id);
  const listar=tx.listarPedidosCarLocal.bind(tx);
  tx.listarPedidosCarLocal=async(t)=>{
   const r=await post('/'+B+':runQuery',{transaction,structuredQuery:{from:[{collectionId:'pedidosContingencia'}],where:{fieldFilter:{field:{fieldPath:'estadoConciliacao'},op:'EQUAL',value:{stringValue:'pendente'}}},orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:1001}});
   ok(Array.isArray(r));const ds=r.filter(x=>x.document);ok(ds.length<=1000);
   for(const {document:d} of ds){const id=d.name.split('/').at(-1);ok(/^p_[a-f0-9]{48}$/.test(id));if(!virtuais.has(id))await carregarProvisorio(tx,id);}
   return listar(t);
  };return tx;
 };
 const executar=async(fn,data,visao=false)=>{const tx=prepararTx(await abrir(visao));efeitos=null;instante=new Date(data);try{const resultado=await fn(tx);return {resultado,efeitos};}finally{await tx.fechar();}};
 try{
  const [v,p,modo,head,aplicado]=await ler([`acessosWeb/${DONO}`,`planosWeb/${TENANT}`,POLITICA,`${B}/${COLECAO_CONTROLE}/atual`,`${B}/${COLECAO_CONTROLE}/aplicado`]);
  ok(v?.uid===DONO&&v.email===ident.email&&v.papel==='responsavel'&&v.ativo===true&&v.gestaoWeb!==true&&v.revogado!==true&&v.estabelecimentoId===TENANT&&p?.estabelecimentoId===TENANT&&['essencial','plus','pro'].includes(p.plano)&&modo?.ativa===true&&modo.versao===versao);
  ok(horaServidor!==null);const serverTime=horaServidor.toISOString();
  const inicio=aplicado?.ordem??0,fim=head?.ordem??0;
  ok(Number.isSafeInteger(inicio)&&inicio>=0&&Number.isSafeInteger(fim)&&fim>=inicio&&(!aplicado||aplicado.esquema===2)&&(!head||head.esquema===2));
  if(inicio===fim)ok((aplicado?.ultimoId??'')===(head?.ultimoId??''));
  // Legado v1 nunca vira pagamento automaticamente. Só consultamos essa
  // classe histórica (a sequência v2 é carregada por ordem incremental).
  const listar=async(col,porOrdem,desde)=>{
   const docs=[];let ultimo=desde;
   for(;;){
    const q=porOrdem?{from:[{collectionId:col}],where:{fieldFilter:{field:{fieldPath:'ordem'},op:'GREATER_THAN',value:{integerValue:String(ultimo)}}},orderBy:[{field:{fieldPath:'ordem'},direction:'ASCENDING'}],limit:100}:{from:[{collectionId:col}],where:{fieldFilter:{field:{fieldPath:'esquema'},op:'EQUAL',value:{integerValue:'1'}}},orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:100,...(ultimo?{startAt:{values:[{referenceValue:ultimo}],before:false}}:{})};
    const rs=await post('/'+B+':runQuery',{transaction,structuredQuery:q});ok(Array.isArray(rs));const page=rs.filter(r=>r.document).map(r=>r.document);ok(page.length<=100);
    for(const d of page){const dados=decodificarCampos(d.fields),pos=porOrdem?dados.ordem:d.name;ok(!ultimo||pos>ultimo);ultimo=pos;docs.push({id:d.name.split('/').at(-1),dados});}if(page.length<100)return docs;
   }
  };
  const antigos=await listar(COLECAO_INTENCOES,false,'');
  for(let i=0;i<antigos.length;i+=44){const parte=antigos.slice(i,i+44),rec=await ler(parte.map(x=>`${B}/${COLECAO_RECIBOS}/${x.id}`));ok(rec.every((r,j)=>r&&r.payload===parte[j].dados.payload&&['aplicada','descartada'].includes(r.estado)));}
  const revisoes=await ler(['financeiroCarControle/atual','financeiroPagarControle/atual','financeiroCemControle/atual','financeiroConciliacaoControle/atual','financeiroCadastros/fornecedores','financeiroCadastros/pessoas','financeiroCadastros/categorias','financeiroCadastros/contas','financeiroCadastros/formas-de-pagamento'].map(p=>B+'/'+p));
  const chave=JSON.stringify([ident.uid,ident.email,versao,inicio,aplicado?.ultimoId??'',revisoes.map(x=>x?.revisao??0)]);
  // Apenas as projeções financeiras recalculadas (base canônica relida em
  // cada snapshot). Ator, versão, checkpoint ou revisões diferentes invalidam.
  let desde=inicio,anterior=aplicado?.ultimoId??'',resultados=new Map(),pendentes=[];
  if(fetcher===fetch&&cacheVerificado?.semPedidos&&cacheVerificado.fetcher===fetcher&&cacheVerificado?.chave===chave&&cacheVerificado.ordem>=inicio&&cacheVerificado.ordem<=fim){
   if(cacheVerificado.ordem>inicio){const [tip]=await ler([`${B}/${COLECAO_INTENCOES}/${cacheVerificado.ultimoId}`]);const ultimo=cacheVerificado.pendentes.at(-1)?.dados;ok(tip&&ultimo&&tip.efeitos===ultimo.efeitos&&payloadRegistrado(tip)===payloadRegistrado(ultimo));}
   desde=cacheVerificado.ordem;anterior=cacheVerificado.ultimoId;resultados=new Map(cacheVerificado.resultados);pendentes=[...cacheVerificado.pendentes];
   for(const [n,d] of cacheVerificado.overlay)overlay.set(n,structuredClone(d));
  }
  for(const x of await listar(COLECAO_INTENCOES,true,desde)){
   ok(x.dados.ordem===desde+1&&x.dados.anteriorId===anterior&&intencaoSequenciada(x.dados)&&x.dados.versaoPolitica<=versao);
   const entrada=lerIntencaoFinanceira(x.id,x.dados,TENANT,DONO),direto=x.dados.esquema===3,instante=instanteRegistrado(x.dados),autor=direto?{uid:x.dados.atorUid,email:x.dados.atorEmail}:ident;
   const r=await executar(tx=>operarIntencaoFinanceiraLocal(tx,autor,x.dados.modulo,entrada,new Date(instante),{uidResponsavel:DONO,admissaoDireta:direto}),instante);
   ok(direto?Boolean(r.efeitos):r.efeitos===x.dados.efeitos);resultados.set(x.id,{payload:payloadRegistrado(x.dados),resultado:r.resultado,atorUid:x.dados.atorUid});pendentes.push(x);desde++;anterior=x.id;
  }
  ok(desde===fim&&anterior===(head?.ultimoId??''));
  // A simulação de uma nova ação NÃO alimenta este cache: só o replay
  // autenticado de registros já confirmados pela Rules.
  cacheVerificado={semPedidos:!pendentes.some(x=>x.dados.modulo==='pedido'),fetcher,chave,ordem:desde,ultimoId:anterior,overlay:new Map([...overlay].map(([n,d])=>[n,structuredClone(d)])),resultados:new Map(resultados),pendentes:[...pendentes]};
  return {head:head??{ordem:0,ultimoId:''},serverTime,pendentes,
   async consultar(modulo,entrada){ok(Object.hasOwn(OPERADORES,modulo)&&CONSULTAS_CONTINGENCIA[modulo]?.includes(entrada?.acao));const r=await executar(tx=>OPERADORES[modulo](tx,ident,entrada,{uidResponsavel:DONO,agora:new Date(serverTime)}),serverTime,modulo==='visao-geral');ok(r.efeitos===null);return r.resultado;},
   async preparar(modulo,entrada){if(modulo==='pedido'){const [c]=await ler([B+'/caixaControle/atual']);ok(c&&['aberto','fechado'].includes(c.situacao)&&typeof c.sessaoId==='string');entrada={...entrada,operacaoId:entrada.pedidoId+'_'+(entrada.revisaoFinanceira+1),caixaContextoId:c.sessaoId,caixaMovimentoId:c.situacao==='aberto'?c.sessaoId:null};}if(modulo==='cadastros'&&entrada.acao==='excluir')throw Error('Exclusão temporariamente indisponível. Tente novamente mais tarde.');const a=validarIntencaoFinanceira(modulo,entrada),existente=resultados.get(a.id);if(existente){ok(existente.payload===a.payload&&existente.atorUid===ident.uid);return {resultado:existente.resultado,efeitos:null,instante:serverTime,repetida:true,entrada};}const r=await executar(tx=>operarIntencaoFinanceiraLocal(tx,ident,modulo,entrada,new Date(serverTime)),serverTime);ok(r.efeitos&&!r.resultado?.repetida);return {...r,instante:serverTime,entrada};},
   async pagamentos(ids){ok(Array.isArray(ids)&&ids.length<=100&&ids.every(id=>/^p_[a-f0-9]{48}$/.test(id)));const tx=prepararTx(await abrir());try{const resultado={};for(const id of ids){let [d]=await tx.ler([B+'/pedidos/'+id]);if(!d){try{d=await carregarProvisorio(tx,id);}catch{/* sem prova comercial: não autoriza pagamento */}}if(d){const r=normalizarResumoPedido(id,d);if(r)resultado[id]=r;}}return resultado;}finally{await tx.fechar();}},
   fechar:encerrar};
 }catch(e){await encerrar();throw e;}
}
