/** Conciliação em contingência. Lê apenas as fontes monetárias que a
 * própria conciliação apresenta; não lê cadastro completo, saldo ou pedido. */
import {validarConciliacao,projetarMovimentos,projetarRepasses,sobreporConferencia} from '../../../../../infra/cloudflare/pedidos/src/conciliacao-financeira.mjs';
import {lerMovimentosConciliacao} from '../../../../../infra/cloudflare/pedidos/src/cem-indice.mjs';
import {planejarLiquidacaoPedido} from '../../../../../infra/cloudflare/pedidos/src/car-pedidos-liquidacao.mjs';
import {consultarConciliacao,resumirConciliacao} from './conciliacao-financeira.model.mjs';
import {diaRecebido} from './car-repasses-direto.model.mjs';
import {canonFinanceiro} from '../../../../../infra/cloudflare/pedidos/src/recebimento-direto-contrato.mjs';
const erro=()=>Error('Dados de conciliação temporariamente indisponíveis. Atualize a consulta.');
const exigir=x=>{if(!x)throw erro();};
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const colecoes={reg:'financeiroConciliacaoRegistros',aud:'financeiroConciliacaoAuditoria',ctrl:'financeiroConciliacaoControle',cfg:'financeiroContingenciaCfConfig'};
export const CF_COLECOES=Object.freeze(colecoes);
const marca=e=>canonFinanceiro(e);
async function todos(listar,c,max=2000){let cursor='',ls=[];for(;;){const xs=await listar(c,cursor,100);exigir(xs.length<=100&&xs.every((x,i)=>id(x.id)&&x.id>(i?xs[i-1].id:cursor)));ls.push(...xs);exigir(ls.length<=max);if(xs.length<100)return ls;cursor=xs.at(-1).id;}}
export async function fontesCfDireto({tenant:t,ler,listar,listarEfeitos,estado,hoje,aba,inicio='',fim=''}){
 const e=await estado();exigir(e.ativa===true&&e.config===1&&Number.isSafeInteger(e.ordem)&&Number.isSafeInteger(e.aplicado)&&e.aplicado<=e.ordem&&e.ordem-e.aplicado<=2000);
 const apoio=await ler('financeiroApoioEscopo','cf_contas');exigir(apoio?.esquema===1&&apoio.estabelecimentoId===t&&Array.isArray(apoio.registros)&&apoio.registros.length<=200&&new Set(apoio.registros.map(x=>x.id)).size===apoio.registros.length);
 const contas=apoio.registros,origens=[],historico=[];
 if(aba==='movimentacoes'){
  const ix=await ler('financeiroCemIndice','atual');exigir(ix?.esquema===1&&ix.estabelecimentoId===t&&ix.revisao===e.indiceRev&&Array.isArray(ix.meses));
  const de=inicio||ix.meses.slice().sort()[0]&&ix.meses.slice().sort()[0]+'-01'||hoje,ate=fim&&fim<hoje?fim:hoje;
  // O índice de movimentos não contém saldo inicial ou saldo atual. A CF não
  // precisa calcular saldo, apenas validar a integridade das páginas/deltas.
  const tx={ler:ps=>Promise.all(ps.map(p=>{const [b,tt,c,k,...rest]=p.split('/');exigir(b==='estabelecimentos'&&tt===t&&!rest.length&&['financeiroCemMeses','financeiroCemPaginas'].includes(c));return ler(c,k);} ))};
  const historicos=de<=ate?await lerMovimentosConciliacao(tx,t,ix,{contas:contas.map(c=>({id:c.id,dataReferencia:'0001-01-01'})),hoje},de,ate):[];
  for(const m of historicos)origens.push({m,ref:{tipo:'canon',chave:m.id}});
  let n=e.aplicado;
  while(n<e.ordem){const xs=await listarEfeitos(n,100);exigir(xs.length>0&&xs.length<=100);for(const {id,dados:d} of xs){exigir(d?.esquema===1&&d.estabelecimentoId===t&&d.intencaoId===id&&d.ordem===++n&&n<=e.ordem);if(d.movimento&&(!inicio||d.movimento.data>=inicio)&&(!fim||d.movimento.data<=fim))origens.push({m:d.movimento,ref:{tipo:'efeito',chave:id}});}}
  exigir(origens.length<=1000&&new Set(origens.map(x=>x.m.id)).size===origens.length);
 }else if(aba==='repasses'){
  const [canon,pags,cond]=await Promise.all([todos(listar,'financeiroCarPedidos',1000),todos(listar,'financeiroContingenciaPagamentos',1000),ler('financeiroContingenciaCarConfig','condicoesPedidos')]);
  exigir(cond?.esquema===1&&cond.estabelecimentoId===t);
  const cm=new Map(canon.map(x=>[x.id,x.dados])),pm=new Map(pags.map(x=>[x.id,x.dados])),ids=[...new Set([...cm.keys(),...pm.keys()])];exigir(ids.length<=1000);
  for(let i=0;i<ids.length;i+=16){
   const lote=await Promise.all(ids.slice(i,i+16).map(async pid=>{
    exigir(/^p_[a-f0-9]{48}$/.test(pid));const c=cm.get(pid),p=pm.get(pid),s=await ler('financeiroContingenciaRepasses',pid);
    exigir(!c||c.esquema===1&&c.estabelecimentoId===t&&c.pedidoId===pid);
    exigir(!p||p.esquema===1&&p.estabelecimentoId===t&&p.pedidoId===pid&&p.ordem<=e.ordem);
    if(!c)exigir(p?.recebidoEm&&p.pagamento?.parcelas&&['confirmado','estornado'].includes(p.pagamento.situacao));
    const plano=c?.plano??planejarLiquidacaoPedido({parcelas:p.pagamento.parcelas,totalCentavos:p.totalCentavos,formas:cond.formas,contas:cond.contas,hoje:diaRecebido(p.recebidoEm)});
    exigir(Array.isArray(plano.parcelas)&&plano.parcelas.length<=2);
    const rev=c?.revisaoRepasses??0;
    if(s)exigir(s.esquema===1&&s.estabelecimentoId===t&&s.pedidoId===pid&&s.ordem<=e.ordem);
    const parcelas=plano.parcelas.map((q,j)=>({...q,...(s&&s.revisaoRepasses>rev?s.atualizacoes[String(j)]??{}:{})}));
    return {id:pid,dados:{esquema:1,estabelecimentoId:t,pedidoId:pid,plano:{...plano,parcelas}}};
   }));
   for(const d of lote)origens.push(d);
  }
 }else exigir(aba==='historico');
 let linhas=[];
 if(aba==='movimentacoes'){
  for(const x of origens){const ls=await projetarMovimentos([x.m],contas);for(const [i,r] of ls.entries())linhas.push({r,ref:{...x.ref,indice:i,conta:contas.find(c=>c.id===r.contaId)}});}
 }else if(aba==='repasses'){
  for(const x of origens){const ls=await projetarRepasses([x],contas,t);let j=0;for(const [i,q] of x.dados.plano.parcelas.entries()){if(q.metodo==='dinheiro'||!['aguardando','liquidada'].includes(q.estado))continue;const r=ls[j++];exigir(r);linhas.push({r,ref:{tipo:'repasse',chave:x.id,indice:i,conta:contas.find(c=>c.id===r.contaId)}});}}
 }else{
  for(const {id,dados:d} of await todos(listar,colecoes.aud)){exigir(d?.esquema===1&&d.estabelecimentoId===t&&d.operacaoId===id&&d.registro?.eventoId===id);historico.push(d.registro);}
 }
 const conferencias=aba==='historico'?[]:await todos(listar,colecoes.reg),mapa=new Map(conferencias.map(({id,dados})=>[id,dados]));
 linhas=linhas.map(({r,ref})=>({r:sobreporConferencia(r,mapa.get(r.id),t),base:r,ref,anterior:mapa.get(r.id)??null}));
 exigir(marca(await estado())===marca(e));return {linhas,historico,contas,estado:e};
}
export async function consultarCfDireto(ctx,entrada,permissoes){
 const p=validarConciliacao({...entrada,estabelecimentoId:ctx.tenant},null);exigir(p.acao==='listar');
 const f=p.filtros,ds=await fontesCfDireto({...ctx,aba:f.aba,inicio:f.inicio,fim:f.fim});
 const registros=ds.linhas.map(x=>x.r),escopo=consultarConciliacao({registros,historico:ds.historico},{...f,conta:'',estado:'',inicio:f.aba==='historico'?f.inicio:'',fim:f.aba==='historico'?f.fim:''}).filter(r=>(!f.conta||r.contaId===f.conta)&&(f.aba==='historico'||(!f.inicio||r.data>=f.inicio)&&(!f.fim||r.data<=f.fim)));
 const resumo=resumirConciliacao(escopo),filtrados=escopo.filter(r=>!f.estado||r.estado===f.estado).sort((a,b)=>(f.aba==='historico'?b.dataConferencia:b.data).localeCompare(f.aba==='historico'?a.dataConferencia:a.data)||(b.eventoId??b.id).localeCompare(a.eventoId??a.id)),total=filtrados.length,pagina=Math.min(p.pagina,Math.max(0,Math.ceil(total/10)-1));
 return {linhas:filtrados.slice(pagina*10,pagina*10+10),total,pagina,resumo,contas:ds.contas.map(({id,nome})=>({id,nome})),permissoes:{conferir:permissoes.includes('conferir'),revisar:permissoes.includes('revisar')},revisao:ds.estado.cfRev};
}
export function prepararCfDireto({tenant:t,ident,entrada,linha,controle,modo,hoje,permissoes,criadoEm}){
 const p=validarConciliacao({...entrada,estabelecimentoId:t},null),{r,base,ref,anterior}=linha;
 exigir(p.acao==='conferir'&&modo.ativa===true&&r.id===p.id&&r.tipo===p.tipo&&r.data===p.data&&r.fonte===p.fonte&&r.revisao===p.revisao&&r.estado!=='recebidos'&&(p.valor===r.previsto||p.motivo.trim()));
 const acao=r.estado==='estornos'?'revisar':'conferir';exigir(permissoes.includes(acao));
 const registro={...base,estado:p.valor===r.previsto?'recebidos':'estornos',conferido:p.valor,revisao:r.revisao+1,autor:ident.nome||ident.email,motivo:p.motivo.trim(),dataConferencia:hoje,eventoId:p.operacaoId};
 const d={esquema:1,estabelecimentoId:t};
 return {registro:{...d,revisao:registro.revisao,operacaoId:p.operacaoId,registro},auditoria:{...d,operacaoId:p.operacaoId,atorUid:ident.uid,acao,intencaoDireta:p,registro,anterior:anterior?.registro??null,fonteRef:ref,versaoPolitica:modo.versao,criadoEm},controle:{...d,revisao:(controle?.revisao??0)+1,ultimaOperacao:p.operacaoId},resultado:{id:p.id,repetida:false,revisao:registro.revisao}};
}
export function repetirCfDireto(d,p,uid,t,permissoes){
 exigir(d?.esquema===1&&d.estabelecimentoId===t&&d.atorUid===uid&&permissoes.includes(d.acao)&&canonFinanceiro(d.intencaoDireta)===canonFinanceiro({...p,estabelecimentoId:t}));return {id:p.id,repetida:true,revisao:d.registro.revisao};
}
