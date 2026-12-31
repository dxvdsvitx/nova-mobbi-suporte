import {montarCarDireto} from '../../../../../infra/cloudflare/pedidos/src/car-direto-contrato.mjs';
import {canonFinanceiro} from '../../../../../infra/cloudflare/pedidos/src/recebimento-direto-contrato.mjs';
import {planejarLiquidacaoPedido} from '../../../../../infra/cloudflare/pedidos/src/car-pedidos-liquidacao.mjs';
import {pagamentoEfetivoDireto} from './recebimento-direto.model.mjs';
import {dataPedidoMs} from '../pedidos/pedidosFila.model.mjs';
import {dataValida,janelaFinanceira} from './periodo.model.mjs';
export const COLECAO_REPASSES_DIRETOS='financeiroContingenciaRepasses';
const erro=()=>Error('Repasse indisponível. Atualize a consulta.');
const exigir=x=>{if(!x)throw erro();};
export const diaRecebido=d=>{const ms=dataPedidoMs(d);exigir(Number.isFinite(ms));return janelaFinanceira('America/Rio_Branco',new Date(ms)).hoje;};
export function planoEfetivoRepasse({tenant,pid,fonte,pagamento,canon,shadow,condicoes}){
 const {pg,total}=pagamentoEfetivoDireto(tenant,pid,fonte,pagamento);
 if(pg.situacao==='a_confirmar')return null;
 let plano,revisao=canon?.revisaoRepasses??0;
 if(canon){
  exigir(canon.esquema===1&&canon.estabelecimentoId===tenant&&canon.pedidoId===pid&&canon.plano?.totalCentavos===total&&Array.isArray(canon.plano.parcelas));plano=canon.plano;
 }else{
  exigir(pagamento?.recebidoEm&&condicoes?.esquema===1&&condicoes.estabelecimentoId===tenant);
  plano=planejarLiquidacaoPedido({parcelas:pg.parcelas,totalCentavos:total,formas:condicoes.formas,contas:condicoes.contas,hoje:diaRecebido(pagamento.recebidoEm)});
 }
 let parcelas=plano.parcelas;
 if(shadow&&shadow.revisaoRepasses>revisao){
  exigir(shadow.esquema===1&&shadow.estabelecimentoId===tenant&&shadow.pedidoId===pid&&Number.isSafeInteger(shadow.revisaoRepasses)&&shadow.atualizacoes&&Object.keys(shadow.atualizacoes).every(k=>['0','1'].includes(k)&&Number(k)<parcelas.length));
  parcelas=parcelas.map((p,i)=>({...p,...(shadow.atualizacoes[String(i)]??{})}));revisao=shadow.revisaoRepasses;
 }
 if(pg.situacao==='estornado')parcelas=parcelas.map(p=>p.metodo==='dinheiro'&&p.estado==='liquidada'?{...p,estado:'devolvida',devolvidaEm:pagamento?.estornadoEm?diaRecebido(pagamento.estornadoEm):canon?.data}:p);
 return {revisao,parcelas};
}
export function prepararRepasseDireto({tenant,uid,email,modo,head,entrada,fonte,pagamento,canon,shadow,condicoes,hoje,criadoEm}){
 const p={...entrada,estabelecimentoId:tenant,motivo:entrada.motivo.trim()};
 exigir(modo.ativa===true&&dataValida(hoje)&&['liquidar-parcela','devolver-parcela'].includes(p.acao));
 const {pg}=pagamentoEfetivoDireto(tenant,p.pedidoId,fonte,pagamento);
 exigir(pg.situacao==='confirmado'&&pg.revisaoFinanceira===1);
 const plano=planoEfetivoRepasse({tenant,pid:p.pedidoId,fonte,pagamento,canon,shadow,condicoes});
 exigir(plano?.revisao===p.revisaoRepasses);
 const q=plano.parcelas[p.parcela];exigir(q&&q.metodo!=='dinheiro');
 const mid='cem_repasse_'+p.operacaoId,liquidar=p.acao==='liquidar-parcela',cancelar=!liquidar&&q.estado==='aguardando';
 let nova;
 if(liquidar){
  exigir(q.estado==='aguardando'&&p.valorCentavos>0&&p.valorCentavos<=q.brutoCentavos);
  nova={estado:'liquidada',liquidadaEm:hoje,valorLiquidadoCentavos:p.valorCentavos,taxaEfetivaCentavos:q.brutoCentavos-p.valorCentavos,movimentoId:mid};
 }else{
  exigir(fonte.situacao==='cancelado'&&(cancelar?p.valorCentavos===0:q.estado==='liquidada'&&p.valorCentavos>0&&p.valorCentavos<=q.brutoCentavos));
  nova={estado:cancelar?'cancelada':'devolvida',devolvidaEm:hoje,valorDevolvidoCentavos:p.valorCentavos,...(cancelar?{}:{movimentoDevolucaoId:mid})};
 }
 if(!cancelar)exigir(condicoes?.contasPorId?.[q.contaId]?.dataReferencia<=hoje);
 const ordem=(head?.ordem??0)+1,anteriorId=head?.ultimoId??'';
 exigir(!head||head.esquema===2&&Number.isSafeInteger(head.ordem)&&head.ordem>0);
 const intent=montarCarDireto(p,{uid,email,versao:modo.versao,ordem,anteriorId,criadoEm}),id='car_'+p.operacaoId;
 const anterior=shadow&&shadow.revisaoRepasses>(canon?.revisaoRepasses??0)?shadow.atualizacoes:{};
 const atualizacoes={...anterior,[p.parcela]:{...(anterior[p.parcela]??{}),...nova}};
 return {id,intent,head:{esquema:2,ordem,ultimoId:id},shadow:{esquema:1,estabelecimentoId:tenant,pedidoId:p.pedidoId,ordem,ultimaIntencaoId:id,revisaoRepasses:p.revisaoRepasses+1,atualizacoes},resultado:{id:p.pedidoId,revisao:p.revisaoRepasses+1,estado:nova.estado,repetida:false}};
}
export function repetirRepasseDireto(d,entrada,uid,email,t){
 const p={...entrada,estabelecimentoId:t,motivo:entrada.motivo.trim()};
 exigir(d?.esquema===3&&d.modulo==='car'&&d.atorUid===uid&&d.atorEmail===email&&d.estabelecimentoId===t&&canonFinanceiro(d.entrada)===canonFinanceiro(p));
 return {id:p.pedidoId,revisao:p.revisaoRepasses+1,estado:p.acao==='liquidar-parcela'?'liquidada':p.valorCentavos?'devolvida':'cancelada',repetida:true};
}
