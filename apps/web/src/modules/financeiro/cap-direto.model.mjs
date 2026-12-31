import {criarObrigacoes,liquidar,editarObrigacao,cancelarObrigacao,reverterPagamento,saldo,baixado,pago,mesSomado} from './contas-pagar.model.mjs';
import {vazioCadastros} from './cadastros.model.mjs';
import {validarCapDireto,montarCapDireto} from '../../../../../infra/cloudflare/pedidos/src/cap-direto-contrato.mjs';
import {canonFinanceiro} from '../../../../../infra/cloudflare/pedidos/src/recebimento-direto-contrato.mjs';
import {dataValida} from './periodo.model.mjs';
const erro=()=>Error('Operação temporariamente indisponível. Atualize a consulta.');
const exigir=x=>{if(!x)throw erro();};
const secoes=['fornecedores','pessoas','categorias','contas'];
export function baseCapDireto(t,apoio){
 const base=vazioCadastros();
 for(const secao of secoes){const a=apoio['cap_'+secao];if(!a)continue;exigir(a.esquema===1&&a.estabelecimentoId===t&&a.secao===secao&&a.escopo==='cap'&&Array.isArray(a.registros)&&a.registros.length<=200);base[secao]=a.registros;}
 return base;
}
export function obrigacaoCapEfetiva(t,id,canon,shadow){
 if(canon)exigir(canon.esquema===1&&canon.estabelecimentoId===t&&canon.registro?.id===id&&Number.isSafeInteger(canon.revisao)&&canon.revisao>=1);
 if(shadow)exigir(shadow.esquema===1&&shadow.estabelecimentoId===t&&shadow.obrigacaoId===id&&shadow.obrigacao?.registro?.id===id&&shadow.obrigacao.estabelecimentoId===t&&Number.isSafeInteger(shadow.obrigacao.revisao));
 return shadow&&(!canon||shadow.obrigacao.revisao>canon.revisao)?shadow.obrigacao:canon??null;
}
const separar=x=>{const {itens,documentoCompra,documento,observacoes,desconto,...r}=x;return r;};
const juntar=(o,x)=>({...x,itens:o.itens,documento:o.documento,observacoes:o.observacoes,desconto:o.desconto,...(o.documentoCompra?{documentoCompra:o.documentoCompra}:{}),...(o.encerrada?{serieEncerrada:o.encerrada}:{})});
const doc=(t,x,revisao)=>({esquema:1,estabelecimentoId:t,revisao,registro:separar(x),valor:x.valor,saldo:saldo(x),principal:baixado(x),pago:pago(x)});
export const ACOES_SERIE=['gerar','previsao','encerrar'];
export const LIMITE_SERIE_DIRETA=360;
const semSnapshot=o=>{const {consultaSnapshot,...r}=o;return r;};
export function origemCapEfetiva(canon,primeira,serie){
 const o=canon??primeira?.origemNova??null,s=serie?.origemAtual;
 return s&&(!o||s.revisao>o.revisao)?s:o;
}
export function previaCapDireta(t,o,n,revisao=1){
 exigir(o?.modelo&&Number.isSafeInteger(n)&&n>=1&&n<=120000);
 const x=o.modelo,v=x.repeticao==='parcelada'?Math.floor(x.totalOrigem/x.quantidade)+(n<=x.totalOrigem%x.quantidade?1:0):o.valorAtual;
 const r={...x,id:o.id+'-'+n,numero:n,quantidade:x.repeticao==='parcelada'?x.quantidade:n,vencimento:mesSomado(o.primeiroVencimento,n-1),valor:v,pagamentos:[],cancelamento:null,previsto:x.variavel===true};
 if(r.previsto)r.valorPrevisto=v;
 return doc(t,r,revisao);
}
export function obrigacaoCapCompleta(t,id,canon,shadow,origem,primeira,serie){
 let a=obrigacaoCapEfetiva(t,id,canon,shadow);
 const o=origemCapEfetiva(origem,primeira,serie),n=Number(id.slice(id.lastIndexOf('-')+1));
 const snap=serie?.origemAtual===o?serie.registros?.[n-1]:null;
 if(snap){exigir(snap.registro?.id===id&&snap.estabelecimentoId===t);if(!a||snap.revisao>a.revisao)a=snap;}
 if(a)return a;
 if(!o||!['parcelada','mensal'].includes(o.modelo.repeticao)||n<2||n>o.materializadas||origem&&n<=origem.materializadas)return null;
 return previaCapDireta(t,o,n);
}
export function montarSerieDireta({tenant,entrada,origem,registros,hoje}){
 const p={...entrada,estabelecimentoId:tenant};if(p.acao==='encerrar')p.motivo=p.motivo.trim();
 validarCapDireto(p);exigir(ACOES_SERIE.includes(p.acao)&&origem?.revisao===p.revisao&&origem.modelo.repeticao==='mensal'&&!origem.encerrada);
 const o=semSnapshot(origem),antes=o.materializadas;exigir(antes<=LIMITE_SERIE_DIRETA&&registros.length===antes);
 if(p.acao==='gerar')exigir(p.ate<=hoje);
 if(p.acao==='previsao')exigir(o.modelo.variavel);
 const limite=p.acao==='gerar'?p.ate:hoje,novos=[];
 for(let n=antes+1;n<=120000;n++){const d=mesSomado(o.primeiroVencimento,n-1);if(d>limite||o.fim&&d>o.fim||p.acao==='gerar'&&novos.length===3)break;
  exigir(novos.length<60&&n<=LIMITE_SERIE_DIRETA);novos.push(previaCapDireta(tenant,o,n));}
 if(p.acao==='gerar'&&!novos.length)return {semAlteracao:true,resultado:{origem:o.id,revisao:o.revisao,materializadas:o.materializadas,geradas:0}};
 const lista=registros.map(d=>{
  exigir(d?.registro?.origem===o.id);const x=d.registro;
  if(p.acao==='gerar'||!x.previsto||x.cancelamento||x.pagamentos.length||x.vencimento<=hoje)return d;
  const y=p.acao==='previsao'?{...x,valor:p.valor,valorPrevisto:p.valor}:cancelarObrigacao([x],x.id,p.motivo,hoje)[0];
  return doc(tenant,y,d.revisao+1);
 }).concat(novos);
 const nova={...o,revisao:o.revisao+1,materializadas:antes+novos.length,...(p.acao==='previsao'?{valorAtual:p.valor}:p.acao==='encerrar'?{encerrada:{data:hoje,motivo:p.motivo}}:{})};
 exigir(new TextEncoder().encode(JSON.stringify({nova,lista})).length<600000);
 return {p,origemAtual:nova,registros:lista,resultado:{origem:o.id,revisao:nova.revisao,materializadas:nova.materializadas,repetida:false}};
}
export function prepararCapDireto({tenant,uid,email,modo,head,entrada,origem,canon,shadow,primeira,serie,registros,apoio,hoje,criadoEm,avancado=false,recorrencias=false}){
 const p={...entrada,estabelecimentoId:tenant};
 if(['cancelar','reverter','encerrar'].includes(p.acao))p.motivo=p.motivo.trim();
 validarCapDireto(p);exigir(modo.ativa===true&&dataValida(hoje));
 const ordem=(head?.ordem??0)+1,anteriorId=head?.ultimoId??'',chave='cap_'+p.operacaoId;
 exigir(!head||head.esquema===2&&Number.isSafeInteger(head.ordem)&&head.ordem>0);
 const intent=montarCapDireto(p,{uid,email,versao:modo.versao,ordem,anteriorId,criadoEm});
 const cabeca={id:chave,intent,head:{esquema:2,ordem,ultimoId:chave}};
 let o=origemCapEfetiva(origem,primeira??shadow,serie),r,origemNova=shadow?.origemNova??null,indiceReversao=-1,baseVirtual=null,serieNova=null;
 const documentoSerie=(origemAtual,registros)=>({esquema:1,estabelecimentoId:tenant,origem:p.origem,ordem,ultimaIntencaoId:chave,origemAtual,registros});
 if(ACOES_SERIE.includes(p.acao)){exigir(recorrencias);const q=montarSerieDireta({tenant,entrada:p,origem:o,registros,hoje});return q.semAlteracao?q:{...cabeca,serieNova:documentoSerie(q.origemAtual,q.registros),resultado:q.resultado};}
 const n=p.acao==='criar'?1:p.numero,id=p.origem+'-'+n,base=baseCapDireto(tenant,apoio);
 let a=avancado?obrigacaoCapCompleta(tenant,id,canon,shadow,origem,primeira,serie):obrigacaoCapEfetiva(tenant,id,canon,shadow);
 const snap=serie?.origemAtual===o?serie.registros?.[n-1]:null;
 if(avancado&&p.acao!=='criar'&&!canon&&!shadow&&!snap&&a)baseVirtual=a;
 if(p.acao!=='criar'&&p.revisao===0){
  exigir(recorrencias&&!a&&o?.modelo.repeticao==='mensal'&&!o.encerrada&&o.revisao===p.revisaoOrigem&&n>o.materializadas&&n-o.materializadas<=60);
  const data=mesSomado(o.primeiroVencimento,n-1);exigir(data<=mesSomado(hoje,1)&&(!o.fim||data<=o.fim));a=baseVirtual=previaCapDireta(tenant,o,n,0);
 }
 const baixa=x=>{const conta=base.contas.find(c=>c.id===p.baixa.conta);exigir(conta&&dataValida(conta.dataReferencia)&&conta.dataReferencia<=p.baixa.data);return liquidar([x],base,x.id,{...p.baixa,id:p.operacaoId},hoje)[0];};
 if(p.acao==='criar'){
  exigir(!o&&!a&&(p.entrada.repeticao==='unica'&&p.entrada.tipo==='despesa'||avancado)&&(p.entrada.repeticao!=='mensal'||recorrencias));
  const novos=criarObrigacoes([],base,p.entrada,p.origem,hoje);let x=novos[0];if(x.repeticao==='mensal')x={...x,quantidade:1};
  if(p.baixa)x=baixa(x);
  origemNova={esquema:1,estabelecimentoId:tenant,id:p.origem,revisao:1,modelo:{...separar(x),pagamentos:[]},itens:x.itens,documento:x.documento,observacoes:x.observacoes,desconto:x.desconto,...(x.documentoCompra?{documentoCompra:x.documentoCompra}:{}),primeiroVencimento:x.vencimento,fim:p.entrada.fim||'',materializadas:x.repeticao==='mensal'?1:novos.length,valorAtual:x.totalOrigem,encerrada:null};
  r=doc(tenant,x,1);
 }else{
  exigir(o&&a&&a.revisao===p.revisao&&a.registro.origem===p.origem&&a.registro.numero===n&&(n<=o.materializadas||p.revisao===0));
  const x=juntar(o,a.registro);
  let y;
  if(p.acao==='baixar'){exigir(x.pagamentos.length<100);y=baixa(x);}
  else if(p.acao==='editar'){if(x.previsto)exigir(p.dados.descricao===x.descricao&&p.dados.vencimento===x.vencimento);y=editarObrigacao([x],x.id,p.dados,hoje)[0];}
  else if(p.acao==='cancelar')y=cancelarObrigacao([x],x.id,p.motivo,hoje)[0];
  else {indiceReversao=x.pagamentos.findIndex(q=>q.id===p.pagamentoId&&!q.reversao);exigir(indiceReversao>=0&&x.pagamentos[indiceReversao].data<=hoje);y=reverterPagamento([x],x.id,p.pagamentoId,p.motivo,hoje)[0];}
  r=doc(tenant,y,a.revisao+1);
  if(recorrencias&&o.modelo.repeticao==='mensal')serieNova=documentoSerie({...semSnapshot(o),revisao:o.revisao+1,materializadas:Math.max(o.materializadas,n)},serie?.origemAtual===o?serie.registros:[]);
 }
 return {...cabeca,shadow:{esquema:1,estabelecimentoId:tenant,obrigacaoId:id,ordem,ultimaIntencaoId:chave,origemNova,obrigacao:r,indiceReversao,...(baseVirtual?{baseVirtual}:{})},...(serieNova?{serieNova}:{}),resultado:{origem:p.origem,...(p.acao==='criar'?{materializadas:origemNova.materializadas}:{numero:n}),revisao:r.revisao,repetida:false}};
}
export function repetirCapDireto(d,entrada,uid,email,t,prova=null){
 const p={...entrada,estabelecimentoId:t};if(['cancelar','reverter','encerrar'].includes(p.acao))p.motivo=p.motivo.trim();
 exigir(d?.esquema===3&&d.modulo==='cap'&&d.atorUid===uid&&d.atorEmail===email&&d.estabelecimentoId===t&&canonFinanceiro(d.entrada)===canonFinanceiro(p));
 return {origem:p.origem,...(p.acao==='criar'?{materializadas:p.entrada.repeticao==='parcelada'?p.entrada.parcelas:1}:ACOES_SERIE.includes(p.acao)?(exigir(prova?.contagem===prova?.fim),{materializadas:prova.fim}):{numero:p.numero}),revisao:p.acao==='criar'?1:p.revisao+1,repetida:true};
}
