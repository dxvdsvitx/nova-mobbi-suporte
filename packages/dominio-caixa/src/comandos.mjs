/** MOBBI — contrato de comandos de Caixa (Fase 2).
 * Validação e planejamento puros: o mesmo contrato roda no Worker e no Firebase direto.
 */
import { planejarAberturaCaixa, planejarFechamentoCaixa } from '../../../apps/web/src/modules/caixa/caixa.model.mjs';

export const TIPOS_CAIXA = Object.freeze({
  ABRIR: 'caixa.abrir',
  FECHAR: 'caixa.fechar',
});

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const carimbo = v => { if (typeof v === 'string') return { toMillis: () => Date.parse(v) }; if (typeof v === 'number') return { toMillis: () => v }; return v; };
const descarimbo = v => v && typeof v.toMillis === 'function' ? v.toMillis() : v;
const comCarimbo = (d, campos) => d && Object.fromEntries(Object.entries(d).map(([k, v]) => [k, campos.includes(k) && v !== null ? carimbo(v) : v]));

export function validarParametrosCaixa(tipo, parametros) {
  if (tipo !== TIPOS_CAIXA.ABRIR && tipo !== TIPOS_CAIXA.FECHAR) throw Error('Comando de caixa desconhecido.');
  if (!parametros || typeof parametros !== 'object' || Array.isArray(parametros)) throw Error('Parâmetros inválidos.');
  if (typeof parametros.sessaoId !== 'string' || !UUID.test(parametros.sessaoId)) throw Error('Tentativa de caixa inválida.');
  if (!Number.isSafeInteger(parametros.versaoEsperada) || parametros.versaoEsperada < 0) throw Error('Tentativa de caixa inválida.');
  return { sessaoId: parametros.sessaoId, versaoEsperada: parametros.versaoEsperada };
}

export function planejarCaixa(tipo, parametros, estado = {}, { tenant, uid, agora = Date.now() } = {}) {
  if (tipo === TIPOS_CAIXA.ABRIR) {
    const controle = comCarimbo(estado.controle ?? null, ['atualizadoEm']);
    const sessao = comCarimbo(estado.sessao ?? null, ['abertoEm', 'fechadoEm']);
    const resumo = estado.resumo;
    const anterior = estado.anterior ?? null;
    const fechamento = estado.fechamento ?? null;
    if (sessao) {
      if (sessao.versaoAbertura === parametros.versaoEsperada + 1 && sessao.abertoPorUid === uid && controle?.sessaoId === parametros.sessaoId && controle.situacao === 'aberto' && sessao.situacao === 'aberto') {
        return { repetido: true, dados: null, resultado: { sessaoId: parametros.sessaoId, situacao: 'aberto', versao: parametros.versaoEsperada + 1 } };
      }
      throw Error('Tentativa de abertura incompatível.');
    }
    if (!controle || controle.situacao !== 'fechado' || controle.versao !== parametros.versaoEsperada || Object.values(resumo.totais).some(Boolean)) throw Error('Caixa anterior não encerrado ou versão alterada.');
    if (anterior?.situacao !== 'fechado' || anterior.versaoAbertura + 1 !== controle.versao || fechamento?.sessaoId !== controle.sessaoId || fechamento.totalPedidos !== anterior.ultimoNumeroPedido) throw Error('Histórico anterior não confere.');
    const plano = planejarAberturaCaixa({ tenant, uid, tentativa: parametros, controle, sessao: null, agora });
    const resumoZerado = { ...resumo, revisao: resumo.revisao + 1, totais: { novo: 0, confirmado: 0, finalizado: 0, cancelado: 0 } };
    return { repetido: false, dados: { controle: plano.controle, sessao: plano.sessao, resumo: resumoZerado }, resultado: { sessaoId: parametros.sessaoId, situacao: 'aberto', versao: plano.versao } };
  }
  if (tipo === TIPOS_CAIXA.FECHAR) {
    const controle = comCarimbo(estado.controle ?? null, ['atualizadoEm']);
    const sessao = comCarimbo(estado.sessao ?? null, ['abertoEm', 'fechadoEm']);
    const resumo = estado.resumo;
    const plano = planejarFechamentoCaixa({ tenant, uid, tentativa: parametros, controle, sessao, agora });
    const controleSaida = plano.controle ? { ...plano.controle, atualizadoEm: descarimbo(plano.controle.atualizadoEm) } : null;
    const sessaoSaida = plano.sessao ? { ...plano.sessao, abertoEm: descarimbo(plano.sessao.abertoEm), fechadoEm: descarimbo(plano.sessao.fechadoEm) } : null;
    return { repetido: plano.repetido, dados: plano.controle ? { controle: controleSaida, sessao: sessaoSaida, resumo } : null, resultado: { sessaoId: plano.sessaoId, situacao: plano.situacao, versao: plano.versao } };
  }
  throw Error('Comando de caixa desconhecido.');
}
