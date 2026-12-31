import { prazoEntrega } from './delivery.model.mjs';
import { DISPAROS_DELIVERY } from '../notificacoes/catalogo.model.mjs';

const DISPONIVEL = e => e.status === 'disponivel' && !e.entregadorId && !e.entregador;
const ACEITA = e => e.status === 'rota';
const DEVOLVIDA = e => Array.isArray(e.historico) && e.historico.some(h => h.acao === 'Corrida encerrada; nova tentativa');

/**
 * Detector de eventos de corrida a partir da fonte de sincronização existente.
 * - nova_corrida: corrida disponível vista pela primeira vez.
 * - corrida_sem_aceite: corrida disponível que ultrapassou o prazo (uma vez por corrida).
 * - corrida_atrasada: corrida aceita (em rota) que ultrapassou o prazo (uma vez por corrida).
 * - corrida_devolvida: corrida que voltou à lista de disponíveis após devolução.
 * A primeira imagem confirmada é silenciosa (evita alertas em recarga).
 */
export function criarDetectorCorridas({ agora = () => Date.now() } = {}) {
  let conhecidos = null;
  const semAceite = new Set();
  const atrasadas = new Set();
  const devolvidas = new Set();

  function limpar() {
    conhecidos = null;
    semAceite.clear();
    atrasadas.clear();
    devolvidas.clear();
  }

  function atualizar(entregas) {
    if (!Array.isArray(entregas)) { limpar(); return { eventos: [], pronto: false }; }
    const agoraMs = agora();
    const disponiveis = entregas.filter(DISPONIVEL);
    const aceitas = entregas.filter(ACEITA);
    const eventos = [];

    if (conhecidos === null) {
      conhecidos = new Map(entregas.map(e => [e.id, { status: e.status }]));
      return { eventos: [], pronto: true };
    }

    for (const e of disponiveis) {
      const anterior = conhecidos.get(e.id);
      const devolvida = DEVOLVIDA(e);
      if (!anterior) {
        eventos.push({ tipo: 'nova_corrida', id: e.id, ticket: e.ticket ?? e.id, bairro: e.bairro, data: agoraMs });
      } else if (anterior.status !== 'disponivel' && devolvida && !devolvidas.has(e.id)) {
        devolvidas.add(e.id);
        eventos.push({ tipo: 'corrida_devolvida', id: e.id, ticket: e.ticket ?? e.id, bairro: e.bairro, data: agoraMs });
      }
      if (prazoEntrega(e, agoraMs).restante < 0 && !semAceite.has(e.id)) {
        semAceite.add(e.id);
        eventos.push({ tipo: 'corrida_sem_aceite', id: e.id, ticket: e.ticket ?? e.id, bairro: e.bairro, data: agoraMs });
      }
    }

    for (const e of aceitas) {
      if (prazoEntrega(e, agoraMs).restante < 0 && !atrasadas.has(e.id)) {
        atrasadas.add(e.id);
        eventos.push({ tipo: 'corrida_atrasada', id: e.id, ticket: e.ticket ?? e.id, bairro: e.bairro, data: agoraMs });
      }
    }

    for (const e of entregas) {
      conhecidos.set(e.id, { status: e.status });
    }
    return { eventos, pronto: true };
  }

  return { atualizar, limpar };
}

export function avisoCorrida(evento) {
  const d = DISPAROS_DELIVERY[evento.tipo];
  if (!d) return null;
  const referencia = `Pedido #${String(evento.ticket).padStart(3, '0')} · ${evento.bairro}`;
  const descricao = evento.tipo === 'nova_corrida'
    ? 'Uma nova corrida está disponível para aceite.'
    : evento.tipo === 'corrida_sem_aceite'
      ? 'O prazo previsto foi ultrapassado e nenhum entregador aceitou a corrida.'
      : evento.tipo === 'corrida_atrasada'
        ? 'A corrida foi aceita, mas ainda não foi concluída dentro do prazo.'
        : 'A corrida retornou à lista de disponíveis.';
  return {
    id: `del-${evento.tipo}-${evento.id}`,
    corridaId: evento.id,
    tipo: evento.tipo,
    codigo: d.codigo,
    data: evento.data,
    referencia,
    descricao,
    lida: false
  };
}
