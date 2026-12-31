/** MOBBI — contrato de comandos de Fretes (Fase 2).
 * Validação e planejamento puros: o mesmo contrato roda no Worker e no Firebase direto.
 */
import { validarConfig, validarBairro, normalizarDelivery, sugerirFrete, recalcularBairros, aceitarCorrida, agruparCorridasProprias, desagruparCorridasProprias, concluirEntregaPropria, registrarOcorrenciaPropria, cancelarEntregaGestao } from './delivery.model.mjs';
import { validarLocalizacao } from '../../dominio-configuracoes/src/configuracoes.model.mjs';
import { validarDelivery } from '../../../infra/cloudflare/pedidos/src/delivery.mjs';
import { validarImpressaoPedido } from '../../../infra/cloudflare/pedidos/src/impressao-pedido.mjs';

export const TIPOS_FRETES = Object.freeze({
  BAIRRO: 'delivery.fretes.bairro',
  MAPEAR: 'delivery.fretes.mapear',
  REAJUSTAR: 'delivery.fretes.reajustar',
  RESOLVER_ORIGEM: 'delivery.fretes.resolver-origem',
});

export const TIPOS_DELIVERY = Object.freeze({
  CORRIDA: 'delivery.corrida.operar',
  IMPRESSAO: 'delivery.impressao.consultar',
});

const ACOES_CORRIDA = ['aceitar', 'agrupar', 'desagrupar', 'entregar', 'ocorrencia', 'cancelar'];

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const id = v => typeof v === 'string' && ID.test(v);
const keys = (v, ks) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join(',') === ks.split(',').sort().join(',');
const texto = (v, n) => typeof v === 'string' && v.length <= n;
const camposB = 'id,nome,distancia,valor,tempoMin,tempoMax,ativo,minimo,gratisAcima,origem';
const camposC = 'raio,base,incluidos,adicional,gratisAte,maximo,tempoMin,tempoMax,minutosKm';
const validoB = b => keys(b, camposB) && id(b.id) && texto(b.nome, 80) && texto(b.origem, 80) && typeof b.ativo === 'boolean' && validarBairro(b, []) && b.distancia <= 100 && b.tempoMax <= 1440 && [b.valor, b.minimo, b.gratisAcima].every(n => n <= 99999999);
const validoC = c => keys(c, camposC) && validarConfig(c) && c.tempoMax <= 1440 && c.minutosKm <= 120 && [c.base, c.adicional, c.maximo ?? 0].every(n => n <= 99999999);

export function validarParametrosFretes(tipo, parametros) {
  if (!parametros || typeof parametros !== 'object' || Array.isArray(parametros)) throw Error('Parâmetros inválidos.');
  if (tipo === TIPOS_FRETES.BAIRRO) {
    if (!Number.isSafeInteger(parametros.revisao) || parametros.revisao < 0 || !validoB(parametros.bairro)) throw Error('Dados inválidos.');
    if (parametros.revisaoOrigem !== undefined && (!Number.isSafeInteger(parametros.revisaoOrigem) || parametros.revisaoOrigem < 0)) throw Error('Dados inválidos.');
    return { revisao: parametros.revisao, ...(parametros.revisaoOrigem !== undefined ? { revisaoOrigem: parametros.revisaoOrigem } : {}), bairro: parametros.bairro };
  }
  if (tipo === TIPOS_FRETES.MAPEAR) {
    if (!Number.isSafeInteger(parametros.revisao) || parametros.revisao < 0 || !validoC(parametros.config) || !Array.isArray(parametros.bairros) || parametros.bairros.length > 100 || parametros.bairros.some(b => !validoB(b))) throw Error('Dados inválidos.');
    if (parametros.revisaoOrigem !== undefined && (!Number.isSafeInteger(parametros.revisaoOrigem) || parametros.revisaoOrigem < 0)) throw Error('Dados inválidos.');
    return { revisao: parametros.revisao, ...(parametros.revisaoOrigem !== undefined ? { revisaoOrigem: parametros.revisaoOrigem } : {}), config: parametros.config, bairros: parametros.bairros };
  }
  if (tipo === TIPOS_FRETES.REAJUSTAR) {
    if (!Number.isSafeInteger(parametros.revisao) || parametros.revisao < 0 || !validoC(parametros.config) || !Array.isArray(parametros.ids) || parametros.ids.length < 1 || parametros.ids.length > 200 || new Set(parametros.ids).size !== parametros.ids.length || parametros.ids.some(x => !id(x))) throw Error('Dados inválidos.');
    return { revisao: parametros.revisao, config: parametros.config, ids: parametros.ids };
  }
  if (tipo === TIPOS_FRETES.RESOLVER_ORIGEM) {
    if (!Number.isSafeInteger(parametros.revisaoOrigem) || parametros.revisaoOrigem < 1 || parametros.localizacao === null || !validarLocalizacao(parametros.localizacao)) throw Error('Dados inválidos.');
    return { revisaoOrigem: parametros.revisaoOrigem, localizacao: parametros.localizacao };
  }
  throw Error('Comando de fretes desconhecido.');
}

/** Planeja a alteração da tabela de fretes a partir do estado lido. Não grava nada. */
export function planejarFretes(tipo, parametros, estado = {}, { ator, agora = Date.now(), configuracoesAtivas = true } = {}) {
  const ant = estado.ant;
  const loja = estado.loja ?? null;
  const origemLoja = loja?.localizacao ?? null;
  const revisaoOrigem = loja?.revisaoOrigem ?? 0;
  if (tipo === TIPOS_FRETES.RESOLVER_ORIGEM) {
    if (!configuracoesAtivas) throw Error('Configurações não habilitadas.');
    if (!estado.lojaValida || parametros.revisaoOrigem !== revisaoOrigem) throw Error('Endereço da loja alterado ou não cadastrado. Atualize Fretes.');
    if (loja.localizacao) return { dados: null, resultado: { origemLoja: loja.localizacao, revisaoOrigem: loja.revisaoOrigem } };
    const novo = { ...loja, localizacao: parametros.localizacao, revisao: loja.revisao + 1, revisaoOrigem: loja.revisaoOrigem + 1, atualizadoPorUid: ator.uid, atualizadoEm: agora };
    return { dados: novo, resultado: { origemLoja: novo.localizacao, revisaoOrigem: novo.revisaoOrigem } };
  }
  if (!ant) throw Error('Configuração inconsistente.');
  if (parametros.revisao !== ant.revisao) throw Error('Fretes alterados. Atualize a consulta.');
  let bairros = ant.bairros, config = ant.config, origemBairros = { ...(ant.origemBairros || {}) };
  if (configuracoesAtivas && tipo === TIPOS_FRETES.MAPEAR && (!origemLoja || parametros.revisaoOrigem !== revisaoOrigem)) throw Error('Não foi possível utilizar o endereço da loja ou ele foi alterado. Atualize Fretes.');
  if (tipo === TIPOS_FRETES.BAIRRO) {
    if (configuracoesAtivas && parametros.bairro.origem === 'OpenStreetMap' && parametros.revisaoOrigem !== revisaoOrigem) throw Error('O endereço de referência foi alterado. Atualize Fretes antes de revisar o bairro.');
    bairros = [...bairros.filter(x => x.id !== parametros.bairro.id), parametros.bairro];
    if (configuracoesAtivas && origemLoja && parametros.bairro.origem === 'OpenStreetMap') origemBairros[parametros.bairro.id] = revisaoOrigem;
  }
  if (tipo === TIPOS_FRETES.MAPEAR) {
    config = parametros.config;
    const nomes = new Set(bairros.map(x => normalizarDelivery(x.nome)));
    if (parametros.bairros.some(x => nomes.has(normalizarDelivery(x.nome)) || bairros.some(y => x.id === y.id) || x.distancia > config.raio)) throw Error('Bairro já cadastrado ou fora da área.');
    bairros = [...bairros, ...parametros.bairros.map(x => ({ ...x, ...sugerirFrete(config, x.distancia), ativo: true, minimo: 0, gratisAcima: 0, origem: 'OpenStreetMap' }))];
    if (configuracoesAtivas) for (const x of parametros.bairros) origemBairros[x.id] = revisaoOrigem;
  }
  if (tipo === TIPOS_FRETES.REAJUSTAR) {
    config = parametros.config;
    if (parametros.ids.some(x => !bairros.some(y => y.id === x))) throw Error('Bairro não encontrado.');
    bairros = recalcularBairros(bairros, config, parametros.ids);
  }
  if (bairros.length > 200 || new Set(bairros.map(x => x.id)).size !== bairros.length || bairros.some(x => !validoB(x) || !validarBairro(x, bairros))) throw Error('Bairros duplicados ou inválidos.');
  const novo = { ...ant, bairros, config, ...(configuracoesAtivas ? { origemBairros } : {}), revisao: ant.revisao + 1, atualizadoPorUid: ator.uid, atualizadoEm: agora };
  return { dados: novo, resultado: { revisao: novo.revisao } };
}

/** Valida os parâmetros dos comandos de corrida e impressão (Fase 4). */
export function validarParametrosDelivery(tipo, parametros) {
  if (!parametros || typeof parametros !== 'object' || Array.isArray(parametros)) throw Error('Parâmetros inválidos.');
  if (tipo === TIPOS_DELIVERY.CORRIDA) {
    const p = validarDelivery(parametros);
    if (!ACOES_CORRIDA.includes(p.acao)) throw Error('Ação de corrida inválida.');
    return p;
  }
  if (tipo === TIPOS_DELIVERY.IMPRESSAO) {
    return validarImpressaoPedido(parametros);
  }
  throw Error('Comando de delivery desconhecido.');
}

/** Planeja a operação de corrida a partir do estado lido. Puro, sem I/O. */
export function planejarDelivery(tipo, parametros, estado = {}, { tenant, uid, agora = Date.now(), ator } = {}) {
  if (tipo === TIPOS_DELIVERY.CORRIDA) return planejarCorrida(parametros, estado, { tenant, uid, agora, ator });
  if (tipo === TIPOS_DELIVERY.IMPRESSAO) return planejarImpressao(parametros, estado, { tenant, uid });
  throw Error('Comando de delivery desconhecido.');
}

function planejarCorrida(p, estado, { tenant, uid, agora, ator }) {
  const base = {
    sequencia: estado.sequencia ?? 1,
    prefixoSaida: estado.prefixoSaida ?? 'S-',
    caixaAtualId: estado.caixaAtualId ?? null,
    caixas: estado.caixas ?? [],
    entregas: estado.entregas ?? [],
    motoristas: estado.motoristas ?? [{ id: uid, nome: ator?.nome ?? uid }],
  };
  const op = {
    aceitar: () => aceitarCorrida(base, p.pedidoId, uid, agora),
    agrupar: () => agruparCorridasProprias(base, p.ids, uid, agora),
    desagrupar: () => desagruparCorridasProprias(base, p.saida, uid, agora),
    entregar: () => concluirEntregaPropria(base, p.pedidoId, uid, agora),
    ocorrencia: () => registrarOcorrenciaPropria(base, p.pedidoId, uid, p.motivo, p.observacao, p.retornar, agora),
    cancelar: () => cancelarEntregaGestao(base, p.pedidoId, p.motivo, { ...(ator ?? {}), uid, papel: 'responsavel' }, agora),
  };
  const nova = op[p.acao]?.();
  if (!nova) throw Error('Corrida indisponível para esta ação. Atualize a consulta.');
  const alteradas = nova.entregas.filter((x, i) => x !== base.entregas[i]);
  if (alteradas.length > 30 || alteradas.some(x => x.historico.length > 100)) throw Error('Limite de alterações atingido.');
  const escritas = alteradas.map(x => ({
    path: `estabelecimentos/${tenant}/deliveryEntregas/${x.id}`,
    dados: { ...x, historico: x.historico.map((h, i) => i === x.historico.length - 1 ? { ...h, atorUid: uid } : h) },
    existe: true,
  }));
  return { repetido: false, dados: { escritas }, resultado: { ok: true, alteradas: alteradas.map(x => x.id) } };
}

function planejarImpressao(p, estado, { tenant }) {
  const pedido = estado.pedido;
  if (!pedido) throw Error('Pedido não encontrado.');
  if (pedido.estabelecimentoId !== tenant || pedido.versaoContrato !== 2 || pedido.situacao !== 'finalizado' || pedido.caixaSessaoId !== p.caixaSessaoId || pedido.numeroPedido !== p.numeroPedido || pedido.versao !== p.versao || (pedido.pagamento?.revisaoFinanceira ?? 0) !== p.revisaoFinanceira) throw Error('Pedido ou caixa alterado. Atualize a fila antes de imprimir.');
  const a = pedido.atendimento;
  if (!a || typeof a !== 'object' || !['local', 'retirada', 'entrega'].includes(a.tipo)) throw Error('Pedido ou caixa alterado. Atualize a fila antes de imprimir.');
  const atendimento = a.tipo === 'entrega' ? { tipo: a.tipo, nomeCliente: a.nomeCliente, telefone: a.telefone, cep: a.cep, endereco: a.endereco, numero: a.numero, bairro: a.bairro, cidade: a.cidade, uf: a.uf, complementoEndereco: a.complementoEndereco, observacoesEntrega: a.observacoesEntrega } : a.tipo === 'retirada' ? { tipo: a.tipo, nomeCliente: a.nomeCliente, previsao: a.previsao } : { tipo: a.tipo, referencia: a.referencia };
  const parcelas = Array.isArray(pedido.pagamento?.parcelas) ? pedido.pagamento.parcelas.slice(0, 2).map(x => Number.isSafeInteger(x?.trocoPrevistoCentavos) && x.trocoPrevistoCentavos >= 0 ? { trocoPrevistoCentavos: x.trocoPrevistoCentavos } : {}) : [];
  return { repetido: false, dados: null, resultado: { nomeEstabelecimento: estado.nomeEstabelecimento ?? '', pedidoId: p.pedidoId, situacao: pedido.situacao, caixaSessaoId: pedido.caixaSessaoId, numeroPedido: pedido.numeroPedido, versao: pedido.versao, revisaoFinanceira: p.revisaoFinanceira, atendimento, pagamento: { parcelas } } };
}
