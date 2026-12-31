import {fretePedidoValido} from '../delivery/frete-pedido.model.mjs';
import {vinculoNumeracao} from '../caixa/caixa-numeracao.model.mjs';
/** Etapa 4.2 — projeção de LEITURA de comandas já gravadas pelo backend.
 * Não calcula cobrança, não autoriza ações e não grava dados no Firestore.
 */
export const PEDIDOS_FILA_PAGINA = 15;
export const PEDIDOS_FILA_SITUACOES = Object.freeze(['novo','confirmado','finalizado','cancelado']);
const ID = /^[A-Za-z0-9_-]{1,128}$/;
export function dataPedidoMs(valor) {
  if (!valor) return null;
  if (typeof valor.toMillis === 'function') {
    const n=valor.toMillis();return Number.isFinite(n)?n:null;
  }
  if (typeof valor.seconds==='number' && Number.isFinite(valor.seconds))return valor.seconds*1000 + Math.floor((valor.nanoseconds||0)/1e6);
  if (typeof valor==='string') { const n=Date.parse(valor);return Number.isFinite(n)?n:null; }
  return null;
}
const texto=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
const centavos=v=>Number.isSafeInteger(v)&&v>=0&&v<=99_999_999;
/** Valores, itens e nomes são snapshots do servidor, jamais preços do Web. */
export function normalizarResumoPedido(id,origem,semValores=false) {
  if (typeof id!=='string'||!ID.test(id)||!origem||typeof origem!=='object'||!PEDIDOS_FILA_SITUACOES.includes(origem.situacao)||
    (!semValores&&!centavos(origem.totalCentavos))||!Array.isArray(origem.itens)||origem.itens.length<1||origem.itens.length>40)return null;
  if(semValores){
    const somente=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k));
    if(origem.esquemaProjecao!==1||origem.origem!=='local'||!somente(origem,['esquemaProjecao','origem','estabelecimentoId','situacao','versao','criadoEm','atualizadoEm','numeroPedido','caixaSessaoId','atendimento','itens','motivoCancelamento'])||
      !somente(origem.atendimento,['tipo','referencia','previsao','observacoesCozinha'])||
      origem.itens.some(i=>!somente(i,['nome','quantidade','variacao','escolhas'])||(i.variacao!==null&&!somente(i.variacao,['nome']))||!Array.isArray(i.escolhas)||i.escolhas.some(e=>!somente(e,['nome','quantidade']))))return null;
  }
  let numeracao;try{numeracao=vinculoNumeracao(origem);}catch{return null;}
  const itens=[];
  for(const item of origem.itens){
    if(!item||typeof item!=='object'||typeof item.nome!=='string'||!item.nome.trim()||item.nome.length>120||
      !Number.isSafeInteger(item.quantidade)||item.quantidade<1||item.quantidade>99||
      (!semValores&&(!centavos(item.unitarioCentavos)||!centavos(item.subtotalCentavos)||item.quantidade*item.unitarioCentavos!==item.subtotalCentavos))||
      !Array.isArray(item.escolhas)||item.escolhas.length>24)return null;
    const escolhas=[];
    for(const op of item.escolhas){
      if(!op||typeof op.nome!=='string'||!op.nome.trim()||op.nome.length>120)return null;
      escolhas.push({nome:op.nome,quantidade:Number.isSafeInteger(op.quantidade)&&op.quantidade>0?op.quantidade:1});
    }
    itens.push({nome:item.nome,quantidade:item.quantidade,...(semValores?{}:{subtotalCentavos:item.subtotalCentavos}),variacao:typeof item.variacao?.nome==='string'?item.variacao.nome:null,escolhas});
  }
  if(!semValores&&origem.frete!==undefined&&(!fretePedidoValido(origem.frete)||origem.atendimento?.tipo!=='entrega'))return null;
  if(!semValores&&itens.reduce((acc,i)=>acc+i.subtotalCentavos,0)+(origem.frete?.valorCentavos??0)!==origem.totalCentavos)return null;
  const a=origem.atendimento;
  // Apenas campos explícitos, no resumo de leitura autorizado.
  // Não propagar mapas brutos, telefone, endereço ou outros dados pessoais.
  const atendimento=['local','retirada','entrega'].includes(a?.tipo)?{
    tipo:a.tipo,referencia:a.tipo==='local'?texto(a.referencia,120):'',
    previsao:a.tipo==='retirada'?texto(a.previsao,5):'',
    bairro:a.tipo==='entrega'?texto(a.bairro,100):'',
    observacoesCozinha:texto(a.observacoesCozinha,400)
  }:null;
  const pg=origem.pagamento;
  const momentoPagamento=['antes','depois'].includes(pg?.momento)?pg.momento:null;
  const metodos=['dinheiro','debito_presencial','credito_presencial','credito_online','pix_online','pix_presencial'];
  const parcelas=(momentoPagamento==='antes'||Number.isSafeInteger(pg?.revisaoFinanceira))&&Array.isArray(pg.parcelas)&&pg.parcelas.length<=2?pg.parcelas.filter(x=>x&&metodos.includes(x.metodo)&&centavos(x.valorCentavos)&&x.valorCentavos>0).map(x=>({metodo:x.metodo,valorCentavos:x.valorCentavos})):[];
  return {id,...numeracao,atendimento,...(semValores?{}:{momentoPagamento,parcelas,totalCentavos:origem.totalCentavos,...(origem.frete?{frete:origem.frete}:{}),...(Number.isSafeInteger(pg?.revisaoFinanceira)?{revisaoFinanceira:pg.revisaoFinanceira}:{})}),situacao:origem.situacao,itens,
    criadoEmMs:dataPedidoMs(origem.criadoEm),atualizadoEmMs:dataPedidoMs(origem.atualizadoEm),
    versao:Number.isSafeInteger(origem.versao)?origem.versao:1,
    ...(origem.situacao==='cancelado'&&typeof origem.motivoCancelamento==='string'?{motivoCancelamento:texto(origem.motivoCancelamento,120),...(!semValores?{comentarioCancelamento:texto(origem.comentarioCancelamento,300)}:{})}:{}),
    ...(semValores?{}:{pagamento:typeof origem.pagamento?.situacao==='string'?origem.pagamento.situacao:'nao_informado'})};
}
/** O primeiro snapshot do SERVIDOR é silencioso, inclusive após cache local.
 * Uma entrada antiga reintroduzida por limite/paginação não é alerta novo.
 */
export function decidirAlertasFila({inicial,anteriorMaisRecente,alteracoes,situacao}={}) {
  if(inicial||!['novo','finalizado'].includes(situacao)||!Array.isArray(alteracoes))return [];
  const candidatos=[];
  for(const alteracao of alteracoes){
    if(alteracao.tipo!=='added'||alteracao.pedido?.situacao!==situacao)continue;
    const t=situacao==='novo'?alteracao.pedido.criadoEmMs:alteracao.pedido.atualizadoEmMs;
    if(!Number.isFinite(t) || (Number.isFinite(anteriorMaisRecente)&&t<=anteriorMaisRecente))continue;
    candidatos.push({tipo:situacao==='novo'?'novo':'finalizado',id:`${situacao}:${alteracao.pedido.id}:${alteracao.pedido.versao}:${t}`});
  }
  return candidatos;
}
export function maiorDataFila(lista,situacao){
  if(!Array.isArray(lista))return null;
  const datas=lista.map(p=>situacao==='novo'?p.criadoEmMs:p.atualizadoEmMs).filter(n=>Number.isFinite(n));
  return datas.length?Math.max(...datas):null;
}
export function formatoValorPedido(cent){return Number.isSafeInteger(cent)?(cent/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'—';}

/** Número real da sessão; sufixo técnico jamais apresentado como número de pedido. */
export function rotuloPedidoFila(p){return Number.isInteger(p.numeroPedido)?`Pedido nº ${String(p.numeroPedido).padStart(3,'0')}`:`Pedido anterior ao caixa · ${p.id.slice(-8).toUpperCase()}`;}

/** Apresentação financeira, não autorização nem inferência de recebimento/estorno.
 * A conciliação comercial é independente de pagamento e continua visível no cancelamento.
 * Estados futuros de estorno só serão exibidos quando explicitamente fornecidos pelo backend.
 */
export function pillFinanceiraPedido(p,semValores=false){
  if(semValores||!p)return null;
  if(p.financeiroIndisponivel)return {rotulo:'Pagamento indisponível',tom:'neutral'};
  if(p.estadoConciliacao==='pendente'&&!p.pagamentoVerificado)return p.situacao==='cancelado'?null:{rotulo:p.estimativa?.momentoPagamento==='depois'?'A receber':'A confirmar',tom:'warning'};
  switch(p.pagamento){
    case 'a_confirmar':return p.situacao==='cancelado'?null:{rotulo:p.momentoPagamento==='depois'?'A receber':p.parcelas?.some(x=>x.metodo==='pix_online')?'Aguardando Pix':'A confirmar',tom:'warning'};
    case 'nao_pago':return p.situacao==='cancelado'?null:{rotulo:'Não pago',tom:'neutral'};
    case 'confirmado':return p.situacao==='cancelado'&&p.revisaoFinanceira===1?{rotulo:'Estorno pendente',tom:'warning'}:{rotulo:'Pago',tom:'success'};
    case 'estorno_pendente':return {rotulo:'Estorno pendente',tom:'warning'};
    case 'estornado':return {rotulo:'Estornado',tom:'neutral'};
    default:return {rotulo:'Não informado',tom:'neutral'};
  }
}
