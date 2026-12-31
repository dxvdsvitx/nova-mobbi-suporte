/** Projeção por pedido, independente da leitura do razão financeiro. */
import {lerProjecaoIntegrada} from '../pedidos/contingencia-operacional.model.mjs';
import {planejarRecebimento,parcelasValidas} from './recebimentos.model.mjs';
import {montarRecebimentoDireto,canonFinanceiro} from '../../../../../infra/cloudflare/pedidos/src/recebimento-direto-contrato.mjs';
const erro=()=>Error('Não foi possível confirmar o pagamento. Consulte novamente.');
export function pagamentoEfetivoDireto(t,pid,f,s){
 const r=lerProjecaoIntegrada(pid,f,t,'financeira');
 if(!r||r.inconsistente||f.estabelecimentoId!==t)throw erro();
 const e=f.esquemaProjecao===2?f.estimativa:null,total=e?.totalCentavos??f.totalCentavos;
 const base=e?{situacao:'a_confirmar',momento:e.momento,parcelas:e.parcelas,revisaoFinanceira:0}:{situacao:f.pagamento?.situacao,momento:f.pagamento?.momento,parcelas:f.pagamento?.parcelas,revisaoFinanceira:f.pagamento?.revisaoFinanceira??0};
 if(!Number.isSafeInteger(total)||total<1||total>99999999||!['antes','depois'].includes(base.momento)||!['a_confirmar','confirmado','estornado'].includes(base.situacao)||!Array.isArray(base.parcelas))throw erro();
 let pg=base;
 if(s){
  if(s.esquema!==1||s.estabelecimentoId!==t||s.pedidoId!==pid||s.caixaOrigemId!==f.caixaSessaoId||!Number.isSafeInteger(s.pagamento?.revisaoFinanceira)||![1,2].includes(s.pagamento.revisaoFinanceira))throw erro();
  if(s.pagamento.revisaoFinanceira>base.revisaoFinanceira){
   if(s.totalCentavos!==total||s.pagamento.momento!==base.momento||s.pagamento.situacao!==(s.pagamento.revisaoFinanceira===1?'confirmado':'estornado')||!parcelasValidas(s.pagamento.parcelas,total))throw erro();
   pg=s.pagamento;
  }
 }
 return {pedido:{...r,totalCentavos:total,pagamento:pg.situacao,momentoPagamento:pg.momento,parcelas:pg.parcelas,revisaoFinanceira:pg.revisaoFinanceira,pagamentoVerificado:Boolean(!e||s&&pg===s.pagamento),financeiroIndisponivel:false},pg,total};
}
export function prepararRecebimentoDireto({tenant,uid,email,modo,head,entrada,fonte,shadow,caixa,criadoEm,carIntegrado=false}){
 if(!modo?.ativa||!Number.isSafeInteger(modo.versao)||!caixa||!['aberto','fechado'].includes(caixa.situacao)||typeof caixa.sessaoId!=='string')throw erro();
 const {pedido,pg,total}=pagamentoEfetivoDireto(tenant,entrada.pedidoId,fonte,shadow);
 // P1 mantém o preço como previsão; a cobrança registra a declaração do
 // pagamento, nunca a liquidação bancária. A promoção confere o catálogo.
 const nova=planejarRecebimento({...pedido,estadoConciliacao:undefined,pagamento:pg},entrada);
 const p={...entrada,estabelecimentoId:tenant,operacaoId:entrada.pedidoId+'_'+nova.revisaoFinanceira,caixaContextoId:caixa.sessaoId,caixaMovimentoId:caixa.situacao==='aberto'?caixa.sessaoId:null};
 if(p.acao==='estornar')p.motivo=p.motivo.trim();
 if(p.acao==='receber'&&p.origem==='pedidos'&&(caixa.situacao!=='aberto'||caixa.sessaoId!==fonte.caixaSessaoId))throw erro();
 const ordem=(head?.ordem??0)+1,anteriorId=head?.ultimoId??'';
 if(head&&(head.esquema!==2||!Number.isSafeInteger(head.ordem)||head.ordem<1||typeof head.ultimoId!=='string'))throw erro();
 const intent=montarRecebimentoDireto(p,{uid,email,versao:modo.versao,ordem,anteriorId,criadoEm}),id='pedido_'+p.operacaoId;
 const pagamento={situacao:nova.situacao,momento:nova.momento,parcelas:nova.parcelas,revisaoFinanceira:nova.revisaoFinanceira};
 return {id,intent,head:{esquema:2,ordem,ultimoId:id},shadow:{esquema:1,estabelecimentoId:tenant,pedidoId:p.pedidoId,versaoPolitica:modo.versao,ordem,ultimaIntencaoId:id,caixaOrigemId:fonte.caixaSessaoId,totalCentavos:total,pagamento,...(carIntegrado?{recebidoEm:p.acao==='receber'?criadoEm:shadow?.recebidoEm??null,estornadoEm:p.acao==='estornar'?criadoEm:null}:{})},resultado:{id:p.pedidoId,revisaoFinanceira:nova.revisaoFinanceira,repetida:false}};
}
export function conferirRepeticaoDireta(d,entrada,uid,email,t){
 if(!d||d.esquema!==3||d.atorUid!==uid||d.atorEmail!==email||d.estabelecimentoId!==t)throw erro();
 const {operacaoId,caixaContextoId,caixaMovimentoId,...original}=d.entrada;
 const nova={...entrada,estabelecimentoId:t,...(entrada.acao==='estornar'?{motivo:entrada.motivo.trim()}:{})};
 if(canonFinanceiro(original)!==canonFinanceiro(nova))throw erro();
 return {id:entrada.pedidoId,revisaoFinanceira:entrada.revisaoFinanceira+1,repetida:true};
}
