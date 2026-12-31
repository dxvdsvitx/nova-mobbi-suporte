/** MOBBI — Fase 3: contrato de comandos do Financeiro (Cadastros, CAR, CAP, CEM, CF, VG).
 * Validação e planejamento puros: o mesmo contrato roda no Worker e no Firebase direto.
 * Reaproveita os validadores e modelos canônicos já existentes; não cria uma segunda verdade.
 */
import { validarCadastros, SECOES } from '../../../infra/cloudflare/pedidos/src/cadastros-financeiros.mjs';
import { validarCarManual, validarRegistroCar } from '../../../infra/cloudflare/pedidos/src/car-manual.mjs';
import { validarContasPagar } from '../../../infra/cloudflare/pedidos/src/contas-pagar.mjs';
import { validarCem } from '../../../infra/cloudflare/pedidos/src/contas-movimentacoes.mjs';
import { validarConciliacao } from '../../../infra/cloudflare/pedidos/src/conciliacao-financeira.mjs';
import { vazioCadastros, salvarCadastro, alternarCadastro, excluirCadastro, marcarUtilizacao } from '../../../apps/web/src/modules/financeiro/cadastros.model.mjs';
import { criarObrigacoes, liquidar, editarObrigacao, cancelarObrigacao, reverterPagamento, saldo, baixado, pago, valorItens } from '../../../apps/web/src/modules/financeiro/contas-pagar.model.mjs';
import { registrarMovimentacao, estornarMovimentacao } from '../../../apps/web/src/modules/financeiro/contas-movimentacoes.model.mjs';
import { conferirConciliacao } from '../../../apps/web/src/modules/financeiro/conciliacao-financeira.model.mjs';

export const TIPOS_FINANCEIRO = Object.freeze({
  CADASTROS: 'financeiro.cadastros.salvar',
  CAR: 'financeiro.car.manual',
  CAP: 'financeiro.cap.obrigacao',
  CEM: 'financeiro.cem.movimento',
  CF: 'financeiro.cf.conferir',
  VG: 'financeiro.vg.consultar',
});

const CAD_ACOES = ['criar', 'editar', 'status', 'excluir'];
const CAR_ACOES = ['criar', 'receber', 'solicitar-estorno', 'cancelar-solicitacao-estorno', 'estornar'];
const CAP_ACOES = ['criar', 'baixar', 'editar', 'cancelar', 'reverter'];
const CEM_ACOES = ['registrar', 'estornar'];
const CF_ACOES = ['conferir'];

const canon = x => Array.isArray(x) ? '[' + x.map(canon).join(',') + ']' : x && typeof x === 'object' ? '{' + Object.keys(x).sort().map(k => JSON.stringify(k) + ':' + canon(x[k])).join(',') + '}' : JSON.stringify(x);

/** Valida os parâmetros e devolve a forma normalizada (com estabelecimentoId do comando). */
export function validarParametrosFinanceiro(tipo, parametros) {
  if (!parametros || typeof parametros !== 'object' || Array.isArray(parametros)) throw Error('Parâmetros inválidos.');
  if (typeof parametros.estabelecimentoId !== 'string') throw Error('Estabelecimento inválido.');
  if (tipo === TIPOS_FINANCEIRO.CADASTROS) {
    const p = validarCadastros(parametros);
    if (!CAD_ACOES.includes(p.acao)) throw Error('Ação de cadastro inválida.');
    return p;
  }
  if (tipo === TIPOS_FINANCEIRO.CAR) {
    const p = validarCarManual(parametros);
    if (!CAR_ACOES.includes(p.acao)) throw Error('Ação de CAR inválida.');
    return p;
  }
  if (tipo === TIPOS_FINANCEIRO.CAP) {
    const p = validarContasPagar(parametros);
    if (!CAP_ACOES.includes(p.acao)) throw Error('Ação de CAP inválida.');
    return p;
  }
  if (tipo === TIPOS_FINANCEIRO.CEM) {
    const p = validarCem(parametros);
    if (!CEM_ACOES.includes(p.acao)) throw Error('Ação de CEM inválida.');
    return p;
  }
  if (tipo === TIPOS_FINANCEIRO.CF) {
    const p = validarConciliacao(parametros, null);
    if (!CF_ACOES.includes(p.acao)) throw Error('Ação de conciliação inválida.');
    return p;
  }
  if (tipo === TIPOS_FINANCEIRO.VG) {
    if (!['mes', 'semana', 'anterior'].includes(parametros.periodo)) throw Error('Período inválido.');
    return { estabelecimentoId: parametros.estabelecimentoId, periodo: parametros.periodo };
  }
  throw Error('Comando financeiro desconhecido.');
}

const caminho = (tenant, path) => `estabelecimentos/${tenant}/${path}`;
const esc = (tenant, path, dados, existe) => ({ path: caminho(tenant, path), dados, existe });
const resultCadastros = (base, revisoes) => ({ base, revisoes });

/** Planeja o comando financeiro a partir do estado lido. Puro, sem I/O. */
export function planejarFinanceiro(tipo, parametros, estado = {}, { tenant, uid, agora = Date.now(), hoje } = {}) {
  const t = tenant;
  if (parametros.estabelecimentoId !== t) throw Error('Estabelecimento inválido.');
  if (tipo === TIPOS_FINANCEIRO.CADASTROS) return planejarCadastros(parametros, estado, { tenant: t, uid });
  if (tipo === TIPOS_FINANCEIRO.CAR) return planejarCar(parametros, estado, { tenant: t, uid, hoje });
  if (tipo === TIPOS_FINANCEIRO.CAP) return planejarCap(parametros, estado, { tenant: t, uid, hoje });
  if (tipo === TIPOS_FINANCEIRO.CEM) return planejarCem(parametros, estado, { tenant: t, uid, hoje });
  if (tipo === TIPOS_FINANCEIRO.CF) return planejarCf(parametros, estado, { tenant: t, uid, hoje });
  if (tipo === TIPOS_FINANCEIRO.VG) return planejarVg(parametros, estado, { tenant: t, hoje });
  throw Error('Comando financeiro desconhecido.');
}

function planejarCadastros(p, estado, { tenant, uid }) {
  const base = estado.base ?? vazioCadastros();
  const revisoes = estado.revisoes ?? {};
  const s = p.secao;
  if (revisoes[s] !== p.revisao) throw Error('Cadastro atualizado por outro usuário. Atualize a consulta.');
  const anterior = base[s].find(r => r.id === p.id) ?? null;
  if ((p.acao === 'criar') === Boolean(anterior)) throw Error('Registro inexistente ou já cadastrado.');
  let nova;
  try {
    nova = p.acao === 'excluir' ? excluirCadastro(base, s, p.id)
      : p.acao === 'status' ? alternarCadastro(base, s, p.id)
      : salvarCadastro(base, s, p.draft, p.id);
  } catch (err) { throw Error(err.message); }
  const registros = nova[s];
  if (registros.length > 200 || new TextEncoder().encode(JSON.stringify(registros)).length > 500000) throw Error('Limite da seção atingido. Solicite ampliação antes de cadastrar.');
  const doc = { esquema: 1, estabelecimentoId: tenant, secao: s, revisao: revisoes[s] + 1, registros };
  const intencao = JSON.stringify([p.acao, s, p.id, p.revisao, p.draft ?? null]);
  const evento = { estabelecimentoId: tenant, secao: s, cadastroId: p.id, acao: p.acao, atorUid: uid, intencao, anterior, posterior: registros.find(r => r.id === p.id) ?? null, revisao: doc.revisao };
  const existe = estado.existe?.[s] === true;
  const escritas = [
    esc(tenant, `financeiroCadastros/${s}`, doc, existe),
    esc(tenant, `financeiroCadastrosAuditoria/${p.operacaoId}`, evento, false),
  ];
  return { repetido: false, dados: { escritas }, resultado: resultCadastros(nova, { ...revisoes, [s]: doc.revisao }) };
}

function planejarCar(p, estado, { tenant, uid, hoje }) {
  const receita = estado.receita ?? null;
  const controle = estado.controle ?? null;
  const cemControle = estado.cemControle ?? null;
  const cad = estado.cadastros ?? vazioCadastros();
  const escritas = [];
  const refs = [];
  let nova;
  let movimento = null;
  if (p.acao === 'criar') {
    if (receita) throw Error('Receita já cadastrada.');
    const cat = cad.categorias.find(r => r.id === p.dados.categoriaId && r.ativo);
    if (!cat || cat.natureza !== 'Receita') throw Error('Selecione uma categoria de receita.');
    refs.push({ secao: 'categorias', id: cat.id });
    let cliente = null;
    if (p.dados.clienteId) {
      cliente = cad.pessoas.find(r => r.id === p.dados.clienteId && r.ativo);
      if (!cliente || !cliente.papeis?.includes('Cliente')) throw Error('Pessoa não classificada como cliente.');
      refs.push({ secao: 'pessoas', id: cliente.id });
    }
    nova = { esquema: 1, estabelecimentoId: tenant, id: p.receitaId, revisao: 1, ...p.dados, descricao: p.dados.descricao.trim(), categoria: cat.nome, cliente: cliente?.nome ?? '', estado: 'pendentes', baixa: null, solicitacaoEstorno: null, estorno: null };
  } else {
    if (!receita) throw Error('Receita não encontrada.');
    validarRegistroCar(receita, tenant, p.receitaId);
    if (receita.revisao !== p.revisao) throw Error('Receita alterada. Atualize a consulta.');
    nova = { ...receita, revisao: receita.revisao + 1 };
  }
  const vaiReceber = p.acao === 'receber' || (p.acao === 'criar' && p.baixa !== null);
  const vaiEstornar = p.acao === 'estornar';
  if (vaiReceber || vaiEstornar) {
    if (p.acao === 'receber' && nova.estado !== 'pendentes') throw Error('Receita não está pendente.');
    if (vaiEstornar && nova.estado !== 'estornos') throw Error('Solicite o estorno antes de confirmar a devolução.');
    const mid = 'car_' + p.operacaoId;
    const caminhoMov = `financeiroCemMovimentos/${mid}`;
    if (estado.movimentoExistente) throw Error('Movimento já existente.');
    if (vaiReceber) {
      const forma = cad['formas-de-pagamento'].find(r => r.id === p.baixa.formaId && r.ativo);
      if (!forma) throw Error('Selecione uma forma de pagamento ativa.');
      const conta = cad.contas.find(r => r.id === forma.contaId && r.ativo);
      if (!conta) throw Error('Selecione uma conta ativa.');
      const imediata = forma.prazoDias === 0 && forma.taxaBps === 0 && forma.tarifaCentavos === 0 && forma.parcelasMin === 1 && forma.parcelasMax === 1;
      if (!imediata) throw Error('Forma com prazo, taxa ou parcelamento exige fluxo de liquidação ainda não habilitado.');
      if (!(p.baixa.data >= nova.data && p.baixa.data >= conta.dataReferencia && p.baixa.data <= hoje)) throw Error('Data de recebimento inválida.');
      refs.push({ secao: 'formas-de-pagamento', id: forma.id }, { secao: 'contas', id: conta.id });
      movimento = { id: 'cem_' + mid, tipo: 'entrada', origem: 'receber', descricao: 'Recebimento · ' + nova.descricao, data: p.baixa.data, entradas: [{ contaId: conta.id, centavos: nova.totalCentavos }], registradoPor: uid, estornoDe: null };
      nova = { ...nova, estado: 'recebidos', baixa: { formaId: forma.id, formaNome: forma.nome, metodo: forma.metodo, contaId: conta.id, contaNome: conta.nome, data: p.baixa.data, valorCentavos: nova.totalCentavos, movimentoId: movimento.id } };
    } else {
      const q = nova.baixa;
      const original = estado.movimentoOriginal;
      if (!original || original.estabelecimentoId !== tenant || original.carReceitaId !== nova.id || original.movimento?.id !== q.movimentoId || original.movimento?.origem !== 'receber' || original.movimento?.tipo !== 'entrada' || original.movimento?.data !== q.data || original.movimento?.estornoDe !== null) throw Error('Movimentação original inconsistente.');
      if (!(hoje >= q.data)) throw Error('Data de devolução inválida.');
      movimento = { id: 'cem_' + mid, tipo: 'estorno', origem: 'receber', descricao: 'Devolução · ' + nova.descricao, data: hoje, entradas: [{ contaId: q.contaId, centavos: -nova.totalCentavos }], registradoPor: uid, estornoDe: q.movimentoId };
      nova = { ...nova, estado: 'estornados', estorno: { data: hoje, motivo: p.motivo.trim(), movimentoId: movimento.id, atorUid: uid } };
    }
    escritas.push(esc(tenant, caminhoMov, { esquema: 1, estabelecimentoId: tenant, atorUid: uid, carReceitaId: nova.id, intencao: canon(p), movimento }, false));
    escritas.push(esc(tenant, 'financeiroCemControle/atual', { esquema: 1, estabelecimentoId: tenant, revisao: (cemControle?.revisao ?? 0) + 1 }, Boolean(cemControle)));
  }
  if (p.acao === 'solicitar-estorno') {
    if (nova.estado !== 'recebidos') throw Error('Receita não está recebida.');
    nova = { ...nova, estado: 'estornos', solicitacaoEstorno: { data: hoje, motivo: p.motivo.trim(), atorUid: uid } };
  }
  if (p.acao === 'cancelar-solicitacao-estorno') {
    if (nova.estado !== 'estornos') throw Error('Somente solicitação de estorno pendente pode ser cancelada.');
    nova = { ...nova, estado: 'recebidos', solicitacaoEstorno: null, ultimoCancelamentoEstorno: { data: hoje, motivo: p.motivo.trim(), atorUid: uid } };
  }
  if (refs.length) {
    const vinculado = marcarUtilizacao(cad, refs);
    for (const s of ['categorias', 'pessoas', 'contas', 'formas-de-pagamento']) {
      if (vinculado[s] !== cad[s]) escritas.push(esc(tenant, `financeiroCadastros/${s}`, { esquema: 1, estabelecimentoId: tenant, secao: s, revisao: (estado.revisoesCad?.[s] ?? 0) + 1, registros: vinculado[s] }, true));
    }
  }
  validarRegistroCar(nova, tenant, nova.id);
  const resultado = { id: nova.id, revisao: nova.revisao, estado: nova.estado };
  escritas.push(esc(tenant, `financeiroCarReceitas/${nova.id}`, nova, Boolean(receita)));
  escritas.push(esc(tenant, `financeiroCarAuditoria/${p.operacaoId}`, { esquema: 1, estabelecimentoId: tenant, receitaId: nova.id, atorUid: uid, acao: p.acao, intencao: canon(p), anterior: receita, posterior: nova, resultado, data: hoje }, false));
  escritas.push(esc(tenant, 'financeiroCarControle/atual', { esquema: 1, estabelecimentoId: tenant, revisao: (controle?.revisao ?? 0) + 1, ultimaOperacao: p.operacaoId }, Boolean(controle)));
  return { repetido: false, dados: { escritas }, resultado: { ...resultado, repetida: false } };
}

function planejarCap(p, estado, { tenant, uid, hoje }) {
  const base = estado.cadastros ?? vazioCadastros();
  const origem = estado.origem ?? null;
  const obrigacao = estado.obrigacao ?? null;
  const controle = estado.controle ?? null;
  const escritas = [];
  const op = `financeiroPagarOrigens/${p.origem}`;
  const oc = n => `financeiroPagarObrigacoes/${p.origem}-${n}`;
  const ev = `financeiroPagarAuditoria/${p.operacaoId}`;
  const mov = `financeiroPagarMovimentos/${p.operacaoId}`;
  const dataHoje = hoje ?? new Date().toISOString().slice(0, 10);
  const docObrigacao = (x, revisao) => ({ esquema: 1, estabelecimentoId: tenant, revisao, registro: x, valor: x.valor, saldo: saldo(x), principal: baixado(x), pago: pago(x) });
  let resultado, anterior = null, posterior = null;
  if (p.acao === 'criar') {
    if (origem) throw Error('Lançamento já registrado.');
    if (p.entrada.tipo === 'despesa' && (p.entrada.itens?.length || p.entrada.desconto || p.entrada.documentoCompra)) throw Error('Dados de compra não são válidos em despesa.');
    const novos = criarObrigacoes([], base, p.entrada, p.origem, dataHoje);
    let lista = p.entrada.repeticao === 'mensal' ? novos.slice(0, 1).map(x => ({ ...x, quantidade: 1 })) : novos;
    const primeira = lista[0];
    const [secao, idBenef] = primeira.beneficiario.split(':');
    const refs = [{ secao, id: idBenef }, { secao: 'categorias', id: primeira.categoria }, ...(primeira.subcategoria ? [{ secao: 'categorias', id: primeira.subcategoria }] : [])];
    let baixa = null;
    if (p.baixa) {
      lista = liquidar(lista, base, primeira.id, { ...p.baixa, id: p.operacaoId }, dataHoje);
      refs.push({ secao: 'contas', id: p.baixa.conta });
      baixa = lista[0].pagamentos.at(-1);
      escritas.push(esc(tenant, mov, { esquema: 1, estabelecimentoId: tenant, origem: primeira.origem, obrigacaoId: primeira.id, pagamentoId: baixa.id, contaId: baixa.conta, contaNome: baixa.contaNome, metodo: baixa.metodo, natureza: 'saida', principalCentavos: baixa.principal, saidaCentavos: baixa.saida, jurosCentavos: baixa.juros, multaCentavos: baixa.multa, descontoCentavos: baixa.desconto, data: baixa.data, categoriaId: primeira.categoria, subcategoriaId: primeira.subcategoria, beneficiario: primeira.beneficiario }, false));
    }
    const vinculado = marcarUtilizacao(base, refs);
    for (const s of ['fornecedores', 'pessoas', 'categorias', 'contas']) {
      if (vinculado[s] !== base[s]) escritas.push(esc(tenant, `financeiroCadastros/${s}`, { esquema: 1, estabelecimentoId: tenant, secao: s, revisao: (estado.revisoesCad?.[s] ?? 0) + 1, registros: vinculado[s] }, true));
    }
    const { itens, documento, documentoCompra, observacoes, desconto, ...modelo } = primeira;
    const nova = { esquema: 1, estabelecimentoId: tenant, id: p.origem, revisao: 1, modelo, itens, documento, observacoes, desconto, ...(documentoCompra ? { documentoCompra } : {}), primeiroVencimento: primeira.vencimento, fim: p.entrada.fim || '', materializadas: lista.length, valorAtual: primeira.totalOrigem, encerrada: null };
    escritas.push(esc(tenant, op, nova, false));
    for (const x of lista) escritas.push(esc(tenant, oc(x.numero), docObrigacao(x, 1), false));
    resultado = { origem: p.origem, revisao: 1, materializadas: lista.length };
  } else {
    if (!origem) throw Error('Lançamento não encontrado.');
    if (!obrigacao) throw Error('Obrigação não encontrada.');
    if (obrigacao.revisao !== p.revisao) throw Error('Obrigação alterada. Atualize a consulta.');
    const x = obrigacao.registro;
    anterior = { id: x.id, revisao: obrigacao.revisao };
    let y;
    if (p.acao === 'baixar') {
      if (x.pagamentos.length >= 100) throw Error('Limite de baixas desta obrigação atingido.');
      y = liquidar([x], base, x.id, { ...p.baixa, id: p.operacaoId }, dataHoje)[0];
      const q = y.pagamentos.at(-1);
      const vinculado = marcarUtilizacao(base, [{ secao: 'contas', id: p.baixa.conta }]);
      for (const s of ['fornecedores', 'pessoas', 'categorias', 'contas']) {
        if (vinculado[s] !== base[s]) escritas.push(esc(tenant, `financeiroCadastros/${s}`, { esquema: 1, estabelecimentoId: tenant, secao: s, revisao: (estado.revisoesCad?.[s] ?? 0) + 1, registros: vinculado[s] }, true));
      }
      escritas.push(esc(tenant, mov, { esquema: 1, estabelecimentoId: tenant, origem: x.origem, obrigacaoId: x.id, pagamentoId: q.id, contaId: q.conta, contaNome: q.contaNome, metodo: q.metodo, natureza: 'saida', principalCentavos: q.principal, saidaCentavos: q.saida, jurosCentavos: q.juros, multaCentavos: q.multa, descontoCentavos: q.desconto, data: q.data, categoriaId: x.categoria, subcategoriaId: x.subcategoria, beneficiario: x.beneficiario }, false));
    } else if (p.acao === 'editar') {
      y = editarObrigacao([x], x.id, p.dados, dataHoje)[0];
    } else if (p.acao === 'cancelar') {
      y = cancelarObrigacao([x], x.id, p.motivo, dataHoje)[0];
    } else {
      y = reverterPagamento([x], x.id, p.pagamentoId, p.motivo, dataHoje)[0];
      const q = y.pagamentos.find(v => v.id === p.pagamentoId);
      escritas.push(esc(tenant, mov, { esquema: 1, estabelecimentoId: tenant, origem: x.origem, obrigacaoId: x.id, pagamentoId: q.id, contaId: q.conta, contaNome: q.contaNome, metodo: q.metodo, natureza: 'reversao-saida', principalCentavos: q.principal, saidaCentavos: q.saida, jurosCentavos: q.juros, multaCentavos: q.multa, descontoCentavos: q.desconto, data: dataHoje, motivo: p.motivo.trim(), categoriaId: x.categoria, subcategoriaId: x.subcategoria, beneficiario: x.beneficiario }, false));
    }
    escritas.push(esc(tenant, oc(p.numero), docObrigacao(y, obrigacao.revisao + 1), true));
    resultado = { origem: p.origem, numero: p.numero, revisao: obrigacao.revisao + 1 };
  }
  escritas.push(esc(tenant, ev, { esquema: 1, estabelecimentoId: tenant, atorUid: uid, acao: p.acao, origem: p.origem, intencao: canon(p), anterior, posterior, resultado, data: dataHoje }, false));
  escritas.push(esc(tenant, 'financeiroPagarControle/atual', { esquema: 1, estabelecimentoId: tenant, revisao: (controle?.revisao ?? 0) + 1, ultimaOperacao: p.operacaoId, ultimaOrigem: p.origem, operacaoAnterior: controle?.ultimaOperacao ?? '' }, Boolean(controle)));
  return { repetido: false, dados: { escritas }, resultado: { ...resultado, repetida: false } };
}

function planejarCem(p, estado, { tenant, uid, hoje }) {
  const contas = estado.contas ?? [];
  const movimentos = estado.movimentos ?? [];
  const controle = estado.controle ?? null;
  const base = { contas, movimentos, hoje: hoje ?? new Date().toISOString().slice(0, 10), sequencia: 1 };
  let nova;
  try {
    nova = p.acao === 'registrar' ? registrarMovimentacao(base, p.dados) : estornarMovimentacao(base, p.movimentoId, p.motivo);
  } catch (err) { throw Error(err.message); }
  const movimento = { ...nova.movimentos.at(-1), id: 'cem_' + p.operacaoId, registradoPor: uid };
  const ids = new Set(movimento.entradas.map(e => e.contaId));
  const escritas = [];
  const cadContas = estado.cadastroContas;
  if (cadContas) {
    const registros = cadContas.registros.map(r => ids.has(r.id) ? { ...r, jaUtilizado: true } : r);
    escritas.push(esc(tenant, 'financeiroCadastros/contas', { esquema: 1, estabelecimentoId: tenant, secao: 'contas', revisao: cadContas.revisao + 1, registros }, true));
  }
  escritas.push(esc(tenant, `financeiroCemMovimentos/${p.operacaoId}`, { esquema: 1, estabelecimentoId: tenant, atorUid: uid, intencao: canon(p), movimento }, false));
  escritas.push(esc(tenant, 'financeiroCemControle/atual', { esquema: 1, estabelecimentoId: tenant, revisao: (controle?.revisao ?? 0) + 1 }, Boolean(controle)));
  return { repetido: false, dados: { escritas }, resultado: { id: movimento.id, repetida: false } };
}

function planejarCf(p, estado, { tenant, uid, hoje }) {
  const linha = estado.linha;
  if (!linha) throw Error('Registro de conciliação não encontrado.');
  const { r, base, ref, anterior } = linha;
  if (r.id !== p.id || r.tipo !== p.tipo || r.data !== p.data || r.fonte !== p.fonte || r.revisao !== p.revisao) throw Error('Registro alterado. Atualize a consulta.');
  if (r.estado === 'recebidos') throw Error('Registro já conciliado.');
  if (p.valor !== r.previsto && !p.motivo.trim()) throw Error('Informe uma observação para a divergência.');
  const registro = { ...base, estado: p.valor === r.previsto ? 'recebidos' : 'estornos', conferido: p.valor, revisao: r.revisao + 1, autor: estado.autor ?? uid, motivo: p.motivo.trim(), dataConferencia: hoje ?? new Date().toISOString().slice(0, 10), eventoId: p.operacaoId };
  const escritas = [
    esc(tenant, `financeiroConciliacaoRegistros/${p.id}`, { esquema: 1, estabelecimentoId: tenant, revisao: registro.revisao, operacaoId: p.operacaoId, registro }, Boolean(anterior)),
    esc(tenant, `financeiroConciliacaoAuditoria/${p.operacaoId}`, { esquema: 1, estabelecimentoId: tenant, operacaoId: p.operacaoId, atorUid: uid, registro, anterior: anterior?.registro ?? null, fonteRef: ref, criadoEm: hoje }, false),
    esc(tenant, 'financeiroConciliacaoControle/atual', { esquema: 1, estabelecimentoId: tenant, revisao: (estado.controle?.revisao ?? 0) + 1, ultimaOperacao: p.operacaoId }, Boolean(estado.controle)),
  ];
  return { repetido: false, dados: { escritas }, resultado: { id: p.id, repetida: false, revisao: registro.revisao } };
}

function planejarVg(p, estado, { tenant, hoje }) {
  return { repetido: false, dados: null, resultado: { periodo: p.periodo, linhas: estado.linhas ?? [], revisao: estado.revisao ?? 0 } };
}
