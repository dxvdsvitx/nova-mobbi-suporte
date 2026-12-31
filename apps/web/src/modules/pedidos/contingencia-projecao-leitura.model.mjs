/** 3H.2C.1B.4 — leitor experimental, sem ligação com as filas reais.
 * A partição deve vir da autorização efetiva, nunca do próprio documento.
 * Não autoriza leitura no Firebase nem valida preços comerciais.
 */
import {normalizarResumoPedido,dataPedidoMs} from './pedidosFila.model.mjs';
const pid=/^p_[a-f0-9]{48}$/;
const chaves=(obj,lista)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>lista.includes(k));
const campos=['esquemaProjecao','origem','estabelecimentoId','situacao','versao','criadoEm','atualizadoEm','numeroPedido','caixaSessaoId','atendimento','itens','motivoCancelamento'];
const camposItem=['nome','quantidade','variacao','escolhas'];
const centavos=n=>Number.isSafeInteger(n)&&n>=0&&n<=99_999_999;
export function normalizarProjecaoContingencia(id,d,{tenant,sessao,particao}={}){
 if(typeof id!=='string'||!pid.test(id)||!tenant||!sessao||!['operacional','financeira'].includes(particao)||!d||d.estadoConciliacao!=='pendente'||d.estabelecimentoId!==tenant||d.caixaSessaoId!==sessao||d.esquemaProjecao!==1||d.origem!=='local'||d.situacao!=='novo'||d.versao!==1||!Number.isFinite(dataPedidoMs(d.criadoEm))||!Number.isFinite(dataPedidoMs(d.atualizadoEm)))return null;
 // Este contrato cobre somente a criação. Transições serão homologadas depois.
 const financeira=particao==='financeira';
 if(!chaves(d,[...campos,'estadoConciliacao',...(financeira?['totalCentavos','pagamento','frete']:[])])||Object.hasOwn(d,'motivoCancelamento')||!chaves(d.atendimento,['tipo','referencia','previsao','observacoesCozinha'])||!Array.isArray(d.itens)||d.itens.some(i=>!chaves(i,[...camposItem,...(financeira?['unitarioCentavos','subtotalCentavos']:[])])||!Array.isArray(i.escolhas)||i.escolhas.some(e=>!chaves(e,['nome','quantidade'])||!Number.isSafeInteger(e.quantidade)||e.quantidade<1||e.quantidade>50)||!(i.variacao===null||(chaves(i.variacao,['nome'])&&typeof i.variacao.nome==='string'&&i.variacao.nome.trim()&&i.variacao.nome.length<=120))))return null;
 const {estadoConciliacao,...base}=d;
 let estimativa, frete;
 if(financeira){
  const pg=d.pagamento;
  if(!chaves(pg,['situacao','momento','parcelas'])||pg.situacao!=='a_confirmar'||!['antes','depois'].includes(pg.momento)||!Array.isArray(pg.parcelas)||!centavos(d.totalCentavos)||d.totalCentavos===0||d.itens.some(i=>!centavos(i.unitarioCentavos)||!centavos(i.subtotalCentavos)||i.unitarioCentavos*i.quantidade!==i.subtotalCentavos))return null;
  const metodos=['dinheiro','debito_presencial','credito_presencial','credito_online','pix_online','pix_presencial'];
  if(pg.momento==='depois'?pg.parcelas.length!==0:pg.parcelas.length<1||pg.parcelas.length>2||pg.parcelas.some(p=>!chaves(p,['metodo','valorCentavos'])||!metodos.includes(p.metodo)||!centavos(p.valorCentavos)||p.valorCentavos===0)||new Set(pg.parcelas.map(p=>p.metodo)).size!==pg.parcelas.length||pg.parcelas.reduce((s,p)=>s+p.valorCentavos,0)!==d.totalCentavos)return null;
  const r=normalizarResumoPedido(id,base);if(!r||!r.atendimento||r.numeroPedido===undefined)return null;
  // Não devolver totalCentavos, parcelas ou pagamento como se fossem oficiais.
  estimativa={totalPrevistoCentavos:r.totalCentavos,subtotaisPrevistosCentavos:r.itens.map(i=>i.subtotalCentavos),momentoPagamento:r.momentoPagamento,parcelasPrevistas:r.parcelas};
  frete=r.frete;delete base.totalCentavos;delete base.pagamento;delete base.frete;
  base.itens=d.itens.map(({unitarioCentavos,subtotalCentavos,...i})=>i);
 }
 const r=normalizarResumoPedido(id,base,true);
 if(!r||!r.atendimento||r.numeroPedido===undefined)return null;
 return {...r,estadoConciliacao,...(financeira?{estimativa,...(frete?{frete}:{})}: {})};
}
