/** V137: domínio compartilhado. Sem dependência de SDK ou relógio local. */
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const PID=/^p_[a-f0-9]{48}$/;
const MAX=2147483647;
export class FalhaNumeracao extends Error {constructor(codigo,mensagem){super(mensagem);this.codigo=codigo;}}
export function sessaoParaNumeracao(controle){
  if(!controle||controle.situacao==='fechado')throw new FalhaNumeracao('caixa_fechado','Abra o caixa no Início antes de registrar pedidos.');
  if(controle.situacao!=='aberto'||!UUID.test(controle.sessaoId??'')||!Number.isInteger(controle.versao)||controle.versao<1||controle.versao>=MAX)throw new FalhaNumeracao('caixa_inconsistente','Controle de caixa inconsistente.');
  return controle.sessaoId;
}
export function planejarNumeroPedido(tenant,pedidoId,controle,sessao){
  const sid=sessaoParaNumeracao(controle);
  if(!PID.test(pedidoId)||!sessao||sessao.sessaoId!==sid||sessao.estabelecimentoId!==tenant||sessao.situacao!=='aberto'||sessao.versaoAbertura!==controle.versao||sessao.fechadoEm!==null||sessao.fechadoPorUid!==null||!Number.isInteger(sessao.ultimoNumeroPedido)||sessao.ultimoNumeroPedido<0||sessao.ultimoNumeroPedido>=MAX|| (sessao.ultimoNumeroPedido>0&&!PID.test(sessao.ultimoPedidoId??'')))throw new FalhaNumeracao('caixa_inconsistente','Sessão de caixa inconsistente.');
  const numeroPedido=sessao.ultimoNumeroPedido+1;
  return {vinculo:{caixaSessaoId:sid,numeroPedido},incremento:{ultimoNumeroPedido:numeroPedido,ultimoPedidoId:pedidoId}};
}
/** Legados não recebem número artificial. Par incompleto é erro. */
export function vinculoNumeracao(d){
  if(!Object.hasOwn(d,'caixaSessaoId')&&!Object.hasOwn(d,'numeroPedido'))return {};
  if(typeof d.caixaSessaoId!=='string'||!UUID.test(d.caixaSessaoId)||!Number.isInteger(d.numeroPedido)||d.numeroPedido<1||d.numeroPedido>MAX)throw new FalhaNumeracao('caixa_inconsistente','Numeração do pedido inconsistente.');
  return {caixaSessaoId:d.caixaSessaoId,numeroPedido:d.numeroPedido};
}
