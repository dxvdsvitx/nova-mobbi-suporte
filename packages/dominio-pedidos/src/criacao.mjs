/** MOBBI — Fase 2: planejamento puro da criação de pedido (pedidos.criar).
 * Reaproveita os contratos canônicos do Worker e do Web; sem I/O.
 */
import { validarSolicitacaoCriacaoV2, intencaoCanonicaV2, conferirPrecosCriacaoV2, projetarIntencaoPagamentoV2 } from '../../../infra/cloudflare/pedidos/src/contrato-criacao-v2.mjs';
import { FalhaPedido, calcularLinhaAutorizada } from '../../../infra/cloudflare/pedidos/src/operacao.mjs';
import { avaliarPermissaoPedido, validarEstruturaPedido, PEDIDOS_SITUACOES, idPedidosValido } from '../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import { FUSOS_CARDAPIO } from '../../../apps/web/src/modules/cardapio/cardapio.model.mjs';
import { sessaoParaNumeracao, planejarNumeroPedido, vinculoNumeracao, FalhaNumeracao } from '../../../apps/web/src/modules/caixa/caixa-numeracao.model.mjs';
import { freteAvulso, dadosFreteAvulsoValidos } from '../../../apps/web/src/modules/delivery/frete-pedido.model.mjs';
import { projetarPedido3B } from '../../../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
import { incrementarNovo3H2 } from '../../../infra/cloudflare/pedidos/src/ciclo-3h2.mjs';
import { pagamentoPresencialNaCriacao, acumularMovimentoCaixa } from '../../../apps/web/src/modules/financeiro/recebimentos.model.mjs';
import { dadosLojaValidos } from '../../../infra/cloudflare/pedidos/src/configuracoes.mjs';
import { normalizarDelivery, validarBairro, validarConfig, CONFIG_INICIAL } from '../../../apps/web/src/modules/delivery/delivery.model.mjs';
import { UFS } from '../../../apps/web/src/modules/configuracoes/configuracoes.model.mjs';

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const PEDIDO = /^p_[a-f0-9]{48}$/;
const canon = v => v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? `[${v.map(canon).join(',')}]` : `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;

function fretesVazios(t) { return { esquema: 1, estabelecimentoId: t, revisao: 0, config: { ...CONFIG_INICIAL }, bairros: [] }; }
const validoB = b => b && typeof b === 'object' && typeof b.id === 'string' && ID.test(b.id) && typeof b.nome === 'string' && b.nome.length <= 80 && typeof b.origem === 'string' && b.origem.length <= 80 && typeof b.ativo === 'boolean' && validarBairro(b, []) && b.distancia <= 100 && b.tempoMax <= 1440 && [b.valor, b.minimo, b.gratisAcima].every(n => n <= 99999999);
const validoC = c => c && typeof c === 'object' && validarConfig(c) && c.tempoMax <= 1440 && c.minutosKm <= 120 && [c.base, c.adicional, c.maximo ?? 0].every(n => n <= 99999999);

/** Cotação de frete síncrona a partir de fonte já lida (tabela + loja). */
function cotarFreteSincrono(t, a, subtotal, fonte, { avulso, autorUid } = {}) {
  const { tabela: gravado, loja } = fonte;
  const falhar = m => { throw new FalhaPedido(409, m, 'frete_indisponivel'); };
  const doc = gravado === null ? fretesVazios(t) : gravado;
  if (!dadosLojaValidos(loja, t) || doc?.estabelecimentoId !== t || doc.esquema !== 1 || !Number.isSafeInteger(doc.revisao) || doc.revisao < (gravado === null ? 0 : 1) || !Array.isArray(doc.bairros) || doc.bairros.length > 200 || !validoC(doc.config) || doc.bairros.some(x => !validoB(x)) || new Set(doc.bairros.map(x => x.id)).size !== doc.bairros.length || doc.bairros.some(x => !validarBairro(x, doc.bairros))) falhar('Configure os fretes e o endereço oficial da loja.');
  const mesmaCidade = normalizarDelivery(a.cidade) === normalizarDelivery(loja.endereco.cidade) && normalizarDelivery(a.uf) === normalizarDelivery(loja.endereco.uf);
  const encontrados = mesmaCidade ? doc.bairros.filter(x => normalizarDelivery(x.nome) === normalizarDelivery(a.bairro)) : [];
  if (!encontrados.length) {
    if (avulso === undefined) throw new FalhaPedido(409, mesmaCidade ? 'Bairro não cadastrado nos fretes.' : 'Município/UF não cadastrados nos fretes. Defina um frete avulso se for atender este endereço.', 'frete_bairro_nao_cadastrado');
    if (!dadosFreteAvulsoValidos(avulso) || !ID.test(autorUid ?? '')) throw new FalhaPedido(403, 'Frete avulso não autorizado.', 'nao_autorizado');
    return { tipo: 'avulso', revisao: doc.revisao, revisaoOrigem: loja.revisaoOrigem, valorCentavos: avulso.valorCentavos, distanciaKm: null, tempoMin: avulso.tempoMin, tempoMax: avulso.tempoMax, autorUid };
  }
  if (avulso !== undefined) throw new FalhaPedido(409, 'Este bairro já está cadastrado. Revise o frete em Atendimento.', 'frete_alterado');
  if (encontrados.length !== 1 || !encontrados[0].ativo) falhar('Bairro não atendido ou inativo.');
  const x = encontrados[0];
  if (x.origem === 'OpenStreetMap' && (!loja.localizacao || doc.origemBairros?.[x.id] !== loja.revisaoOrigem)) falhar('Revise a referência geográfica do bairro em Fretes.');
  if (!Number.isSafeInteger(subtotal) || subtotal <= 0 || subtotal < x.minimo) falhar('O pedido não atingiu o valor mínimo deste bairro.');
  return { bairroId: x.id, revisao: doc.revisao, valorCentavos: x.gratisAcima > 0 && subtotal >= x.gratisAcima ? 0 : x.valor, distanciaKm: x.distancia, tempoMin: x.tempoMin, tempoMax: x.tempoMax };
}

/** Planeja a criação de um pedido a partir do estado já lido. Puro, sem I/O. */
export function planejarCriacaoPedido(parametros, estado = {}, opcoes = {}) {
  const { tenant, uid, agora = Date.now(), pedidoId, hashIntencao, numeracaoAtiva = false, integracao3H2 = false, financeiroAtivo = false, fretePedidoAtivo = false, uidResponsavel, contingenciaIntegrada = false } = opcoes;
  if (integracao3H2 && !numeracaoAtiva) throw Error('Integração exige numeração.');
  const p = validarSolicitacaoCriacaoV2(parametros);
  if (!idPedidosValido(uid)) throw new FalhaPedido(401, 'Sessão inválida.', 'sem_sessao');
  if (!PEDIDO.test(pedidoId ?? '') || !/^[a-f0-9]{64}$/.test(hashIntencao ?? '')) throw Error('Integridade indisponível.');
  const id = p.estabelecimentoId, base = `estabelecimentos/${id}`;
  const { vinculo, estabelecimento, plano, existente, reserva, provisorio } = estado;
  if (!avaliarPermissaoPedido({ autenticacao: { uid, email: estado.email }, vinculo, estabelecimento, plano }, id, 'criar').permitido)
    throw new FalhaPedido(403, 'Sem autorização para criar pedidos neste estabelecimento.', 'nao_autorizado');
  if (integracao3H2 && (vinculo?.revogado === true || vinculo?.gestaoWeb === true)) throw new FalhaPedido(403, 'Sem autorização.', 'nao_autorizado');
  if (existente) {
    if (existente.versaoContrato !== 2 || existente.estabelecimentoId !== id || existente.chaveIdempotencia !== p.chaveIdempotencia || existente.criadoPorUid !== uid || existente.hashIntencao !== hashIntencao)
      throw new FalhaPedido(409, 'Esta chave de operação já foi utilizada para outro pedido.', 'chave_reutilizada');
    if (!PEDIDOS_SITUACOES.includes(existente.situacao) || existente.totalCentavos !== p.conferencia.totalEsperadoCentavos)
      throw new FalhaPedido(503, 'Registro anterior precisa de conferência.', 'registro_indeterminado');
    if (integracao3H2) {
      const promovido = existente.origemRegistro === 'contingencia';
      const okReserva = promovido ? (contingenciaIntegrada && estado.reservaPromovidaValida === true) : reserva?.rota === 'normal' && reserva.atorUid === uid;
      if (!existente.caixaSessaoId || !Number.isInteger(existente.numeroPedido) || !okReserva) throw new FalhaPedido(409, 'Registro anterior precisa de conferência.', 'registro_indeterminado');
      let proj; try { proj = projetarPedido3B(id, pedidoId, existente); } catch { throw new FalhaPedido(409, 'Registro anterior precisa de conferência.', 'registro_indeterminado'); }
      if (canon(estado.projecaoOperacional) !== canon(proj.operacional) || canon(estado.projecaoValores) !== canon(proj.valores)) throw new FalhaPedido(409, 'Registro anterior precisa de conferência.', 'registro_indeterminado');
    }
    return { repetido: true, dados: null, resultado: { pedidoId, situacao: existente.situacao, totalCentavos: existente.totalCentavos, repetido: true, ...vinculoNumeracao(existente) } };
  }
  if (reserva) throw new FalhaPedido(409, 'Esta tentativa já está reservada. Confira o registro antes de continuar.', 'reserva_pedido_existente');
  if (!FUSOS_CARDAPIO.includes(plano?.fusoHorario)) throw new FalhaPedido(409, 'O estabelecimento precisa concluir a configuração de horário antes de registrar pedidos. Contate o suporte.', 'fuso_pendente');
  let numeracao = null, ciclo = null;
  if (integracao3H2) {
    if (estado.politica?.ativa !== false) throw new FalhaPedido(409, 'Operação temporariamente indisponível. Atualize antes de repetir.', 'contingencia_ativa');
    const controle = estado.controleCaixa, sessao = estado.sessaoCaixa;
    let sid, numero;
    try {
      sid = sessaoParaNumeracao(controle);
      numero = planejarNumeroPedido(id, pedidoId, controle, sessao);
    } catch (e) { if (e instanceof FalhaNumeracao) throw new FalhaPedido(409, e.message, e.codigo); throw e; }
    const resumo = estado.resumoContadores;
    if (!resumo || sessao.ultimoNumeroPedido < 0 || Object.values(resumo.totais).reduce((a, n) => a + n, 0) !== sessao.ultimoNumeroPedido) throw new FalhaPedido(409, 'Caixa ou contadores inconsistentes. Consulte antes de continuar.', 'ciclo_3h2_inconsistente');
    ciclo = { sessao, resumo, numeracao: { ...numero, path: `${base}/caixas/${sid}` } };
    numeracao = ciclo.numeracao;
  } else if (numeracaoAtiva) {
    try {
      const controle = estado.controleCaixa, sessao = estado.sessaoCaixa;
      const sid = sessaoParaNumeracao(controle);
      numeracao = { ...planejarNumeroPedido(id, pedidoId, controle, sessao), path: `${base}/caixas/${sid}` };
    } catch (e) { if (e instanceof FalhaNumeracao) throw new FalhaPedido(409, e.message, e.codigo); throw e; }
  }
  const ids = [...new Set(p.itens.map(i => i.itemId))];
  const catalogo = estado.catalogo ?? new Map();
  const itens = p.itens.map(l => {
    const item = catalogo.get(l.itemId);
    if (!item) throw new FalhaPedido(409, 'O item não está mais no Cardápio. Atualize antes de confirmar.', 'item_ausente');
    return calcularLinhaAutorizada(item, l, agora);
  });
  let frete;
  if (p.atendimento.tipo === 'entrega' && fretePedidoAtivo) {
    if (!integracao3H2 || !p.conferencia.frete) throw new FalhaPedido(409, 'Calcule o frete antes de registrar a entrega.', 'frete_alterado');
    const f = p.conferencia.frete, avulso = freteAvulso(f);
    if (avulso && (uid !== uidResponsavel || f.autorUid !== uid)) throw new FalhaPedido(403, 'Frete avulso não autorizado.', 'nao_autorizado');
    frete = cotarFreteSincrono(id, p.atendimento, itens.reduce((s, l) => s + l.subtotalCentavos, 0), estado.fonteFrete ?? { tabela: null, loja: null }, avulso ? { avulso: { valorCentavos: f.valorCentavos, tempoMin: f.tempoMin, tempoMax: f.tempoMax }, autorUid: uid } : undefined);
  }
  const totalCentavos = conferirPrecosCriacaoV2(p, itens, frete);
  const previsto = projetarIntencaoPagamentoV2(p, totalCentavos);
  const pagamento = financeiroAtivo && integracao3H2 ? pagamentoPresencialNaCriacao(previsto, totalCentavos) : previsto;
  const registro = { esquema: 1, versaoContrato: 2, estabelecimentoId: id, situacao: 'novo', origem: 'atendimento', moeda: 'BRL', criadoPorUid: uid,
    chaveIdempotencia: p.chaveIdempotencia, hashIntencao, versao: 1, totalCentavos, atendimento: p.atendimento, pagamento, itens, ...(frete ? { frete } : {}), ...numeracao?.vinculo };
  if (validarEstruturaPedido(registro).length) throw new FalhaPedido(409, 'Não foi possível validar o pedido calculado.', 'snapshot_invalido');
  const evento = { tipo: 'criacao', acao: 'criar', atorUid: uid, versao: 1, anterior: null, proxima: 'novo', totalCentavos, ...numeracao?.vinculo };
  let projecoes = null, resumo = null, financeiro = null;
  if (integracao3H2) {
    const instante = new Date(agora).toISOString();
    projecoes = projetarPedido3B(id, pedidoId, { ...registro, criadoEm: instante, atualizadoEm: instante });
    resumo = incrementarNovo3H2(ciclo.resumo);
    if (pagamento.situacao === 'confirmado') {
      const sid = registro.caixaSessaoId;
      const ev = { tipo: 'financeiro', acao: 'receber', atorUid: uid, versaoPedido: 1, revisaoFinanceira: 1, origemConfirmacao: 'declarado_presencial', intencao: { parcelas: pagamento.parcelas.map(({ metodo, valorCentavos }) => ({ metodo, valorCentavos })) }, estabelecimentoId: id, pedidoId, numeroPedido: registro.numeroPedido, caixaOrigemId: sid, caixaMovimentoId: sid, totalCentavos, parcelas: pagamento.parcelas, anterior: 'a_confirmar', proxima: 'confirmado', pagamentoAnterior: previsto };
      financeiro = { evento: ev, movimento: acumularMovimentoCaixa(id, sid, estado.movimentoFinanceiro ?? null, ev), existe: estado.movimentoFinanceiro !== null && estado.movimentoFinanceiro !== undefined };
    }
  }
  return {
    repetido: false,
    dados: { registro, evento, projecoes, resumo, financeiro, numeracao, sessaoCaixa: ciclo?.sessao ?? null },
    resultado: { pedidoId, situacao: 'novo', totalCentavos, repetido: false, ...numeracao?.vinculo },
  };
}
