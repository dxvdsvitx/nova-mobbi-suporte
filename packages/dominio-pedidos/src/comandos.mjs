/** MOBBI — contrato de comandos de Pedidos (Fase 2).
 * Validação e planejamento puros: o mesmo contrato roda no Worker e no Firebase direto.
 */
import { proximaSituacaoPedido } from '../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import { validarSolicitacaoCriacaoV2 } from '../../../infra/cloudflare/pedidos/src/contrato-criacao-v2.mjs';
import { planejarCriacaoPedido } from './criacao.mjs';

export const TIPOS_PEDIDOS = Object.freeze({
  TRANSICAO: 'pedidos.transicao',
  CRIAR: 'pedidos.criar',
});

const ID_PEDIDO = /^p_[a-f0-9]{48}$/;
const ACOES = Object.freeze(['aceitar', 'finalizar', 'cancelar']);

export function validarParametrosPedidos(tipo, parametros) {
  if (tipo === TIPOS_PEDIDOS.CRIAR) {
    return validarSolicitacaoCriacaoV2(parametros);
  }
  if (tipo !== TIPOS_PEDIDOS.TRANSICAO) throw Error('Comando de pedidos desconhecido.');
  if (!parametros || typeof parametros !== 'object' || Array.isArray(parametros)) throw Error('Parâmetros inválidos.');
  if (typeof parametros.pedidoId !== 'string' || !ID_PEDIDO.test(parametros.pedidoId)) throw Error('Pedido inválido.');
  if (!Number.isSafeInteger(parametros.versao) || parametros.versao < 1 || parametros.versao > 1000) throw Error('Versão inválida.');
  if (typeof parametros.acao !== 'string' || !ACOES.includes(parametros.acao)) throw Error('Ação inválida.');
  if (parametros.acao === 'cancelar') {
    if (typeof parametros.motivo !== 'string' || parametros.motivo.trim().length < 3 || parametros.motivo.length > 240) throw Error('Motivo inválido.');
    const comentario = parametros.comentario === undefined ? '' : parametros.comentario;
    if (typeof comentario !== 'string' || comentario.length > 300) throw Error('Comentário inválido.');
    if (parametros.motivo.trim() === 'Outro motivo' && comentario.trim().length < 3) throw Error('Comentário inválido.');
  } else {
    if (parametros.motivo !== undefined || parametros.comentario !== undefined) throw Error('Motivo e comentário não se aplicam a esta ação.');
  }
  const resultado = { pedidoId: parametros.pedidoId, versao: parametros.versao, acao: parametros.acao };
  if (parametros.acao === 'cancelar') {
    resultado.motivo = parametros.motivo.trim();
    resultado.comentario = (parametros.comentario ?? '').trim();
  }
  return resultado;
}

export function planejarPedidos(tipo, parametros, estado = {}, { tenant, uid, agora = Date.now() } = {}) {
  if (tipo === TIPOS_PEDIDOS.CRIAR) {
    return planejarCriacaoPedido(parametros, estado, { tenant, uid, agora, ...estado.opcoes });
  }
  if (tipo !== TIPOS_PEDIDOS.TRANSICAO) throw Error('Comando de pedidos desconhecido.');
  const pedido = estado.pedido ?? null;
  if (!pedido) throw Error('Pedido não encontrado.');
  const situacaoEsperada = { aceitar: 'confirmado', finalizar: 'finalizado', cancelar: 'cancelado' }[parametros.acao];
  // Repetição: o pedido já está na situação resultante da ação e numa versão posterior.
  if (pedido.versao === parametros.versao + 1 && pedido.situacao === situacaoEsperada) {
    return { repetido: true, dados: null, resultado: { pedidoId: parametros.pedidoId, situacao: pedido.situacao, versao: pedido.versao } };
  }
  if (pedido.versao !== parametros.versao) throw Error('Pedido alterado. Consulte a fila antes de continuar.');
  const acaoInterna = parametros.acao === 'aceitar' ? 'confirmar' : parametros.acao;
  const proxima = proximaSituacaoPedido(pedido.situacao, acaoInterna);
  if (!proxima) throw Error('Transição não permitida para a situação atual.');
  return {
    repetido: false,
    dados: { pedidoId: parametros.pedidoId, versao: parametros.versao + 1, proxima, acao: parametros.acao, motivo: parametros.motivo ?? '', comentario: parametros.comentario ?? '' },
    resultado: { pedidoId: parametros.pedidoId, situacao: proxima, versao: parametros.versao + 1 },
  };
}
