import { DISPAROS_DELIVERY } from '../notificacoes/catalogo.model.mjs';

export const COLECAO_EVENTOS_DELIVERY = 'notificacoesDelivery';

export function idEventoDelivery(tipo, corridaId) {
  return `del-${tipo}-${corridaId}`;
}

/**
 * Materializa o evento persistido de Delivery (nova corrida / corrida devolvida).
 * Usado pelo Worker e pelas operações diretas do Firebase only, garantindo
 * mesmo formato, mesmo ID determinístico e mesma descrição nos dois modos.
 */
export function materializarAvisoDelivery(tipo, corrida, estabelecimentoId, ticket) {
  const disparo = DISPAROS_DELIVERY[tipo];
  if (!disparo || !corrida || corrida.estabelecimentoId !== estabelecimentoId) return null;
  const corridaId = corrida.id;
  if (typeof corridaId !== 'string' || !/^p_[a-f0-9]{48}$/.test(corridaId)) return null;
  if (tipo === 'nova_corrida' && corrida.status !== 'disponivel') return null;
  if (tipo === 'corrida_devolvida' && corrida.status !== 'disponivel') return null;
  const numero = String(ticket ?? corrida.ticket ?? corridaId);
  const referencia = `Pedido #${numero.padStart(3, '0')} · ${corrida.bairro ?? 'Bairro não informado'}`;
  const descricao = tipo === 'nova_corrida'
    ? 'Uma nova corrida está disponível para aceite.'
    : 'A corrida retornou à lista de disponíveis.';
  return {
    id: idEventoDelivery(tipo, corridaId),
    dados: {
      esquema: 1,
      estabelecimentoId,
      corridaId,
      tipo,
      codigo: disparo.codigo,
      referencia,
      descricao
    }
  };
}

export function normalizarAvisoDeliveryPersistido(tenant, id, d, dataMs) {
  if (!d || d.esquema !== 1 || d.estabelecimentoId !== tenant) return null;
  const disparo = DISPAROS_DELIVERY[d.tipo];
  if (!disparo || d.codigo !== disparo.codigo) return null;
  if (typeof d.corridaId !== 'string' || !/^p_[a-f0-9]{48}$/.test(d.corridaId)) return null;
  if (id !== idEventoDelivery(d.tipo, d.corridaId)) return null;
  if (typeof d.referencia !== 'string' || d.referencia.length > 80) return null;
  if (typeof d.descricao !== 'string' || d.descricao.length > 200) return null;
  if (!Number.isFinite(dataMs)) return null;
  return {
    id,
    corridaId: d.corridaId,
    tipo: d.tipo,
    codigo: d.codigo,
    data: dataMs,
    referencia: d.referencia,
    descricao: d.descricao
  };
}

/** Detector local APENAS dos eventos dependentes do tempo (sem aceite e atrasada).
 * Nova corrida e devolvida vêm dos eventos persistidos; os de tempo são condições
 * operacionais vigentes derivadas do estado confirmado, com identidade estável por
 * corrida e tipo. A existência da corrida no primeiro snapshot NÃO equivale a aviso
 * já emitido: condições vencidas são reconhecidas no primeiro snapshot e após reload.
 * Reavaliação por snapshot, temporizador local do próximo vencimento e restauração. */
export function criarDetectorTempo({ agora = () => Date.now() } = {}) {
  const semAceite = new Set();
  const atrasadas = new Set();

  function limpar() {
    semAceite.clear();
    atrasadas.clear();
  }

  function atualizar(entregas) {
    if (!Array.isArray(entregas)) { limpar(); return { eventos: [], pronto: false, proximoVencimento: null }; }
    const agoraMs = agora();
    const eventos = [];
    let proximoVencimento = null;
    const ativos = new Set();

    for (const e of entregas) {
      const disponivel = e.status === 'disponivel' && !e.entregadorId && !e.entregador;
      const rota = e.status === 'rota';
      if (!disponivel && !rota) continue;
      const prazo = Number(e.prazoEm);
      if (!Number.isFinite(prazo)) continue;
      const venceu = prazo <= agoraMs;
      if (venceu) {
        if (disponivel) {
          ativos.add('sem:' + e.id);
          if (!semAceite.has(e.id)) {
            semAceite.add(e.id);
            eventos.push({ tipo: 'corrida_sem_aceite', id: e.id, ticket: e.ticket ?? e.id, bairro: e.bairro, data: agoraMs });
          }
        }
        if (rota) {
          ativos.add('atr:' + e.id);
          if (!atrasadas.has(e.id)) {
            atrasadas.add(e.id);
            eventos.push({ tipo: 'corrida_atrasada', id: e.id, ticket: e.ticket ?? e.id, bairro: e.bairro, data: agoraMs });
          }
        }
      } else if (proximoVencimento === null || prazo < proximoVencimento) {
        proximoVencimento = prazo;
      }
    }

    // Condição encerrada (aceite, cancelamento, devolução, entrega): libera a
    // identidade para reemitir se a condição voltar a existir.
    for (const id of [...semAceite]) if (!ativos.has('sem:' + id)) semAceite.delete(id);
    for (const id of [...atrasadas]) if (!ativos.has('atr:' + id)) atrasadas.delete(id);

    return { eventos, pronto: true, proximoVencimento };
  }

  return { atualizar, limpar };
}