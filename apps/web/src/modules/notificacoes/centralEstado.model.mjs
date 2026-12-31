import { mesclarAvisos } from './centralFontes.model.mjs';

/** Estados independentes por fonte da central.
 * carregando | disponivel | indisponivel | sem_autorizacao
 * Uma fonte indisponível não bloqueia as demais; falha de consulta não é
 * ausência de pendências; fonte sem autorização não preserva dados. */
export const ESTADOS_FONTE = Object.freeze({
  carregando: 'carregando',
  disponivel: 'disponivel',
  indisponivel: 'indisponivel',
  semAutorizacao: 'sem_autorizacao'
});

function estadoDerivado(entrada) {
  if (Array.isArray(entrada)) return entrada.length > 0 ? ESTADOS_FONTE.disponivel : ESTADOS_FONTE.carregando;
  if (!entrada || typeof entrada !== 'object') return ESTADOS_FONTE.carregando;
  if (typeof entrada.estado === 'string' && Object.values(ESTADOS_FONTE).includes(entrada.estado)) return entrada.estado;
  if (entrada.pronto === true) return ESTADOS_FONTE.disponivel;
  if (typeof entrada.erro === 'string' && entrada.erro.length > 0) return ESTADOS_FONTE.indisponivel;
  return ESTADOS_FONTE.carregando;
}

function normalizarFonte(entrada) {
  const estado = estadoDerivado(entrada);
  const disponivel = estado === ESTADOS_FONTE.disponivel;
  const erro = Array.isArray(entrada) ? '' : (typeof entrada?.erro === 'string' ? entrada.erro : '');
  const avisos = disponivel
    ? (Array.isArray(entrada) ? entrada : (Array.isArray(entrada?.avisos) ? entrada.avisos : []))
    : [];
  return { estado, pronto: disponivel, erro, avisos };
}

/** Combina as fontes da central preservando estados independentes.
 * Cada fonte declara seu próprio estado; uma falha em uma fonte não
 * bloqueia a exibição dos avisos confirmados das demais. */
export function combinarEstadoCentral({ pedidos, financeiro, delivery = [] }) {
  const p = normalizarFonte(pedidos);
  const f = normalizarFonte(financeiro);
  const d = normalizarFonte(delivery);
  const fontes = {
    pedidos: { estado: p.estado, pronto: p.pronto, erro: p.erro },
    financeiro: { estado: f.estado, pronto: f.pronto, erro: f.erro },
    delivery: { estado: d.estado, pronto: d.pronto, erro: d.erro }
  };
  const pronto = fontes.pedidos.pronto || fontes.financeiro.pronto || fontes.delivery.pronto;
  const erro = [fontes.pedidos.erro, fontes.financeiro.erro, fontes.delivery.erro].filter(Boolean).join(' ');
  const avisos = mesclarAvisos([p.avisos, f.avisos, d.avisos]);
  return { fontes, pronto, erro, avisos };
}