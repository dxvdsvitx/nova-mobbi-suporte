import test from 'node:test';
import assert from 'node:assert/strict';
import { ESQUEMA_COMANDO, idDoComando, impressaoDoComando } from '../packages/fundacao/src/comando.mjs';
import { CODIGOS } from '../packages/fundacao/src/resultado.mjs';
import { projetarPedido3B } from '../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
import { TIPOS_DELIVERY } from '../packages/dominio-delivery/src/comandos.mjs';
import { executarComandoDelivery, executarComandoPedidos } from '../infra/cloudflare/pedidos/src/comandos.mjs';

const TENANT = 'loja_a';
const DONO = 'uid_1';
const EMAIL = 'dono@teste.invalid';
const PID = 'p_' + 'a'.repeat(48);
const SID = '11111111-1111-4111-8111-111111111111';

function ambiente() {
  const docs = new Map();
  docs.set(`acessosWeb/${DONO}`, { uid: DONO, email: EMAIL, estabelecimentoId: TENANT, ativo: true, papel: 'responsavel' });
  docs.set(`estabelecimentos/${TENANT}`, { situacao: 'ativo', plano: 'plus' });
  docs.set(`planosWeb/${TENANT}`, { estabelecimentoId: TENANT, plano: 'plus' });
  docs.set(`convitesWeb/${EMAIL}`, { email: EMAIL, estabelecimentoId: TENANT, papel: 'responsavel', gestaoWeb: false, situacao: 'aceito' });
  docs.set('infraestrutura/pedidosContingencia', { ativa: false, versao: 2 });
  docs.set(`estabelecimentos/${TENANT}/caixaControle/atual`, { sessaoId: SID, situacao: 'aberto', versao: 3 });
  docs.set(`estabelecimentos/${TENANT}/caixas/${SID}`,{sessaoId:SID,estabelecimentoId:TENANT,situacao:'aberto',versaoAbertura:3,ultimoNumeroPedido:1});
  docs.set(`estabelecimentos/${TENANT}/deliveryEntregas/${PID}`, { esquema: 1, estabelecimentoId: TENANT, id: PID, caixaId: SID, ticket: '001', cliente: 'Cliente', bairro: 'Centro', endereco: 'Rua X, 1', referencia: '', distanciaKm: 1, prontoEm: 900, prazoEm: 2000, status: 'disponivel', saida: '', ordemSaida: null, entregador: '', entregadorId: '', modalidade: '', aceitoEm: null, entregueEm: null, cancelamento: null, grupo: false, historico: [] });
  const d={ esquema: 1, versaoContrato: 2, estabelecimentoId: TENANT, situacao: 'finalizado', origem: 'atendimento', caixaSessaoId: SID, numeroPedido: 1, versao: 2, criadoEm: '2026-12-27T10:00:00Z', atualizadoEm: '2026-12-27T10:05:00Z', pagamento: { situacao: 'confirmado', momento: 'depois', parcelas: [{ metodo: 'dinheiro', valorCentavos: 3600 }], revisaoFinanceira: 0 }, totalCentavos: 3600, atendimento: { tipo: 'entrega', nomeCliente: 'Cliente', bairro: 'Centro', endereco: 'Rua X', numero: '1', cidade: 'Rio Branco', uf: 'AC', cep: '69900000', complementoEndereco: '', observacoesEntrega: '' }, itens: [{ itemId: 'i1', nome: 'Estrogonofe', quantidade: 1, unitarioCentavos: 3600, subtotalCentavos: 3600, variacao: null, escolhas: [] }] };
  docs.set('estabelecimentos/' + TENANT + '/pedidos/' + PID, d);
  try { const proj = projetarPedido3B(TENANT, PID, d); docs.set('estabelecimentos/' + TENANT + '/pedidosOperacionais/' + PID, proj.operacional); docs.set('estabelecimentos/' + TENANT + '/pedidosOperacionaisValores/' + PID, proj.valores); } catch (e) { /* ignored */ }
  docs.set('estabelecimentos/' + TENANT + '/pedidosResumo/contadores', { esquema: 1, estabelecimentoId: TENANT, escopo: 'piloto-3cd', revisao: 5, totais: { novo: 0, confirmado: 0, finalizado: 1, cancelado: 0 } });
  docs.set(`estabelecimentos/${TENANT}/configuracoes/loja`, { estabelecimentoId: TENANT, nome: 'Loja A' });
  const gravacoes = [];
  const tx = {
    async ler(paths) { return paths.map(p => docs.get(p) ?? null); },
    async listarDelivery(tenant, sid) { return [...docs.values()].filter(d => d && d.esquema === 1 && d.estabelecimentoId === tenant && d.caixaId === sid && d.id && d.status); },
    async cancelarEntregaPedidoAtomico(tenant, id, patch, projecoes, evento, resumo, entrega, recibo) {
      gravacoes.push({ tenant, cancelamento: { id, patch, projecoes, evento, resumo, entrega }, recibo });
      if (patch) {
        const path = 'estabelecimentos/' + tenant + '/pedidos/' + id;
        const ant = docs.get(path) || {};
        docs.set(path, { ...ant, ...patch });
      }
      if (projecoes) {
        const opPath = 'estabelecimentos/' + tenant + '/pedidosOperacionais/' + id;
        const vaPath = 'estabelecimentos/' + tenant + '/pedidosOperacionaisValores/' + id;
        docs.set(opPath, { ...docs.get(opPath), ...projecoes.operacional });
        docs.set(vaPath, { ...docs.get(vaPath), ...projecoes.valores });
      }
      if (entrega) docs.set('estabelecimentos/' + tenant + '/deliveryEntregas/' + id, entrega);
      if (recibo) docs.set(recibo.path, recibo.dados);
    },
    async gravarDelivery(tenant, escritas, recibo) {
      gravacoes.push({ tenant, escritas, recibo });
      for (const e of escritas) docs.set(e.path, { ...docs.get(e.path), ...e.dados });
      if (recibo) docs.set(recibo.path, recibo.dados);
    },
    async fechar() {},
  };
  return { docs, tx, gravacoes };
}

const comando = (tipo, parametros, extra = {}) => ({
  esquema: ESQUEMA_COMANDO,
  tenantId: TENANT,
  atorUid: DONO,
  tipo,
  chaveIdempotencia: 'chave-del-0001',
  parametros,
  versaoEsperada: 0,
  modoVersao: 2,
  ...extra,
});

async function corpo(cmd) {
  return { comando: cmd, comandoId: await idDoComando(cmd), impressao: await impressaoDoComando(cmd) };
}

test('Delivery Worker: aceitar corrida com recibo e repetição devolve o mesmo resultado', async () => {
  const a = ambiente();
  const cmd = comando(TIPOS_DELIVERY.CORRIDA, { estabelecimentoId: TENANT, acao: 'aceitar', pedidoId: PID });
  const r1 = await executarComandoDelivery(a.tx, { uid: DONO, email: EMAIL }, await corpo(cmd), { uidResponsavel: DONO });
  assert.equal(r1.ok, true);
  assert.equal(r1.codigo, CODIGOS.OK);
  assert.equal(a.docs.get(`estabelecimentos/${TENANT}/deliveryEntregas/${PID}`).status, 'rota');
  assert.equal(a.docs.get(`estabelecimentos/${TENANT}/deliveryEntregas/${PID}`).entregadorId, DONO);
  assert.equal(a.docs.get(`estabelecimentos/${TENANT}/fundacaoComandos/${r1.comandoId}`).comandoId, r1.comandoId);
  const r2 = await executarComandoDelivery(a.tx, { uid: DONO, email: EMAIL }, await corpo(cmd), { uidResponsavel: DONO });
  assert.equal(r2.codigo, CODIGOS.DUPLICADO);
  assert.equal(a.gravacoes.length, 1);
});

test('Delivery Worker: despachante roteia comando de delivery', async () => {
  const a = ambiente();
  const cmd = comando(TIPOS_DELIVERY.CORRIDA, { estabelecimentoId: TENANT, acao: 'aceitar', pedidoId: PID }, { chaveIdempotencia: 'chave-del-despacho' });
  const r = await executarComandoPedidos(a.tx, { uid: DONO, email: EMAIL }, await corpo(cmd), { uidResponsavel: DONO });
  assert.equal(r.ok, true);
});

test('Delivery Worker: entregar e cancelar corrida', async () => {
  const a = ambiente();
  const cmdAceitar = comando(TIPOS_DELIVERY.CORRIDA, { estabelecimentoId: TENANT, acao: 'aceitar', pedidoId: PID });
  await executarComandoDelivery(a.tx, { uid: DONO, email: EMAIL }, await corpo(cmdAceitar), { uidResponsavel: DONO });
  const cmdEntregar = comando(TIPOS_DELIVERY.CORRIDA, { estabelecimentoId: TENANT, acao: 'entregar', pedidoId: PID }, { chaveIdempotencia: 'chave-del-0002' });
  const r = await executarComandoDelivery(a.tx, { uid: DONO, email: EMAIL }, await corpo(cmdEntregar), { uidResponsavel: DONO });
  assert.equal(r.ok, true);
  assert.equal(a.docs.get(`estabelecimentos/${TENANT}/deliveryEntregas/${PID}`).status, 'entregue');
  const b = ambiente();
  const cmdCancelar = comando(TIPOS_DELIVERY.CORRIDA, { estabelecimentoId: TENANT, acao: 'cancelar', pedidoId: PID, motivo: 'Cliente desistiu' }, { chaveIdempotencia: 'chave-del-0003' });
  const rc = await executarComandoDelivery(b.tx, { uid: DONO, email: EMAIL }, await corpo(cmdCancelar), { uidResponsavel: DONO });
  assert.equal(rc.ok, true);
  assert.equal(b.docs.get(`estabelecimentos/${TENANT}/deliveryEntregas/${PID}`).status, 'cancelado');
});

test('Delivery Worker: impressão devolve expedição do pedido finalizado', async () => {
  const a = ambiente();
  const cmd = comando(TIPOS_DELIVERY.IMPRESSAO, { estabelecimentoId: TENANT, pedidoId: PID, caixaSessaoId: SID, numeroPedido: 1, versao: 2, revisaoFinanceira: 0 });
  const r = await executarComandoDelivery(a.tx, { uid: DONO, email: EMAIL }, await corpo(cmd), { uidResponsavel: DONO });
  assert.equal(r.ok, true);
  assert.equal(r.dados.pedidoId, PID);
  assert.equal(r.dados.nomeEstabelecimento, 'Loja A');
  assert.equal(r.dados.atendimento.tipo, 'entrega');
});

test('Delivery Worker: autor divergente é negado', async () => {
  const a = ambiente();
  const cmd = comando(TIPOS_DELIVERY.CORRIDA, { estabelecimentoId: TENANT, acao: 'aceitar', pedidoId: PID }, { atorUid: 'uid_2' });
  await assert.rejects(executarComandoDelivery(a.tx, { uid: DONO, email: EMAIL }, await corpo(cmd), { uidResponsavel: DONO }), /negado/i);
});test('Delivery Worker: cancelar preserva DUPLICADO e CONFLITO', async () => {
  const a = ambiente();
  const cmdAceitar = comando(TIPOS_DELIVERY.CORRIDA, { estabelecimentoId: TENANT, acao: 'aceitar', pedidoId: PID });
  await executarComandoDelivery(a.tx, { uid: DONO, email: EMAIL }, await corpo(cmdAceitar), { uidResponsavel: DONO });
  const cmdEntregar = comando(TIPOS_DELIVERY.CORRIDA, { estabelecimentoId: TENANT, acao: 'entregar', pedidoId: PID }, { chaveIdempotencia: 'chave-del-0002' });
  await executarComandoDelivery(a.tx, { uid: DONO, email: EMAIL }, await corpo(cmdEntregar), { uidResponsavel: DONO });
  const b = ambiente();
  const cmdCancelar = comando(TIPOS_DELIVERY.CORRIDA, { estabelecimentoId: TENANT, acao: 'cancelar', pedidoId: PID, motivo: 'Motivo A' }, { chaveIdempotencia: 'chave-del-0003' });
  const rc1 = await executarComandoDelivery(b.tx, { uid: DONO, email: EMAIL }, await corpo(cmdCancelar), { uidResponsavel: DONO });
  assert.equal(rc1.ok, true);
  assert.equal(rc1.codigo, CODIGOS.OK);
  assert.equal(b.gravacoes.length, 1);
  const rc2 = await executarComandoDelivery(b.tx, { uid: DONO, email: EMAIL }, await corpo(cmdCancelar), { uidResponsavel: DONO });
  assert.equal(rc2.codigo, CODIGOS.DUPLICADO);
  assert.equal(b.gravacoes.length, 1);
  const cmdCancelar2 = comando(TIPOS_DELIVERY.CORRIDA, { estabelecimentoId: TENANT, acao: 'cancelar', pedidoId: PID, motivo: 'Motivo B' }, { chaveIdempotencia: 'chave-del-0003' });
  const rc3 = await executarComandoDelivery(b.tx, { uid: DONO, email: EMAIL }, await corpo(cmdCancelar2), { uidResponsavel: DONO });
  assert.equal(rc3.codigo, CODIGOS.CONFLITO);
  assert.equal(b.gravacoes.length, 1);
});
