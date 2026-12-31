import {validarCem} from '../../../../../infra/cloudflare/pedidos/src/contas-movimentacoes.mjs';
import {lerIndiceCem,baseIndice,lerMovimentosConciliacao,marcarEstornados,saldoIndiceNaData,TAM_PAGINA_CEM} from '../../../../../infra/cloudflare/pedidos/src/cem-indice.mjs';
import {deslocarDia,filtrarMovimentacoes,extratoConta,resumoMovimentacoes,resumoTransferencias} from './contas-movimentacoes.model.mjs';
import {consultarExtrato} from './extrato-financeiro.model.mjs';
const exigir=x=>{if(!x)throw Error('Dados financeiros temporariamente indisponíveis. Atualize a consulta.');};
const marca=x=>JSON.stringify([x.ativa,x.config,x.versao,x.ordem,x.aplicado,x.capRev,x.cemRev]);
const soma=(a,b)=>{const v=a+b;exigir(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&Number.isSafeInteger(v));return v;};
export function contasCemDireto(d,t){
 exigir(d?.esquema===1&&d.estabelecimentoId===t&&d.secao==='contas'&&Number.isSafeInteger(d.revisao)&&Array.isArray(d.registros)&&d.registros.length<=200);
 const contas=d.registros.map(c=>({id:c.id,nome:c.nome,tipo:c.tipoConta,instituicao:c.instituicao??'',ativo:c.ativo,saldoInicialCentavos:c.saldoInicialCentavos,dataReferencia:c.dataReferencia}));
 exigir(new Set(contas.map(c=>c.id)).size===contas.length);return contas;
}
export async function consultarCemDireto({tenant:t,entrada,ler,listarEfeitos,estado,hoje}){
 const p=validarCem({...entrada,estabelecimentoId:t}),e=await estado();
 exigir(['resumo','pagina'].includes(p.acao)&&e.ativa&&e.config===1&&Number.isSafeInteger(e.ordem)&&Number.isSafeInteger(e.aplicado)&&e.aplicado<=e.ordem);
 const tx={ler:paths=>Promise.all(paths.map(path=>{const [b,id,c,k,...rest]=path.split('/');exigir(b==='estabelecimentos'&&id===t&&!rest.length&&['financeiroCemIndice','financeiroCemMeses','financeiroCemPaginas','financeiroCemEstornos'].includes(c));return ler(c,k);})),listarRazaoCem:()=>{throw Error('Histórico temporariamente indisponível.');}};
 const [cad,cap,cem]=await Promise.all([ler('financeiroApoioEscopo','cem_contas'),ler('financeiroPagarControle','atual'),ler('financeiroCemControle','atual')]);
 exigir((cap?.revisao??0)===e.capRev&&(cem?.revisao??0)===e.cemRev);
 const indice=await lerIndiceCem(tx,t,cap,cem),canon=baseIndice(contasCemDireto(cad,t),hoje,indice,cad.revisao);
 const base={...canon,saldosAtuais:{...canon.saldosAtuais},versao:JSON.stringify([indice.revisao,cad.revisao,hoje,e.versao,e.ordem,e.aplicado])};
 const ms=[],ids=new Set();let n=e.aplicado;
 exigir(e.ordem-n<=2000);
 while(n<e.ordem){
  const xs=await listarEfeitos(n,100);exigir(xs.length>0);
  for(const {id,dados:d} of xs){
   exigir(d?.esquema===1&&d.estabelecimentoId===t&&d.intencaoId===id&&d.ordem===++n&&n<=e.ordem);
   const m=d.movimento;if(m===null)continue;
   exigir(m&&typeof m.id==='string'&&!ids.has(m.id)&&m.data<=hoje&&Array.isArray(m.entradas)&&m.entradas.length>=1&&m.entradas.length<=2&&new Set(m.entradas.map(q=>q.contaId)).size===m.entradas.length);
   ids.add(m.id);for(const q of m.entradas){exigir(base.contas.some(c=>c.id===q.contaId&&m.data>=c.dataReferencia)&&q.centavos!==0);base.saldosAtuais[q.contaId]=soma(base.saldosAtuais[q.contaId],q.centavos);}
   ms.push({...m,ordem:String(indice.revisao+n-e.aplicado).padStart(16,'0')});
  }
 }
 Object.values(base.saldosAtuais).reduce(soma,0);
 await Promise.all(base.contas.map(async c=>{const s=await ler('financeiroContingenciaCemSaldos',c.id);exigir(s?.esquema===1&&s.estabelecimentoId===t&&s.contaId===c.id&&s.ordem<=e.ordem&&s.saldoCentavos===base.saldosAtuais[c.id]);}));
 let r=base;
 if(p.acao==='pagina'){
  exigir(p.versao===base.versao);const f=p.filtros,c=f.contaId?base.contas.find(c=>c.id===f.contaId):null;exigir(f.inicio<=f.fim&&f.fim<=hoje&&(!f.contaId||c)&&(p.modo!=='extrato'||f.inicio>=c.dataReferencia));
  const pendentes=ms.filter(m=>m.data>=f.inicio&&m.data<=f.fim),hist=await lerMovimentosConciliacao(tx,t,indice,canon,f.inicio,f.fim);
  exigir(hist.every(m=>!ids.has(m.id)));
  const reversoes=new Set(ms.map(m=>m.estornoDe).filter(Boolean)),marcados=(await marcarEstornados(tx,t,hist)).map(m=>({...m,estornado:m.estornado||reversoes.has(m.id)}));
  const movimentos=[...marcados,...pendentes.map(m=>({...m,estornado:reversoes.has(m.id)}))];
  let saldoAnterior=null,saldoFinal=null,escopo={...base,movimentos};
  const saldo=async dia=>ms.filter(m=>m.data<=dia).flatMap(m=>m.entradas).filter(q=>q.contaId===c.id).reduce((v,q)=>soma(v,q.centavos),await saldoIndiceNaData(tx,t,indice,canon,c.id,dia));
  if(c){saldoAnterior=f.inicio===c.dataReferencia?c.saldoInicialCentavos:await saldo(deslocarDia(f.inicio,-1));saldoFinal=await saldo(f.fim);escopo={...escopo,abertura:{inicio:f.inicio,fim:f.fim,valores:{[c.id]:f.inicio<=c.dataReferencia?c.saldoInicialCentavos:saldoAnterior}}};}
  let credito=0,debito=0;for(const m of movimentos)for(const q of m.entradas){if(q.centavos>0)credito=soma(credito,q.centavos);else debito=soma(debito,-q.centavos);}
  const paginar=ls=>{const total=ls.length,pagina=Math.min(p.pagina,Math.max(0,Math.ceil(total/TAM_PAGINA_CEM)-1));return {total,pagina,itens:ls.slice(pagina*TAM_PAGINA_CEM,(pagina+1)*TAM_PAGINA_CEM)};};
  if(p.modo==='extrato'){const d=consultarExtrato(escopo,c.id,f);exigir(d?.saldoFinal===saldoFinal);const {total,pagina,itens}=paginar(d.linhas);r={base,total,pagina,extrato:{...d,linhas:itens}};}
  else{const ls=filtrarMovimentacoes(escopo,{...f,transferencias:p.modo==='transferencias'}),{total,pagina,itens}=paginar(ls);r={base,total,pagina,movimentos:itens,resumo:resumoMovimentacoes(escopo,ls,f.contaId),transferencias:resumoTransferencias(ls),saldoAnterior,saldoFinal,saldos:c?extratoConta(escopo,c.id).filter(l=>itens.some(m=>m.id===l.id)):[]};}
 }
 exigir(marca(e)===marca(await estado()));return r;
}
