/** Retomada do ciclo: uma reserva de contingência não se transforma em
 * normal. Só é aceita quando há promoção canônica correspondente, com
 * intenção original íntegra. Não revalida catálogo nem grava qualquer dado. */
import {hashRegistro} from '../../../../apps/web/src/modules/comanda/registroPedido.model.mjs';
import {identidadePedido} from '../../../../apps/web/src/modules/pedidos/contingencia-web.model.mjs';
import {validarSolicitacaoCriacaoV2,intencaoCanonicaV2} from './contrato-criacao-v2.mjs';
import {validarEstruturaPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
export async function reservaPromovidaValida(tenant,id,oficial,reserva,provisorio){
 try{
  const p=validarSolicitacaoCriacaoV2(provisorio.solicitacao);
  return oficial.origemRegistro==='contingencia'&&oficial.versaoContrato===2&&oficial.estabelecimentoId===tenant&&validarEstruturaPedido(oficial).length===0&&
   reserva?.rota==='contingencia'&&reserva.atorUid===oficial.criadoPorUid&&provisorio.tipoRegistro==='contingencia_provisoria'&&provisorio.estadoConciliacao==='conciliado'&&provisorio.estabelecimentoId===tenant&&provisorio.criadoPorUid===oficial.criadoPorUid&&
   Number.isInteger(oficial.numeroPedido)&&oficial.numeroPedido>0&&typeof oficial.caixaSessaoId==='string'&&provisorio.numeroPedido===oficial.numeroPedido&&provisorio.caixaSessaoId===oficial.caixaSessaoId&&
   p.estabelecimentoId===tenant&&p.chaveIdempotencia===oficial.chaveIdempotencia&&p.conferencia.totalEsperadoCentavos===oficial.totalCentavos&&
   provisorio.conciliacao?.situacao==='conciliado'&&provisorio.conciliacao.hashIntencao===oficial.hashIntencao&&
   await identidadePedido(tenant,oficial.criadoPorUid,p.chaveIdempotencia)===id&&await hashRegistro(intencaoCanonicaV2(p))===oficial.hashIntencao;
 }catch{return false;}
}
