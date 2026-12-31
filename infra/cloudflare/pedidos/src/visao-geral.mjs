import {leituraContingenciaLocal} from './contingencia-financeira-leitura.mjs';
/** Projeção somente leitura no laboratório ou piloto autorizado, uma transação consistente.
 * Regime de caixa: entradas/saídas efetivas do razão CEM; transferências, saldo inicial
 * e ajustes patrimoniais não são receitas/despesas. Estornos financeiros são fluxo inverso
 * na data efetiva, nunca reescrevem o período original. */
import {FalhaPedido} from './operacao.mjs';
import {lerIndiceCem,baseIndice,lerMovimentosConciliacao} from './cem-indice.mjs';
import {projetarMovimentos,projetarRepasses,sobreporConferencia} from './conciliacao-financeira.mjs';
import {avaliarPermissaoPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {permissoesDoVinculo,permissaoConcedida} from '../../../../apps/web/src/modules/usuarios/permissoes.model.mjs';
import {janelaFinanceira,dataValida,somarDias} from '../../../../apps/web/src/modules/financeiro/periodo.model.mjs';
import {agendaPagar,saldo} from '../../../../apps/web/src/modules/financeiro/contas-pagar.model.mjs';
const TENANT='tenant-cap-ficticio',PERM='financeiro.visao-geral.consultar';
const PILOTO='0MDFf7OZb2iDZSBPABP5';
export const ROTA_VISAO_GERAL='/v2/financeiro/visao-geral';
export const ROTA_VISAO_GERAL_LOCAL='/v2/financeiro/visao-geral-local';
const exigir=(ok,m='Dados financeiros inconsistentes.',status=409)=>{if(!ok)throw new FalhaPedido(status,m,'visao_geral');};
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const doc=(x,t)=>x?.esquema===1&&x.estabelecimentoId===t;
const soma=xs=>xs.reduce((a,b)=>{const n=a+b;exigir(Number.isSafeInteger(b)&&Number.isSafeInteger(n));return n;},0);
const mesAnterior=d=>somarDias(d.slice(0,7)+'-01',-1);
const dias=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)+1;
const fmt=d=>d.split('-').reverse().join('/');
export function intervalosVisao(hoje,p){
 exigir(dataValida(hoje)&&['mes','semana','anterior'].includes(p),'Período inválido.',400);
 const fimAnt=mesAnterior(hoje),iniAnt=fimAnt.slice(0,7)+'-01';let inicio,fim,compararInicio,compararFim;
 if(p==='semana'){inicio=somarDias(hoje,-6);fim=hoje;compararInicio=somarDias(inicio,-7);compararFim=somarDias(inicio,-1);}
 else if(p==='anterior'){inicio=iniAnt;fim=fimAnt;compararFim=mesAnterior(inicio);compararInicio=compararFim.slice(0,7)+'-01';}
 else{inicio=hoje.slice(0,7)+'-01';fim=hoje;compararInicio=iniAnt;compararFim=iniAnt.slice(0,8)+String(Math.min(Number(hoje.slice(-2)),Number(fimAnt.slice(-2)))).padStart(2,'0');}
 const n=dias(inicio,fim),passo=Math.ceil(n/(p==='anterior'?4:3)),grupos=[];
 for(let d=inicio;d<=fim;d=somarDias(d,passo)){const ate=[somarDias(d,passo-1),fim].sort()[0];grupos.push({inicio:d,fim:ate,rotulo:d.slice(0,7)===ate.slice(0,7)?`${d.slice(-2)}–${ate.slice(-2)}`:`${fmt(d).slice(0,5)}–${fmt(ate).slice(0,5)}`});}
 return {inicio,fim,compararInicio,compararFim,grupos};
}
export function fluxosVisao({movimentos,obrigacoes,planos}){
 const cap=new Map(obrigacoes.map(x=>[x.id,x])),vendas=new Set(planos.flatMap(({id,dados:d})=>[`cem_pedido_${id}_1`,...d.plano.parcelas.flatMap(q=>[q.movimentoId].filter(Boolean))])),porId=new Map(movimentos.map(m=>[m.id,m]));
 exigir(porId.size===movimentos.length&&cap.size===obrigacoes.length);
 const fluxos=[];for(const m of movimentos){
  if(m.tipo==='transferencia'||m.tipo==='ajuste')continue;
  if(m.origem==='estorno'){const original=porId.get(m.estornoDe);exigir(original,'Movimento original ausente.');if(['transferencia','ajuste'].includes(original.tipo))continue;}
  const n=soma(m.entradas.map(e=>e.centavos));if(!n)continue;
  let categoria=n>0?(vendas.has(m.id)?0:1):2;
  if(n<0&&m.origem==='pagar'){const x=cap.get(m.descricao.replace(/^Pagamento · /,''));exigir(x,'Obrigação de pagamento ausente.');categoria=x.tipo==='compra'?0:/^(despesas )?operacionais$/i.test(x.nomeCategoria??'')?1:2;}
  fluxos.push({data:m.data,n,categoria});
 }
 return fluxos;
}
export function alertasVisao({hoje,obrigacoes,receitas,pendenciasPedidos,conferencias}){
 const abertos=[...receitas,...pendenciasPedidos],agenda=agendaPagar(obrigacoes,hoje);
 return {receber:soma(abertos.map(x=>x.totalCentavos)),receberQtd:abertos.length,receberVencidos:abertos.filter(x=>x.vencimento&&x.vencimento<hoje).length,vencidos:agenda.vencido.valor,vencidosQtd:agenda.vencido.quantidade,semana:agenda.semana.valor,semanaQtd:agenda.semana.quantidade,movimentos:conferencias.filter(x=>x.tipo==='movimentacoes'&&x.estado==='pendentes').length,repasses:conferencias.filter(x=>x.tipo==='repasses'&&x.estado==='pendentes').length};
}
export function calcularVisaoAgregada({hoje,periodo,contas,fluxos,alertas}){
 const i=intervalosVisao(hoje,periodo);
 const entre=(d,a,b)=>d>=a&&d<=b,fs=fluxos.filter(f=>entre(f.data,i.inicio,i.fim)),entradas=i.grupos.map(g=>soma(fs.filter(f=>f.n>0&&entre(f.data,g.inicio,g.fim)).map(f=>f.n))),saidas=i.grupos.map(g=>soma(fs.filter(f=>f.n<0&&entre(f.data,g.inicio,g.fim)).map(f=>-f.n)));
 const totalEntradas=soma(entradas),totalSaidas=soma(saidas),resultado=totalEntradas-totalSaidas,anterior=soma(fluxos.filter(f=>entre(f.data,i.compararInicio,i.compararFim)).map(f=>f.n));
 const comp=(nomes,positivo)=>nomes.map((nome,k)=>({nome,valor:soma(fs.filter(f=>(positivo?f.n>0:f.n<0)&&f.categoria===k).map(f=>Math.abs(f.n)))}));
 return {hoje,datas:`${fmt(i.inicio)} a ${fmt(i.fim)}`,comparacao:`${fmt(i.compararInicio)} a ${fmt(i.compararFim)}`,grupos:i.grupos.map(g=>g.rotulo),entradas,saidas,totalEntradas,totalSaidas,resultado,variacao:anterior>0?(resultado-anterior)/anterior*100:null,receitas:comp(['Vendas','Outras receitas'],true),despesas:comp(['Compras','Operacionais','Outras'],false),contas,saldo:soma(contas.map(c=>c.valor)),alertas};
}
export function calcularVisao(args){return calcularVisaoAgregada({...args,fluxos:fluxosVisao(args),alertas:alertasVisao(args)});}
export function validarVisaoGeral(p){
 exigir(p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).length===3&&id(p.estabelecimentoId)&&p.acao==='resumo'&&p.periodo==='todos','Solicitação inválida.',400);return p;
}
export async function fontesVisaoGeral(tx,ident,p,{uidResponsavel,agora=new Date()}={}){
 const piloto=tx.visaoGeralPilotoTenant===PILOTO&&tx.conciliacaoPilotoTenant===PILOTO&&tx.carPilotoTenant===PILOTO;
 const laboratorio=tx.carLaboratorio===true&&tx.carPedidosLaboratorio===true;
 exigir(tx.cemIndexado===true&&(laboratorio||piloto),'Visão geral indisponível.',503);
 exigir(p?.estabelecimentoId===(piloto?PILOTO:TENANT),'Estabelecimento não autorizado.',403);validarVisaoGeral(p);
 exigir(id(ident?.uid)&&typeof ident.email==='string'&&/^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(ident.email)&&ident.email===ident.email.toLowerCase(),'Acesso negado.',403);
 const t=p.estabelecimentoId,b=`estabelecimentos/${t}`,[v,e,plano,c,infra,cad,cap,cem,caixa]=await tx.ler([`acessosWeb/${ident.uid}`,b,`planosWeb/${t}`,`convitesWeb/${ident.email}`,'infraestrutura/pedidosContingencia',`${b}/financeiroCadastros/contas`,`${b}/financeiroPagarControle/atual`,`${b}/financeiroCemControle/atual`,`${b}/caixaControle/atual`]);
 const dono=ident.uid===uidResponsavel&&v?.gestaoWeb!==true&&v?.revogado!==true&&avaliarPermissaoPedido({autenticacao:ident,vinculo:v,estabelecimento:e,plano},t,'consultar').permitido;
 const col=v?.uid===ident.uid&&v?.email===ident.email&&v?.estabelecimentoId===t&&v?.revogado!==true&&e?.situacao==='ativo'&&['essencial','plus','pro'].includes(e.plano)&&plano?.estabelecimentoId===t&&plano?.plano===e.plano;
 exigir(dono||col&&permissaoConcedida(permissoesDoVinculo(v,c),PERM),'Acesso negado.',403);exigir(infra?.ativa===false||leituraContingenciaLocal(tx,infra,'visao-geral',p.acao),'Visão geral indisponível em contingência.',409);
 const hoje=janelaFinanceira(plano.fusoHorario,agora).hoje;
 exigir(!cad||doc(cad,t)&&cad.secao==='contas'&&Array.isArray(cad.registros)&&cad.registros.length<=200);
 const contas=(cad?.registros??[]).map(x=>{exigir(id(x.id)&&typeof x.nome==='string'&&Number.isSafeInteger(x.saldoInicialCentavos)&&dataValida(x.dataReferencia));return {...x,tipo:x.tipoConta};});exigir(new Set(contas.map(x=>x.id)).size===contas.length);
 const indice=await lerIndiceCem(tx,t,cap,cem),base=baseIndice(contas,hoje,indice,cad?.revisao??0),inicio=indice.meses.slice().sort()[0];
 const movimentos=inicio&&inicio+'-01'<=hoje?await lerMovimentosConciliacao(tx,t,indice,base,inicio+'-01',hoje):[];
 const [receitasDocs,planos,conf,pedidos]=await Promise.all([tx.listarConciliacaoLocal(t,'financeiroCarReceitas',1001),tx.listarConciliacaoLocal(t,'financeiroCarPedidos',1001),tx.listarConciliacaoLocal(t,'financeiroConciliacaoRegistros',2001),tx.listarPedidosCarLocal(t)]);
 exigir(receitasDocs.length<=1000&&planos.length<=1000&&conf.length<=2000,'Volume acima do limite seguro da consulta.',503);
 const obrigacoes=[];let cursor;for(;;){const ds=await tx.listarContasPagar(t,'financeiroPagarObrigacoes',241,undefined,cursor);for(const d of ds){exigir(doc(d,t)&&id(d.registro?.id)&&['compra','despesa'].includes(d.registro.tipo)&&dataValida(d.registro.vencimento)&&Number.isSafeInteger(d.saldo)&&d.saldo===saldo(d.registro));obrigacoes.push(d.registro);}exigir(obrigacoes.length<=1000,'Volume de compromissos acima do limite seguro da consulta.',503);if(ds.length<241)break;const proximo=ds.at(-1).registro.id;exigir(!cursor||proximo>cursor);cursor=proximo;}
 exigir(!caixa||['aberto','fechado'].includes(caixa.situacao),'Caixa inconsistente.');
 const receitas=receitasDocs.filter(x=>x.dados.estado==='pendentes').map(({dados:d})=>{exigir(dataValida(d.vencimento)&&Number.isSafeInteger(d.totalCentavos)&&d.totalCentavos>0);return d;});
 const pendenciasPedidos=pedidos.filter(({dados:d})=>d.situacao==='finalizado'&&d.pagamento?.situacao==='a_confirmar'&&!(caixa?.situacao==='aberto'&&caixa.sessaoId===d.caixaSessaoId)).map(({dados:d})=>{exigir(Number.isSafeInteger(d.totalCentavos)&&d.totalCentavos>0);return {totalCentavos:d.totalCentavos};});
 const mapa=new Map(conf.map(x=>[x.id,x.dados])),originais=[...await projetarMovimentos(movimentos,contas),...await projetarRepasses(planos,contas,t)],conferencias=originais.map(r=>sobreporConferencia(r,mapa.get(r.id),t));
 return {hoje,contas:contas.map(c=>({id:c.id,nome:c.nome,valor:base.saldosAtuais[c.id]})),movimentos,obrigacoes,receitas,pendenciasPedidos,planos,conferencias};
}
export async function operarVisaoGeral(tx,ident,p,opts){
 const fontes=await fontesVisaoGeral(tx,ident,p,opts);
 return Object.fromEntries(['mes','semana','anterior'].map(periodo=>[periodo,calcularVisao({...fontes,periodo})]));
}
