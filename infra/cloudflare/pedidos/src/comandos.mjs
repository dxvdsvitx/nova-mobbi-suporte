/** MOBBI — Fase 2: rota de comandos do Worker de pedidos (Configurações e Fretes).
 * Mesmo contrato da fundação: recibo imutável, permissão por vínculo, idempotência.
 */
import { validarComando, idDoComando, impressaoDoComando } from '../../../../packages/fundacao/src/comando.mjs';
import { caminhoDoRecibo, executarComRecibo, ESQUEMA_RECIBO } from '../../../../packages/fundacao/src/recibo.mjs';
import { resultadoOk } from '../../../../packages/fundacao/src/resultado.mjs';
import { transicionarPedido3CD } from './transicoes-3cd.mjs';
import { TIPOS_CONFIGURACOES, validarParametrosConfiguracoes, planejarConfiguracoes, dadosLojaValidos } from '../../../../packages/dominio-configuracoes/src/comandos.mjs';
import { TIPOS_FRETES, validarParametrosFretes, planejarFretes } from '../../../../packages/dominio-delivery/src/comandos.mjs';
import { TIPOS_USUARIOS, validarParametrosUsuarios, planejarUsuarios } from '../../../../packages/dominio-usuarios/src/comandos.mjs';
import { TIPOS_CAIXA, validarParametrosCaixa, planejarCaixa } from '../../../../packages/dominio-caixa/src/comandos.mjs';
import { TIPOS_PEDIDOS, validarParametrosPedidos, planejarPedidos } from '../../../../packages/dominio-pedidos/src/comandos.mjs';
import { TIPOS_FINANCEIRO, validarParametrosFinanceiro, planejarFinanceiro } from '../../../../packages/dominio-financeiro/src/comandos.mjs';
import { TIPOS_DELIVERY, validarParametrosDelivery, planejarDelivery } from '../../../../packages/dominio-delivery/src/comandos.mjs';
import { janelaFinanceira } from '../../../../apps/web/src/modules/financeiro/periodo.model.mjs';
import { vazioCadastros } from '../../../../apps/web/src/modules/financeiro/cadastros.model.mjs';
import { montarRazao } from './contas-movimentacoes.mjs';
import { operarVisaoGeral } from './visao-geral.mjs';
import { intencaoCanonicaV2 } from './contrato-criacao-v2.mjs';
import { normalizarContadores3F, CAMINHO_CONTADORES_3F } from '../../../../apps/web/src/modules/pedidos/contadoresFila.model.mjs';
import { FalhaPedido } from './operacao.mjs';
import { avaliarPermissaoPedido } from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import { permissoesDoVinculo, permissaoConcedida } from '../../../../apps/web/src/modules/usuarios/permissoes.model.mjs';
import { fretesVazios } from './delivery.mjs';
import { lerPedidoCancelamentoEntrega, planejarCancelamentoPedidoEntrega } from './cancelamento-entrega.mjs';

export const ROTA_COMANDOS = '/v2/comandos';

const PERMISSAO_FRETE = {
  [TIPOS_FRETES.BAIRRO]: 'fretes.gerenciar',
  [TIPOS_FRETES.MAPEAR]: 'fretes.mapear',
  [TIPOS_FRETES.RESOLVER_ORIGEM]: 'fretes.mapear',
  [TIPOS_FRETES.REAJUSTAR]: 'fretes.reajustar',
};

function conferirComando(corpo, identidade) {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) throw new FalhaPedido(400, 'Pedido inválido.', 'comando_invalido');
  let cmd;
  try { cmd = validarComando(corpo.comando); } catch (erro) { throw new FalhaPedido(400, erro.message, 'comando_invalido'); }
  if (cmd.atorUid !== identidade.uid) throw new FalhaPedido(403, 'Acesso negado.', 'comando_negado');
  return cmd;
}

async function conferirAcesso(tx, identidade, tenantId, uidResponsavel) {
  const b = 'estabelecimentos/' + tenantId;
  const [v, e, plano, c] = await tx.ler(['acessosWeb/' + identidade.uid, b, 'planosWeb/' + tenantId, 'convitesWeb/' + identidade.email]);
  const dono = identidade.uid === uidResponsavel && v?.gestaoWeb !== true && v?.revogado !== true && avaliarPermissaoPedido({ autenticacao: identidade, vinculo: v, estabelecimento: e, plano }, tenantId, 'consultar').permitido;
  const col = v?.uid === identidade.uid && v?.email === identidade.email && v?.estabelecimentoId === tenantId && v?.revogado !== true && e?.situacao === 'ativo' && ['essencial', 'plus', 'pro'].includes(e.plano) && plano?.estabelecimentoId === tenantId && plano?.plano === e.plano;
  const perms = permissoesDoVinculo(v, c);
  return { dono, col, perms, v };
}

export async function executarComandoConfiguracoes(tx, identidade, corpo, { uidResponsavel, agora = Date.now() } = {}) {
  const cmd = conferirComando(corpo, identidade);
  const id = await idDoComando(cmd);
  const impressao = await impressaoDoComando(cmd);
  if (corpo.comandoId !== id || corpo.impressao !== impressao) throw new FalhaPedido(400, 'Pedido inválido.', 'comando_invalido');
  if (cmd.tipo !== TIPOS_CONFIGURACOES.DADOS_SALVAR) throw new FalhaPedido(400, 'Comando desconhecido.', 'comando_invalido');
  let parametros;
  try { parametros = validarParametrosConfiguracoes(cmd.tipo, cmd.parametros); } catch (erro) { throw new FalhaPedido(400, erro.message, 'comando_invalido'); }
  const t = cmd.tenantId, b = 'estabelecimentos/' + t;
  const caminho = caminhoDoRecibo(t, id);
  const lojaPath = b + '/configuracoes/loja';
  const [recibo, ant, infra] = await tx.ler([caminho, lojaPath, 'infraestrutura/pedidosContingencia']);
  const { dono, col, perms } = await conferirAcesso(tx, identidade, t, uidResponsavel);
  const tem = a => dono || Boolean(col && permissaoConcedida(perms, 'configuracoes.dados.' + a));
  if (!tem('consultar') || !tem('editar')) throw new FalhaPedido(403, 'Acesso negado.', 'comando_negado');
  if (infra?.ativa !== false) throw new FalhaPedido(409, 'Alterações temporariamente indisponíveis. Tente novamente mais tarde.', 'configuracoes_indisponiveis');
  let dadosGravados = null, reciboGravado = null;
  const resultado = await executarComRecibo({
    ler: async () => recibo,
    gravar: (caminhoRecibo, dados) => { reciboGravado = { path: caminhoRecibo, dados }; },
    caminho, comando: cmd, id, impressao,
    aplicar: () => {
      const planoDoc = planejarConfiguracoes(cmd.tipo, parametros, { ant }, { tenant: t, uid: identidade.uid, agora });
      dadosGravados = planoDoc.dados;
      return { versao: planoDoc.dados.revisao, dados: planoDoc.resultado };
    },
  });
  if (reciboGravado) await tx.gravarConfiguracoesLoja(t, dadosGravados, reciboGravado);
  return resultado;
}

export async function executarComandoFretes(tx, identidade, corpo, { uidResponsavel, agora = Date.now(), configuracoesAtivas = true } = {}) {
  const cmd = conferirComando(corpo, identidade);
  const id = await idDoComando(cmd);
  const impressao = await impressaoDoComando(cmd);
  if (corpo.comandoId !== id || corpo.impressao !== impressao) throw new FalhaPedido(400, 'Pedido inválido.', 'comando_invalido');
  if (!Object.hasOwn(PERMISSAO_FRETE, cmd.tipo)) throw new FalhaPedido(400, 'Comando desconhecido.', 'comando_invalido');
  let parametros;
  try { parametros = validarParametrosFretes(cmd.tipo, cmd.parametros); } catch (erro) { throw new FalhaPedido(400, erro.message, 'comando_invalido'); }
  const t = cmd.tenantId, b = 'estabelecimentos/' + t;
  const caminho = caminhoDoRecibo(t, id);
  const fretesPath = b + '/deliveryFretes/atual';
  const lojaPath = b + '/configuracoes/loja';
  const [recibo, antDoc, loja, infra] = await tx.ler([caminho, fretesPath, lojaPath, 'infraestrutura/pedidosContingencia']);
  const { dono, col, perms } = await conferirAcesso(tx, identidade, t, uidResponsavel);
  const tem = a => dono || Boolean(col && permissaoConcedida(perms, 'delivery.' + a));
  if (!tem(PERMISSAO_FRETE[cmd.tipo])) throw new FalhaPedido(403, 'Acesso negado.', 'comando_negado');
  if (infra?.ativa !== false) throw new FalhaPedido(409, 'Alterações nas entregas temporariamente indisponíveis.', 'delivery_indisponivel');
  const ant = antDoc ?? fretesVazios(t);
  if (ant.estabelecimentoId !== t || ant.esquema !== 1 || !Number.isSafeInteger(ant.revisao) || !Array.isArray(ant.bairros)) throw new FalhaPedido(409, 'Configuração inconsistente.', 'delivery');
  const lojaValida = Boolean(loja) && dadosLojaValidos(loja, t);
  if (loja && !lojaValida) throw new FalhaPedido(409, 'Dados da loja inconsistentes.', 'delivery');
  let dadosGravados = null, reciboGravado = null, resultado = null;
  const r = await executarComRecibo({
    ler: async () => recibo,
    gravar: (caminhoRecibo, dados) => { reciboGravado = { path: caminhoRecibo, dados }; },
    caminho, comando: cmd, id, impressao,
    aplicar: () => {
      const plano = planejarFretes(cmd.tipo, parametros, { ant, loja, lojaValida }, { ator: { uid: identidade.uid }, agora, configuracoesAtivas });
      dadosGravados = plano.dados;
      resultado = plano.resultado;
      return { versao: plano.dados ? Number(plano.dados.revisao) : Number(ant.revisao), dados: plano.resultado };
    },
  });
  if (reciboGravado) {
    if (cmd.tipo === TIPOS_FRETES.RESOLVER_ORIGEM) await tx.gravarConfiguracoesLoja(t, dadosGravados, reciboGravado);
    else await tx.gravarDelivery(t, [{ path: fretesPath, dados: dadosGravados }], reciboGravado);
  }
  return r;
}

/** Despacha pelo tipo do comando. */
export async function executarComandoPedidos(tx, identidade, corpo, opcoes = {}) {
  const tipo = corpo?.comando?.tipo;
  if (tipo === TIPOS_CONFIGURACOES.DADOS_SALVAR) return executarComandoConfiguracoes(tx, identidade, corpo, opcoes);
  if (Object.hasOwn(PERMISSAO_FRETE, tipo)) return executarComandoFretes(tx, identidade, corpo, opcoes);
  if (tipo === TIPOS_USUARIOS.PERMISSOES_SALVAR) return executarComandoUsuarios(tx, identidade, corpo, opcoes);
  if (tipo === TIPOS_CAIXA.ABRIR || tipo === TIPOS_CAIXA.FECHAR) return executarComandoCaixa(tx, identidade, corpo, opcoes);
  if (tipo === TIPOS_PEDIDOS.TRANSICAO) return executarComandoPedidosTransicao(tx, identidade, corpo, opcoes);
  if (tipo === TIPOS_PEDIDOS.CRIAR) return executarComandoPedidosCriar(tx, identidade, corpo, opcoes);
  if (Object.values(TIPOS_FINANCEIRO).includes(tipo)) return executarComandoFinanceiro(tx, identidade, corpo, opcoes);
  if (Object.values(TIPOS_DELIVERY).includes(tipo)) return executarComandoDelivery(tx, identidade, corpo, opcoes);
  throw new FalhaPedido(400, 'Comando desconhecido.', 'comando_invalido');
}

async function sha256Hex(texto) {
  const bytes = new TextEncoder().encode(texto);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
}

export async function executarComandoPedidosCriar(tx, identidade, corpo, { uidResponsavel, agora = Date.now(), numeracaoAtiva = false, integracao3H2 = false, financeiroAtivo = false, fretePedidoAtivo = false, contingenciaIntegrada = false } = {}) {
  const cmd = conferirComando(corpo, identidade);
  const id = await idDoComando(cmd);
  const impressao = await impressaoDoComando(cmd);
  if (corpo.comandoId !== id || corpo.impressao !== impressao) throw new FalhaPedido(400, 'Pedido inválido.', 'comando_invalido');
  let parametros;
  try { parametros = validarParametrosPedidos(cmd.tipo, cmd.parametros); } catch (erro) { throw new FalhaPedido(400, erro.message, 'comando_invalido'); }
  const t = cmd.tenantId, b = 'estabelecimentos/' + t;
  const caminho = caminhoDoRecibo(t, id);
  const hashIntencao = await sha256Hex(intencaoCanonicaV2(parametros));
  const pedidoId = 'p_' + (await sha256Hex(`${identidade.uid}|${parametros.chaveIdempotencia}`)).slice(0, 48);
  const pedidoPath = `${b}/pedidos/${pedidoId}`;
  const ids = [...new Set(parametros.itens.map(i => i.itemId))];
  const [recibo, vinculo, estabelecimento, plano, existente, reserva, infra, controleCaixa, resumoDoc] = await tx.ler([
    caminho, `acessosWeb/${identidade.uid}`, b, `planosWeb/${t}`, pedidoPath, `${b}/reservasPedidos/${pedidoId}`, 'infraestrutura/pedidosContingencia',
    `${b}/caixaControle/atual`, `${b}/${CAMINHO_CONTADORES_3F}`,
  ]);
  const { dono, col, v } = await conferirAcesso(tx, identidade, t, uidResponsavel);
  if (identidade.uid !== uidResponsavel || v?.revogado === true || v?.gestaoWeb === true || !dono) throw new FalhaPedido(403, 'Operação não autorizada.', 'nao_autorizado');
  if (infra?.ativa !== false) throw new FalhaPedido(409, 'Operação de pedidos temporariamente indisponível. Tente novamente mais tarde.', 'pedidos_contingencia');
  const resumoContadores = normalizarContadores3F(t, resumoDoc);
  let sessaoCaixa = null;
  if (integracao3H2 || numeracaoAtiva) {
    const sid = controleCaixa?.sessaoId;
    if (sid) sessaoCaixa = (await tx.ler([`${b}/caixas/${sid}`]))[0];
  }
  const catalogoDocs = await tx.ler(ids.map(itemId => `${b}/cardapioItens/${itemId}`));
  const catalogo = new Map(ids.map((itemId, i) => [itemId, catalogoDocs[i]]));
  let fonteFrete = null;
  if (parametros.atendimento.tipo === 'entrega' && fretePedidoAtivo) {
    const [tabela, loja] = await tx.ler([`${b}/deliveryFretes/atual`, `${b}/configuracoes/loja`]);
    fonteFrete = { tabela, loja };
  }
  let movimentoFinanceiro = null;
  if (financeiroAtivo && integracao3H2 && controleCaixa?.sessaoId) {
    movimentoFinanceiro = (await tx.ler([`${b}/financeiroCaixas/${controleCaixa.sessaoId}`]))[0];
  }
  let projecaoOperacional = null, projecaoValores = null;
  if (existente && integracao3H2) {
    [projecaoOperacional, projecaoValores] = await tx.ler([`${b}/pedidosOperacionais/${pedidoId}`, `${b}/pedidosOperacionaisValores/${pedidoId}`]);
  }
  let dadosGravados = null, reciboGravado = null;
  const r = await executarComRecibo({
    ler: async () => recibo,
    gravar: (caminhoRecibo, dados) => { reciboGravado = { path: caminhoRecibo, dados }; },
    caminho, comando: cmd, id, impressao,
    aplicar: () => {
      const planoDoc = planejarPedidos(cmd.tipo, parametros, {
        vinculo, estabelecimento, plano, existente, reserva, provisorio: null,
        catalogo, controleCaixa, sessaoCaixa, resumoContadores, fonteFrete, movimentoFinanceiro, politica: infra,
        email: identidade.email, projecaoOperacional, projecaoValores,
        opcoes: { pedidoId, hashIntencao, numeracaoAtiva, integracao3H2, financeiroAtivo, fretePedidoAtivo, uidResponsavel, contingenciaIntegrada },
      }, { tenant: t, uid: identidade.uid, agora });
      dadosGravados = planoDoc.dados;
      return { versao: 1, dados: planoDoc.resultado };
    },
  });
  if (reciboGravado && dadosGravados) {
    const d = dadosGravados;
    await tx.criarAtomico(pedidoPath, d.registro, `${pedidoPath}/eventos/criacao`, d.evento, 'normal', d.numeracao ?? undefined, integracao3H2 ? { projecoes: d.projecoes, resumo: d.resumo, financeiro: d.financeiro } : undefined, reciboGravado);
  }
  return r;
}

export async function executarComandoPedidosTransicao(tx, identidade, corpo, { uidResponsavel, agora = Date.now(), integracao3H2 = false, contingenciaIntegrada = false, deliveryAtivo = false, pixDemo = false } = {}) {
  const cmd = conferirComando(corpo, identidade);
  const id = await idDoComando(cmd);
  const impressao = await impressaoDoComando(cmd);
  if (corpo.comandoId !== id || corpo.impressao !== impressao) throw new FalhaPedido(400, 'Pedido inválido.', 'comando_invalido');
  let parametros;
  try { parametros = validarParametrosPedidos(cmd.tipo, cmd.parametros); } catch (erro) { throw new FalhaPedido(400, erro.message, 'comando_invalido'); }
  const t = cmd.tenantId;
  const caminho = caminhoDoRecibo(t, id);
  const [recibo] = await tx.ler([caminho]);
  if (recibo) return executarComRecibo({ ler: async () => recibo, gravar: () => {}, caminho, comando: cmd, id, impressao, aplicar: () => ({ versao: 0 }) });
  const entrada = { estabelecimentoId: t, pedidoId: parametros.pedidoId, versao: parametros.versao, acao: parametros.acao, ...(parametros.acao === 'cancelar' ? { motivo: parametros.motivo, comentario: parametros.comentario } : {}) };
  const r = await transicionarPedido3CD(tx, identidade, entrada, {
    uidResponsavel, integracao3H2, contingenciaIntegrada, deliveryAtivo, pixDemo,
    recibo: (res) => ({ path: caminho, dados: { esquema: ESQUEMA_RECIBO, comandoId: id, atorUid: cmd.atorUid, impressao, versao: res.versao, dados: { pedidoId: res.id, situacao: res.situacao, versao: res.versao } } }),
  });
  return resultadoOk({ comandoId: id, versao: r.versao, dados: { pedidoId: r.id, situacao: r.situacao, versao: r.versao, repetida: r.repetida } });
}

export async function executarComandoCaixa(tx, identidade, corpo, { uidResponsavel, agora = Date.now() } = {}) {
  const cmd = conferirComando(corpo, identidade);
  const id = await idDoComando(cmd);
  const impressao = await impressaoDoComando(cmd);
  if (corpo.comandoId !== id || corpo.impressao !== impressao) throw new FalhaPedido(400, 'Pedido inválido.', 'comando_invalido');
  if (cmd.tipo !== TIPOS_CAIXA.ABRIR && cmd.tipo !== TIPOS_CAIXA.FECHAR) throw new FalhaPedido(400, 'Comando desconhecido.', 'comando_invalido');
  let parametros;
  try { parametros = validarParametrosCaixa(cmd.tipo, cmd.parametros); } catch (erro) { throw new FalhaPedido(400, erro.message, 'comando_invalido'); }
  const t = cmd.tenantId, b = 'estabelecimentos/' + t, sid = parametros.sessaoId;
  const caminho = caminhoDoRecibo(t, id);
  const cp = `${b}/caixaControle/atual`, sp = `${b}/caixas/${sid}`, rp = `${b}/pedidosResumo/contadores`, hp = `${b}/caixaFechamentos/${sid}`;
  const [recibo, controle, sessao, resumoDoc, fechamentoAtual, infra] = await tx.ler([caminho, cp, sp, rp, hp, 'infraestrutura/pedidosContingencia']);
  const { dono, col, v } = await conferirAcesso(tx, identidade, t, uidResponsavel);
  if (identidade.uid !== uidResponsavel || v?.revogado === true || v?.gestaoWeb === true || !dono) throw new FalhaPedido(403, 'Operação não autorizada.', 'nao_autorizado');
  if (infra?.ativa !== false) throw new FalhaPedido(409, 'Caixa temporariamente indisponível para atualização. Tente novamente mais tarde.', 'caixa_contingencia');
  const resumo = normalizarContadores3F(t, resumoDoc);
  if (!resumo || resumo.revisao >= Number.MAX_SAFE_INTEGER) throw new FalhaPedido(409, 'Resumo de caixa inconsistente.', 'caixa_inconsistente');
  let anterior = null, fechamentoDoc = null;
  if (cmd.tipo === TIPOS_CAIXA.ABRIR) {
    if (!sessao && controle?.situacao === 'fechado') {
      const [a, f] = await tx.ler([`${b}/caixas/${controle.sessaoId}`, `${b}/caixaFechamentos/${controle.sessaoId}`]);
      anterior = a; fechamentoDoc = f;
    }
  } else {
    fechamentoDoc = fechamentoAtual;
  }
  let dadosGravados = null, reciboGravado = null;
  const r = await executarComRecibo({
    ler: async () => recibo,
    gravar: (caminhoRecibo, dados) => { reciboGravado = { path: caminhoRecibo, dados }; },
    caminho, comando: cmd, id, impressao,
    aplicar: () => {
      const plano = planejarCaixa(cmd.tipo, parametros, { controle, sessao, resumo, anterior, fechamento: fechamentoDoc }, { tenant: t, uid: identidade.uid, agora });
      dadosGravados = plano.dados;
      return { versao: Number(plano.resultado.versao), dados: plano.resultado };
    },
  });
  if (reciboGravado && dadosGravados) {
    const acao = cmd.tipo === TIPOS_CAIXA.FECHAR ? 'fechar' : 'abrir';
    const fechamento = acao === 'fechar' ? { estabelecimentoId: t, sessaoId: sid, versaoAbertura: parametros.versaoEsperada, fechadoPorUid: identidade.uid, revisao: dadosGravados.resumo.revisao, totalPedidos: 0, totais: dadosGravados.resumo.totais } : undefined;
    await tx.gravarExpediente(t, sid, { acao, controle: dadosGravados.controle, sessao: dadosGravados.sessao, resumo: dadosGravados.resumo, fechamento }, reciboGravado);
  }
  return r;
}

export async function executarComandoDelivery(tx, identidade, corpo, { uidResponsavel, agora = Date.now() } = {}) {
  const cmd = conferirComando(corpo, identidade);
  const id = await idDoComando(cmd);
  const impressao = await impressaoDoComando(cmd);
  if (corpo.comandoId !== id || corpo.impressao !== impressao) throw new FalhaPedido(400, 'Pedido inválido.', 'comando_invalido');
  if (!Object.values(TIPOS_DELIVERY).includes(cmd.tipo)) throw new FalhaPedido(400, 'Comando desconhecido.', 'comando_invalido');
  let parametros;
  try { parametros = validarParametrosDelivery(cmd.tipo, cmd.parametros); } catch (erro) { throw new FalhaPedido(400, erro.message, 'comando_invalido'); }
  const t = cmd.tenantId;
  if (parametros.estabelecimentoId !== t) throw new FalhaPedido(403, 'Estabelecimento inválido.', 'nao_autorizado');
  const b = 'estabelecimentos/' + t;
  const caminho = caminhoDoRecibo(t, id);
  const [recibo] = await tx.ler([caminho]);
  const { dono, col, perms, v } = await conferirAcesso(tx, identidade, t, uidResponsavel);
  const tem = a => dono || Boolean(col && permissaoConcedida(perms, a));
  const [infra, caixa] = await tx.ler(['infraestrutura/pedidosContingencia', `${b}/caixaControle/atual`]);
  const estado = {};
  if (cmd.tipo === TIPOS_DELIVERY.CORRIDA) {
    const perm = { aceitar: 'delivery.corridas.aceitar', agrupar: 'delivery.corridas.agrupar', desagrupar: 'delivery.corridas.agrupar', entregar: 'delivery.corridas.finalizar', ocorrencia: 'delivery.corridas.ocorrencias', cancelar: 'delivery.entregas.cancelar' }[parametros.acao];
    if (!tem(perm)) throw new FalhaPedido(403, 'Acesso negado.', 'nao_autorizado');
    if (infra?.ativa !== false) throw new FalhaPedido(409, 'Alterações nas entregas temporariamente indisponíveis.', 'delivery_indisponivel');
    const caixaAtualId = caixa?.situacao === 'aberto' ? caixa.sessaoId : null;
    let entregas;
    if (parametros.acao === 'aceitar' || parametros.acao === 'cancelar') {
      const [alvo] = await tx.ler([`${b}/deliveryEntregas/${parametros.pedidoId}`]);
      if (alvo && (alvo.id !== parametros.pedidoId || alvo.esquema !== 1 || alvo.estabelecimentoId !== t || typeof alvo.caixaId !== 'string')) throw new FalhaPedido(409, 'Corrida inconsistente. Atualize a consulta.', 'delivery');
      entregas = alvo ? [alvo] : [];
    } else {
      entregas = await tx.listarDelivery(t, caixaAtualId, true);
    }
    entregas = entregas.filter(x => ['disponivel', 'rota', 'entregue', 'cancelado'].includes(x.status));
    const ator = { uid: identidade.uid, nome: v?.nome || identidade.email };
    estado.entregas = entregas;
    estado.caixaAtualId = caixaAtualId;
    estado.sequencia = 1;
    estado.prefixoSaida = 'S-' + crypto.randomUUID() + '-';
    estado.motoristas = [{ id: ator.uid, nome: ator.nome }];
    estado.ator = ator;
    if (parametros.acao === 'cancelar' && !recibo) {
      estado.cancelamentoDocs = await lerPedidoCancelamentoEntrega(tx,t,parametros.pedidoId,caixa);
    }
  } else if (cmd.tipo === TIPOS_DELIVERY.IMPRESSAO) {
    const colaborador = col && ['pedidos.consultar', 'pedidos.imprimir', 'pedidos.valores'].every(a => permissaoConcedida(perms, a));
    if (!dono && !colaborador) throw new FalhaPedido(403, 'Impressão não autorizada.', 'impressao_negada');
    if (caixa?.situacao !== 'aberto' || caixa.sessaoId !== parametros.caixaSessaoId) throw new FalhaPedido(409, 'Pedido ou caixa alterado. Atualize a fila antes de imprimir.', 'impressao_conflito');
    const [pedido, loja] = await tx.ler([`${b}/pedidos/${parametros.pedidoId}`, `${b}/configuracoes/loja`]);
    estado.pedido = pedido;
    estado.nomeEstabelecimento = loja && loja.estabelecimentoId === t && typeof loja.nome === 'string' ? loja.nome : String(v?.nomeEstabelecimento || '').slice(0, 120);
  }
  let dadosGravados = null, reciboGravado = null, planoCancelamento = null;
  const r = await executarComRecibo({
    ler: async () => recibo,
    gravar: (caminhoRecibo, dados) => { reciboGravado = { path: caminhoRecibo, dados }; },
    caminho, comando: cmd, id, impressao,
    aplicar: () => {
      const plano = planejarDelivery(cmd.tipo, parametros, estado, { tenant: t, uid: identidade.uid, agora, ator: estado.ator });
      dadosGravados = plano.dados;
      // Cancelamento integrado: planejar o cancelamento comercial do pedido vinculado.
      if (parametros.acao === 'cancelar' && dadosGravados && Array.isArray(dadosGravados.escritas) && dadosGravados.escritas.length > 0) {
        const entregaCancelada = dadosGravados.escritas[0].dados;
        const docs = estado.cancelamentoDocs || {};
        const perfil = dono || permissaoConcedida(perms, 'pedidos.valores') ? 'atendimento' : 'cozinha';
        // Sem fallback: falha do planejamento aborta a transacao integralmente.
        planoCancelamento = planejarCancelamentoPedidoEntrega({
          tenant: t, pedidoId: parametros.pedidoId,
          ...docs,
          entregaCancelada, motivoEntrega: parametros.motivo, atorUid: identidade.uid, perfil,
        });
      }
      return { versao: 1, dados: plano.resultado };
    },
  });

  // Controle de fluxo após executarComRecibo.
  // Se já havia recibo lido na transação, retorna o resultado validado imediatamente.
  if (recibo) return r;

  // A partir daqui é tentativa nova. Sem plano comercial completo,
  // o cancelamento deve falhar sem writes nem recibo de sucesso.
  if (parametros.acao === 'cancelar') {
    if (!reciboGravado || !planoCancelamento) {
      throw new FalhaPedido(409, 'Cancelamento nao pode ser processado: pedido ou entrega nao estao em estado valido para cancelamento definitivo.', 'cancelamento_invalido');
    }
    const entrega = dadosGravados.escritas[0].dados;
    await tx.cancelarEntregaPedidoAtomico(t, parametros.pedidoId, planoCancelamento.patch, planoCancelamento.projecoes, planoCancelamento.evento, planoCancelamento.resumo, entrega, reciboGravado, {ajusteOrigem:planoCancelamento.ajusteOrigem});
  } else if (reciboGravado && dadosGravados && Array.isArray(dadosGravados.escritas)) {
    await tx.gravarDelivery(t, dadosGravados.escritas, reciboGravado);
  }
  return r;
}

export async function executarComandoFinanceiro(tx, identidade, corpo, { uidResponsavel, agora = Date.now(), hoje } = {}) {
  const cmd = conferirComando(corpo, identidade);
  const id = await idDoComando(cmd);
  const impressao = await impressaoDoComando(cmd);
  if (corpo.comandoId !== id || corpo.impressao !== impressao) throw new FalhaPedido(400, 'Pedido inválido.', 'comando_invalido');
  if (!Object.values(TIPOS_FINANCEIRO).includes(cmd.tipo)) throw new FalhaPedido(400, 'Comando desconhecido.', 'comando_invalido');
  let parametros;
  try { parametros = validarParametrosFinanceiro(cmd.tipo, cmd.parametros); } catch (erro) { throw new FalhaPedido(400, erro.message, 'comando_invalido'); }
  const t = cmd.tenantId;
  if (parametros.estabelecimentoId !== t) throw new FalhaPedido(403, 'Estabelecimento inválido.', 'nao_autorizado');
  const b = 'estabelecimentos/' + t;
  const caminho = caminhoDoRecibo(t, id);
  const [recibo] = await tx.ler([caminho]);
  const { dono, col, perms, v } = await conferirAcesso(tx, identidade, t, uidResponsavel);
  const tem = a => dono || Boolean(col && permissaoConcedida(perms, a));
  const [plano] = await tx.ler([`planosWeb/${t}`]);
  if (!plano?.fusoHorario) throw new FalhaPedido(409, 'Fuso do estabelecimento indisponível.', 'financeiro');
  const dia = hoje ?? janelaFinanceira(plano.fusoHorario, new Date(agora)).hoje;
  const exigirPerm = a => { if (!tem(a)) throw new FalhaPedido(403, 'Acesso negado.', 'nao_autorizado'); };
  const estado = {};
  const lerCadastros = async secoes => {
    const docs = await tx.ler(secoes.map(s => `${b}/financeiroCadastros/${s}`));
    const base = vazioCadastros(); const revisoes = {};
    for (let i = 0; i < secoes.length; i++) {
      const s = secoes[i], d = docs[i];
      if (d) {
        if (d.esquema !== 1 || d.estabelecimentoId !== t || d.secao !== s || !Array.isArray(d.registros)) throw new FalhaPedido(409, 'Base de cadastros inconsistente.', 'financeiro');
        base[s] = d.registros;
      }
      revisoes[s] = d ? d.revisao : 0;
    }
    return { base, revisoes, docs };
  };
  if (cmd.tipo === TIPOS_FINANCEIRO.CADASTROS) {
    exigirPerm(parametros.acao === 'excluir' ? 'financeiro.cadastros.excluir' : 'financeiro.cadastros.gerenciar');
    const secoes = ['fornecedores', 'pessoas', 'categorias', 'contas', 'formas-de-pagamento'];
    const { base, revisoes, docs } = await lerCadastros(secoes);
    await tx.ler([`${b}/financeiroCadastrosAuditoria/${parametros.operacaoId}`]);
    estado.base = base; estado.revisoes = revisoes;
    estado.existe = Object.fromEntries(secoes.map((s, i) => [s, docs[i] !== null]));
  } else if (cmd.tipo === TIPOS_FINANCEIRO.CAR) {
    if (parametros.acao === 'criar') exigirPerm('financeiro.lancar');
    if (parametros.acao === 'receber') exigirPerm('financeiro.receber');
    if (['solicitar-estorno', 'estornar'].includes(parametros.acao)) exigirPerm('financeiro.estornar');
    if (parametros.acao === 'cancelar-solicitacao-estorno') exigirPerm('financeiro.cancelar-solicitacao-estorno');
    exigirPerm('financeiro.consultar');
    const secoes = ['categorias', 'pessoas', 'contas', 'formas-de-pagamento'];
    const docs = await tx.ler([`${b}/financeiroCarReceitas/${parametros.receitaId}`, `${b}/financeiroCarControle/atual`, `${b}/financeiroCemControle/atual`, `${b}/financeiroCemMovimentos/car_${parametros.operacaoId}`, `${b}/financeiroCarAuditoria/${parametros.operacaoId}`, ...secoes.map(s => `${b}/financeiroCadastros/${s}`)]);
    const [receita, controle, cemControle, movimentoExistente] = docs;
    const base = vazioCadastros(); const revisoes = {};
    for (let i = 0; i < secoes.length; i++) { const s = secoes[i], d = docs[5 + i]; if (d) base[s] = d.registros; revisoes[s] = d ? d.revisao : 0; }
    estado.receita = receita; estado.controle = controle; estado.cemControle = cemControle; estado.movimentoExistente = movimentoExistente !== null; estado.cadastros = base; estado.revisoesCad = revisoes;
    if (parametros.acao === 'estornar' && receita?.baixa?.movimentoId) estado.movimentoOriginal = (await tx.ler([`${b}/financeiroCemMovimentos/${receita.baixa.movimentoId.slice(4)}`]))[0];
  } else if (cmd.tipo === TIPOS_FINANCEIRO.CAP) {
    if (parametros.acao === 'criar') exigirPerm(parametros.entrada.tipo === 'compra' ? 'financeiro.pagar.compras' : 'financeiro.pagar.despesas');
    if (parametros.acao === 'baixar') exigirPerm('financeiro.pagar.baixar');
    if (parametros.acao === 'editar') exigirPerm('financeiro.pagar.editar');
    if (parametros.acao === 'cancelar') exigirPerm('financeiro.pagar.cancelar');
    if (parametros.acao === 'reverter') exigirPerm('financeiro.pagar.reverter');
    exigirPerm('financeiro.pagar.consultar');
    const secoes = ['fornecedores', 'pessoas', 'categorias', 'contas'];
    const nObrig = parametros.acao === 'criar' ? (parametros.entrada.repeticao === 'parcelada' ? Number(parametros.entrada.parcelas) : 1) : 0;
    const paths = [`${b}/financeiroPagarOrigens/${parametros.origem}`, `${b}/financeiroPagarControle/atual`, `${b}/financeiroPagarMovimentos/${parametros.operacaoId}`, `${b}/financeiroPagarAuditoria/${parametros.operacaoId}`, ...(parametros.acao !== 'criar' ? [`${b}/financeiroPagarObrigacoes/${parametros.origem}-${parametros.numero}`] : Array.from({ length: nObrig }, (_, i) => `${b}/financeiroPagarObrigacoes/${parametros.origem}-${i + 1}`)), ...secoes.map(s => `${b}/financeiroCadastros/${s}`)];
    const docs = await tx.ler(paths);
    const [origem, controle, movExistente] = docs;
    const obrigacao = parametros.acao !== 'criar' ? docs[4] : null;
    const base = vazioCadastros(); const revisoes = {};
    const inicioCad = 4 + (parametros.acao !== 'criar' ? 1 : nObrig);
    for (let i = 0; i < secoes.length; i++) { const s = secoes[i], d = docs[inicioCad + i]; if (d) base[s] = d.registros; revisoes[s] = d ? d.revisao : 0; }
    estado.origem = origem; estado.obrigacao = obrigacao; estado.controle = controle; estado.movimentoExistente = movExistente !== null; estado.cadastros = base; estado.revisoesCad = revisoes;
  } else if (cmd.tipo === TIPOS_FINANCEIRO.CEM) {
    if (parametros.acao === 'registrar') exigirPerm(parametros.dados.tipo === 'transferencia' ? 'financeiro.movimentacoes.transferir' : parametros.dados.tipo === 'ajuste' ? 'financeiro.movimentacoes.ajustar' : 'financeiro.movimentacoes.lancar');
    if (parametros.acao === 'estornar') exigirPerm('financeiro.movimentacoes.estornar');
    exigirPerm('financeiro.movimentacoes.consultar');
    const [cadContas, controle] = await tx.ler([`${b}/financeiroCadastros/contas`, `${b}/financeiroCemControle/atual`]);
    await tx.ler([`${b}/financeiroCemMovimentos/${parametros.operacaoId}`]);
    const contas = cadContas ? cadContas.registros.map(c => ({ id: c.id, nome: c.nome, tipo: c.tipoConta, instituicao: c.instituicao ?? '', ativo: c.ativo, saldoInicialCentavos: c.saldoInicialCentavos, dataReferencia: c.dataReferencia })) : [];
    const cap = await tx.listarRazaoCem(t, 'financeiroPagarMovimentos', 601);
    const manual = await tx.listarRazaoCem(t, 'financeiroCemMovimentos', 601);
    const base = montarRazao(contas, cap, manual, t, dia);
    const estornados = new Set(base.movimentos.filter(m => m.estornoDe).map(m => m.estornoDe));
    estado.contas = base.contas;
    estado.movimentos = base.movimentos.map(m => ({ ...m, estornado: estornados.has(m.id) }));
    estado.controle = controle;
    estado.cadastroContas = cadContas;
  } else if (cmd.tipo === TIPOS_FINANCEIRO.CF) {
    exigirPerm('financeiro.conciliacao.conferir');
    const [anterior, aud, controle] = await tx.ler([`${b}/financeiroConciliacaoRegistros/${parametros.id}`, `${b}/financeiroConciliacaoAuditoria/${parametros.operacaoId}`, `${b}/financeiroConciliacaoControle/atual`]);
    estado.controle = controle;
    estado.linha = anterior ? { r: anterior.registro, base: anterior.registro, ref: null, anterior } : null;
  } else if (cmd.tipo === TIPOS_FINANCEIRO.VG) {
    exigirPerm('financeiro.visao-geral.consultar');
    const painel = await operarVisaoGeral(tx, identidade, { estabelecimentoId: t, acao: 'resumo', periodo: 'todos' }, { uidResponsavel, agora });
    return { ok: true, codigo: 'OK', comandoId: id, versao: 1, dados: { periodo: parametros.periodo, painel: painel[parametros.periodo] } };
  }
  let dadosGravados = null, reciboGravado = null;
  const r = await executarComRecibo({
    ler: async () => recibo,
    gravar: (caminhoRecibo, dados) => { reciboGravado = { path: caminhoRecibo, dados }; },
    caminho, comando: cmd, id, impressao,
    aplicar: () => {
      const plano = planejarFinanceiro(cmd.tipo, parametros, estado, { tenant: t, uid: identidade.uid, agora, hoje: dia });
      dadosGravados = plano.dados;
      return { versao: 1, dados: plano.resultado };
    },
  });
  if (reciboGravado && dadosGravados && Array.isArray(dadosGravados.escritas)) await tx.gravarFinanceiro(t, dadosGravados.escritas, reciboGravado);
  return r;
}

export async function executarComandoUsuarios(tx, identidade, corpo, { uidResponsavel, agora = Date.now() } = {}) {
  const cmd = conferirComando(corpo, identidade);
  const id = await idDoComando(cmd);
  const impressao = await impressaoDoComando(cmd);
  if (corpo.comandoId !== id || corpo.impressao !== impressao) throw new FalhaPedido(400, 'Pedido inválido.', 'comando_invalido');
  if (!Object.values(TIPOS_USUARIOS).includes(cmd.tipo)) throw new FalhaPedido(400, 'Comando desconhecido.', 'comando_invalido');
  let parametros;
  try { parametros = validarParametrosUsuarios(cmd.tipo, cmd.parametros); } catch (erro) { throw new FalhaPedido(400, erro.message, 'comando_invalido'); }
  const t = cmd.tenantId;
  const caminho = caminhoDoRecibo(t, id);
  const eventoId = 'evt_' + id.slice(4, 28);
  const paths = [caminho];
  if (cmd.tipo === TIPOS_USUARIOS.PERMISSOES_SALVAR) {
    paths.push(`convitesWeb/${parametros.email}`);
  } else if (cmd.tipo === TIPOS_USUARIOS.CONVITE_AUTORIZAR || cmd.tipo === TIPOS_USUARIOS.CONVITE_REVOGAR) {
    paths.push(`estabelecimentos/${t}/gestaoUsuarios/atual`, `convitesWeb/${parametros.email}`, `primeiroAcessoConsulta/${parametros.email}`);
  } else if (cmd.tipo === TIPOS_USUARIOS.ACESSO_ALTERAR) {
    paths.push(`acessosWeb/${parametros.alvoUid}`, `convitesWeb/${parametros.email}`, `estabelecimentos/${t}/gestaoUsuarios/atual`);
  } else if (cmd.tipo === TIPOS_USUARIOS.CADASTRO_SALVAR) {
    paths.push(`convitesWeb/${parametros.email}`, `estabelecimentos/${t}/gestaoUsuarios/atual`, `acessosWeb/${parametros.alvoUid}`);
  } else if (cmd.tipo === TIPOS_USUARIOS.REVOGAR_DEFINITIVO) {
    paths.push(`acessosWeb/${parametros.alvoUid}`, `convitesWeb/${parametros.email}`, `estabelecimentos/${t}/gestaoUsuarios/atual`, `primeiroAcessoConsulta/${parametros.email}`);
  }
  const lidos = await tx.ler(paths);
  const recibo = lidos[0];
  const convite = lidos[paths.indexOf(`convitesWeb/${parametros.email}`)] ?? null;
  const equipe = lidos[paths.indexOf(`estabelecimentos/${t}/gestaoUsuarios/atual`)] ?? null;
  const acesso = parametros.alvoUid ? (lidos[paths.indexOf(`acessosWeb/${parametros.alvoUid}`)] ?? null) : null;
  const consulta = lidos[paths.indexOf(`primeiroAcessoConsulta/${parametros.email}`)] ?? null;
  const { dono, col, v } = await conferirAcesso(tx, identidade, t, uidResponsavel);
  if (!(dono || (col && v?.papel === 'responsavel'))) throw new FalhaPedido(403, 'Acesso negado.', 'comando_negado');
  let dadosGravados = null, reciboGravado = null;
  const r = await executarComRecibo({
    ler: async () => recibo,
    gravar: (caminhoRecibo, dados) => { reciboGravado = { path: caminhoRecibo, dados }; },
    caminho, comando: cmd, id, impressao,
    aplicar: () => {
      const plano = planejarUsuarios(cmd.tipo, parametros, { convite, equipe, acesso, consulta }, { tenant: t, uid: identidade.uid, agora, eventoId });
      dadosGravados = plano.dados;
      return { versao: 1, dados: plano.resultado };
    },
  });
  if (reciboGravado && dadosGravados) await tx.gravarUsuarios(t, dadosGravados.escritas, reciboGravado);
  return r;
}
