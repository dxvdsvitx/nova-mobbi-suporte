import {reservaPromovidaValida} from './reserva-promovida.mjs';
/** V119 — recuperação sob demanda, sem PII e sem varredura. */
import {FalhaPedido} from './operacao.mjs';
import {avaliarPermissaoPedido,idPedidosValido,PEDIDOS_SITUACOES,PEDIDOS_MAX_TOTAL_CENTAVOS} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {vinculoNumeracao} from '../../../../apps/web/src/modules/caixa/caixa-numeracao.model.mjs';
export const ROTA_CONCILIACAO='/v2/pedidos/conciliar';
export function validarConciliacao(v){
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==2||!idPedidosValido(v.estabelecimentoId)||typeof v.chaveIdempotencia!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v.chaveIdempotencia))throw new FalhaPedido(400,'Tentativa inválida.','pedido_invalido');
  return v;
}
/** Se ainda não existe, sela o mesmo ID com precondição de inexistência.
 * Um POST atrasado nunca poderá criar o pedido após o selo. Se já existe,
 * devolve apenas comprovante. Nunca cancela um pedido registrado. */
export async function conciliarPedidoV2(tx,identidade,entrada,{gerarId,integracao3H2=false,contingenciaIntegrada=false}){
  if(!idPedidosValido(identidade?.uid)||typeof identidade.email!=='string')throw new FalhaPedido(401,'Sessão inválida.','sem_sessao');
  const p=validarConciliacao(entrada),id=p.estabelecimentoId,base=`estabelecimentos/${id}`;
  const pedidoId=await gerarId(`${identidade.uid}|${p.chaveIdempotencia}`),local=`${base}/pedidos/${pedidoId}`;
  if(!/^p_[a-f0-9]{48}$/.test(pedidoId))throw Error('ID inválido');
  const docs=await tx.ler([`acessosWeb/${identidade.uid}`,base,`planosWeb/${id}`,local,`${base}/reservasPedidos/${pedidoId}`]);
  if(!Array.isArray(docs)||docs.length!==5)throw new FalhaPedido(503,'Consulta incompleta.','leitura_incompleta');
  const [vinculo,estabelecimento,plano,existente,reserva]=docs;
  if(!avaliarPermissaoPedido({autenticacao:identidade,vinculo,estabelecimento,plano},id,'criar').permitido)throw new FalhaPedido(403,'Sem autorização.','nao_autorizado');
  if(integracao3H2&&(vinculo?.revogado===true||vinculo?.gestaoWeb===true))throw new FalhaPedido(403,'Sem autorização.','nao_autorizado');
  if(existente){
    if(existente.estabelecimentoId!==id||existente.criadoPorUid!==identidade.uid||existente.chaveIdempotencia!==p.chaveIdempotencia||existente.versaoContrato!==2)throw new FalhaPedido(409,'Tentativa precisa de conferência.','registro_indeterminado');
    if(existente.tipoRegistro==='tentativa_encerrada')return {resultado:'encerrada',pedidoId};
    if(!PEDIDOS_SITUACOES.includes(existente.situacao)||!Number.isSafeInteger(existente.totalCentavos)||existente.totalCentavos<1||existente.totalCentavos>PEDIDOS_MAX_TOTAL_CENTAVOS)throw new FalhaPedido(503,'Registro precisa de conferência.','registro_indeterminado');
    if(integracao3H2){
      const promovido=existente.origemRegistro==='contingencia';
      const okReserva=promovido?(contingenciaIntegrada&&await reservaPromovidaValida(id,pedidoId,existente,reserva,(await tx.ler([`${base}/pedidosContingencia/${pedidoId}`]))[0])):reserva?.rota==='normal'&&reserva.atorUid===identidade.uid;
      if(!existente.caixaSessaoId||!Number.isInteger(existente.numeroPedido)||!okReserva)throw new FalhaPedido(409,'Registro anterior precisa de conferência.','registro_indeterminado');
    }
    return {resultado:'registrada',pedidoId,situacao:existente.situacao,totalCentavos:existente.totalCentavos,...vinculoNumeracao(existente)};
  }
  if(reserva)throw new FalhaPedido(409,'Esta tentativa já está reservada. Confira o registro antes de continuar.','reserva_pedido_existente');
  await tx.criarAtomico(local,{tipoRegistro:'tentativa_encerrada',versaoContrato:2,estabelecimentoId:id,criadoPorUid:identidade.uid,chaveIdempotencia:p.chaveIdempotencia},`${local}/eventos/criacao`,{tipo:'tentativa_encerrada',atorUid:identidade.uid},'encerrada');
  return {resultado:'encerrada',pedidoId};
}
