/** Leitura direta do piloto, somente ID token e transação read-only. Rules são a autoridade. */
import {abrirTransacaoPedidos} from '../../infra/cloudflare/pedidos/src/firestore-rest.mjs';
import {operarVisaoGeral} from '../../infra/cloudflare/pedidos/src/visao-geral.mjs';
import {operarCarManual} from '../../infra/cloudflare/pedidos/src/car-manual.mjs';
import {operarContasPagar} from '../../infra/cloudflare/pedidos/src/contas-pagar.mjs';
import {operarCem} from '../../infra/cloudflare/pedidos/src/contas-movimentacoes.mjs';
import {operarConciliacao} from '../../infra/cloudflare/pedidos/src/conciliacao-financeira.mjs';
import {operarCadastros} from '../../infra/cloudflare/pedidos/src/cadastros-financeiros.mjs';
import {CONSULTAS_CONTINGENCIA} from '../../infra/cloudflare/pedidos/src/contingencia-financeira-leitura.mjs';
export const PROJETO='gestao-mobbi-v2',TENANT='0MDFf7OZb2iDZSBPABP5',DONO='dXdk0aTQopP3mq1HSq9L8D5Q8R23',ORIGIN='https://firestore.googleapis.com';
const ROOT=`projects/${PROJETO}/databases/(default)/documents`,BASE=`${ORIGIN}/v1/${ROOT}`,B=`estabelecimentos/${TENANT}`,POLITICA='infraestruturaWeb/pedidosContingencia',PRIVADA='infraestrutura/pedidosContingencia';
const OPERADORES=Object.freeze({'visao-geral':operarVisaoGeral,car:operarCarManual,'contas-a-pagar':operarContasPagar,'contas-e-movimentacoes':operarCem,conciliacao:operarConciliacao,cadastros:operarCadastros});
export const COLECOES=Object.freeze(['financeiroCadastrosAuditoria','financeiroCarAuditoria','financeiroCarPedidoAuditoria','financeiroPagarNfe','financeiroContingenciaControle','financeiroContingenciaIntencoes','financeiroContingenciaRecibos','financeiroCadastros','financeiroPagarOrigens','financeiroPagarObrigacoes','financeiroPagarAuditoria','financeiroPagarMovimentos','financeiroPagarControle','financeiroCemMovimentos','financeiroCemControle','financeiroCemIndice','financeiroCemMeses','financeiroCemPaginas','financeiroCemEstornos','financeiroCarReceitas','financeiroCarPedidos','financeiroCarControle','financeiroConciliacaoRegistros','financeiroConciliacaoAuditoria','financeiroConciliacaoControle','pedidos','caixaControle','reservasPedidos','pedidosContingencia','pedidosOperacionais','pedidosOperacionaisValores','caixas','caixaFechamentos','financeiroCaixas','cardapioItens','deliveryFretesHistorico','deliveryFretes','configuracoes']);
const LISTAVEIS=Object.freeze(['financeiroContingenciaIntencoes','financeiroContingenciaRecibos','financeiroPagarOrigens','financeiroPagarObrigacoes','financeiroPagarMovimentos','financeiroCemMovimentos','financeiroCarReceitas','financeiroCarPedidos','financeiroConciliacaoRegistros','financeiroConciliacaoAuditoria','pedidos','pedidosContingencia']);
const erro=m=>Error(m);
const validoId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
function verificarIdentidade(ident){if(ident?.uid!==DONO||typeof ident.email!=='string'||! /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(ident.email)||ident.email!==ident.email.toLowerCase())throw erro('Contingência restrita ao gestor do piloto.');}
function verificarToken(token){ // barreira de escopo; a verificação criptográfica/autorização é do Firebase
 if(typeof token!=='string'||! /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(token))throw erro('ID token Firebase obrigatório.');
 let claims;try{claims=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))));}catch{throw erro('ID token inválido.');}
 if(claims.aud!==PROJETO||claims.sub!==DONO)throw erro('ID token fora do piloto.');
}
/** Consulta pontual autenticada, sem reutilizar o snapshot do listener SDK. */
export async function consultarModoFinanceiroPiloto({token,ident,fetcher=fetch}){
 verificarIdentidade(ident);verificarToken(token);
 const r=await fetcher(BASE+'/'+POLITICA,{method:'GET',headers:{Authorization:`Bearer ${token}`},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw erro(`Modo operacional não confirmado (HTTP ${r.status}).`);
 const d=await r.json(),ativa=d.fields?.ativa?.booleanValue,versao=Number(d.fields?.versao?.integerValue);
 if(d.name!==ROOT+'/'+POLITICA||typeof ativa!=='boolean'||!Number.isSafeInteger(versao)||versao<1)throw erro('Modo operacional não confirmado.');
 return {ativa,versao};
}
export function criarTransporteLeituraPiloto({token,ident,fetcher=fetch}){
 verificarIdentidade(ident);verificarToken(token);
 const permitidos=new Set([`acessosWeb/${DONO}`,`planosWeb/${TENANT}`,`convitesWeb/${ident.email}`,POLITICA]);
 const pathOk=path=>permitidos.has(path)||path.startsWith(B+'/')&&(()=>{const [col,id,...resto]=path.slice(B.length+1).split('/');return COLECOES.includes(col)&&validoId(id)&&(!resto.length||['pedidos','pedidosContingencia'].includes(col)&&resto.length===2&&resto[0]==='eventos'&&validoId(resto[1]))&& (col!=='caixaControle'||id==='atual');})();
 return async(url,opt)=>{
  if(typeof url!=='string'||!url.startsWith(BASE)||opt?.method!=='POST'||opt?.headers?.Authorization!==`Bearer ${token}`)throw erro('Transporte de contingência fora do escopo.');
  const suffix=url.slice(BASE.length);let body=JSON.parse(opt.body);
  if(suffix===':beginTransaction')body={options:{readOnly:{}}};
  else if(suffix===':batchGet'){
   if(!Array.isArray(body.documents)||body.documents.length>44||body.documents.some(n=>typeof n!=='string'||!n.startsWith(ROOT+'/')||!pathOk(n.slice(ROOT.length+1))))throw erro('Leitura fora do escopo financeiro.');
  }else if(suffix===`/${B}:runQuery`){
   const q=body.structuredQuery;if(!q||!Array.isArray(q.from)||q.from.length!==1||!LISTAVEIS.includes(q.from[0].collectionId)||q.from[0].allDescendants||!Number.isInteger(q.limit)||q.limit<1||q.limit>2001)throw erro('Consulta fora do escopo financeiro.');
  }else if(suffix.startsWith('/'+B+'/cardapioItens/')&&suffix.endsWith(':runQuery')){
   const item=suffix.slice(('/'+B+'/cardapioItens/').length,-9),q=body.structuredQuery;
   if(!validoId(item)||q?.from?.length!==1||q.from[0].collectionId!=='historico'||q.from[0].allDescendants||q.limit!==1||q.where?.fieldFilter?.field?.fieldPath!=='encerradoEm'||q.where.fieldFilter.op!=='GREATER_THAN')throw erro('Consulta fora do escopo financeiro.');
  }else if(suffix!==':rollback')throw erro('Contingência de leitura: gravação bloqueada.');
  return fetcher(url,{...opt,body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});
 };
}
/** Consulta única consistente; não inventa o cadastro administrativo do Core.
 * O plano Web e o próprio vínculo somente são acessíveis quando o estabelecimento
 * está ativo pelas Rules. O objeto mínimo de autorização deriva dessa validação. */
export async function consultarContingenciaFinanceiraPiloto({modulo,entrada,ident,token,versao,agora=new Date(),fetcher=fetch}){
 verificarIdentidade(ident);verificarToken(token);
 if(!Number.isSafeInteger(versao)||versao<2||entrada?.estabelecimentoId!==TENANT||!Object.hasOwn(CONSULTAS_CONTINGENCIA,modulo)||!CONSULTAS_CONTINGENCIA[modulo].includes(entrada.acao))throw erro('Consulta de contingência inválida; gravações indisponíveis.');
 const transport=criarTransporteLeituraPiloto({token,ident,fetcher});
 const raw=await abrirTransacaoPedidos(PROJETO,token,{origin:ORIGIN,fetcher:transport,cemIndexado:true,carPilotoTenant:TENANT,conciliacaoPilotoTenant:TENANT,visaoGeralPilotoTenant:TENANT});
 try{
  const [v,p,modo]=await raw.ler([`acessosWeb/${DONO}`,`planosWeb/${TENANT}`,POLITICA]);
  if(v?.uid!==DONO||v.email!==ident.email||v.papel!=='responsavel'||v.ativo!==true||v.gestaoWeb===true||v.revogado===true||v.estabelecimentoId!==TENANT||p?.estabelecimentoId!==TENANT||!['essencial','plus','pro'].includes(p.plano)||modo?.ativa!==true||modo.versao!==versao)throw erro('Sessão, plano ou versão de contingência inválidos.');
  const tx={carPilotoTenant:TENANT,conciliacaoPilotoTenant:TENANT,visaoGeralPilotoTenant:TENANT,cemIndexado:true,contingenciaFinanceiraLeitura:true,versaoContingencia:versao,
   async ler(paths){const mapped=paths.map(x=>x===PRIVADA?POLITICA:x===B?`planosWeb/${TENANT}`:x);const unicos=[...new Set(mapped)];const dados=await raw.ler(unicos),map=new Map(unicos.map((x,i)=>[x,dados[i]]));return paths.map((x,i)=>x===B?{situacao:'ativo',plano:map.get(mapped[i])?.plano}:map.get(mapped[i]));},
   listarContasPagar:raw.listarContasPagar.bind(raw),listarRazaoCem:raw.listarRazaoCem.bind(raw),listarConciliacaoLocal:raw.listarConciliacaoLocal.bind(raw),listarPedidosCarLocal:raw.listarPedidosCarLocal.bind(raw),listarCarManual:raw.listarCarManual.bind(raw)};
  const dados=await OPERADORES[modulo](Object.freeze(tx),ident,entrada,{uidResponsavel:DONO,agora});
  return {modo:'contingencia',versao,somenteLeitura:true,dados};
 }finally{await raw.fechar();}
}
