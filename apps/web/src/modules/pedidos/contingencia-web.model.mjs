/** V127 — decisão por ação explícita; nunca por erro de transporte. */
import {FalhaRegistro,hashRegistro} from '../comanda/registroPedido.model.mjs';
import {vinculoNumeracao} from '../caixa/caixa-numeracao.model.mjs';
export const CAMINHO_PROJECAO='infraestruturaWeb/pedidosContingencia';
export function validarProjecao(d){
  if(!d||Object.keys(d).sort().join(',')!=='ativa,versao'||typeof d.ativa!=='boolean'||!Number.isSafeInteger(d.versao)||d.versao<1||d.versao>2147483647||(d.ativa&&d.versao<2))throw new FalhaRegistro('Operação indisponível no momento. Preserve a tentativa.');
  return d;
}
const idValido=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const chaveValida=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
export async function identidadePedido(tenant,uid,chave){
  if(!idValido(tenant)||!idValido(uid)||!chaveValida(chave))throw new FalhaRegistro('Identidade do pedido inválida.');
  return `p_${(await hashRegistro(`${uid}|${chave}`)).slice(0,48)}`;
}
const ordenado=v=>Array.isArray(v)?v.map(ordenado):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordenado(v[k])])):v;
export const hashSolicitacao=corpo=>hashRegistro(JSON.stringify(ordenado(corpo)));
const totalValido=n=>Number.isSafeInteger(n)&&n>=1&&n<=99999999;
export function montarProvisorio(corpo,uid,politica,timestamp){
  validarProjecao(politica);
  if(!politica.ativa||corpo.versaoContrato!==2||!Array.isArray(corpo.itens)||corpo.itens.length<1||corpo.itens.length>40||!totalValido(corpo.conferencia?.totalEsperadoCentavos))throw new FalhaRegistro('Pedido provisório inválido.');
  return {tipoRegistro:'contingencia_provisoria',estabelecimentoId:corpo.estabelecimentoId,criadoPorUid:uid,versaoPolitica:politica.versao,solicitacao:corpo,criadoEm:timestamp};
}
export async function comprovanteProvisorio(d,tenant,uid,chave,pedidoId,hashEsperado){
  const s=d?.solicitacao;
  if(d?.tipoRegistro!=='contingencia_provisoria'||d.estabelecimentoId!==tenant||d.criadoPorUid!==uid||s?.estabelecimentoId!==tenant||s.chaveIdempotencia!==chave||s.versaoContrato!==2||!totalValido(s.conferencia?.totalEsperadoCentavos)||(hashEsperado&&await hashSolicitacao(s)!==hashEsperado))throw new FalhaRegistro('Pedido provisório precisa de conferência.');
  return {pedidoId,situacao:'novo',totalCentavos:s.conferencia.totalEsperadoCentavos,repetido:true,provisorio:true,...vinculoNumeracao(d)};
}
export function comprovanteOficial(d,tenant,uid,chave,pedidoId){
  if(d?.estabelecimentoId!==tenant||d.criadoPorUid!==uid||d.chaveIdempotencia!==chave||d.versaoContrato!==2)throw new FalhaRegistro('Registro precisa de conferência.');
  if(d.tipoRegistro==='tentativa_encerrada')return {resultado:'encerrada',pedidoId};
  if(!['novo','confirmado','finalizado','cancelado'].includes(d.situacao)||!totalValido(d.totalCentavos))throw new FalhaRegistro('Registro precisa de conferência.');
  return {resultado:'registrada',pedidoId,situacao:d.situacao,totalCentavos:d.totalCentavos,...vinculoNumeracao(d)};
}
export async function selecionarRota({ler,normal,direta}){
  const p=validarProjecao(await ler());
  return p.ativa?direta(p):normal();
}
