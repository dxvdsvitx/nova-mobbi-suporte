/** MOBBI — contrato de comandos do Cardápio (Fase 2).
 * Validação e planejamento puros: o mesmo contrato roda no Worker e no Firebase direto.
 */
import {
  categoriaValida, normalizarBusca, alterarDisponibilidadeLocal, FUSOS_CARDAPIO,
  validarItem, modalidadeDoItem, perguntasParaSalvar, variacoesParaSalvar, itensVariacaoParaSalvar, basePergunta, precoEmCentavos,
} from './cardapio.model.mjs';

export const TIPOS_CARDAPIO = Object.freeze({
  CATEGORIA_CRIAR: 'cardapio.categoria.criar',
  CATEGORIA_EDITAR: 'cardapio.categoria.editar',
  CATEGORIA_EXCLUIR: 'cardapio.categoria.excluir',
  ITEM_SALVAR: 'cardapio.item.salvar',
  ITEM_DISPONIBILIDADE: 'cardapio.item.disponibilidade',
  ITEM_EXCLUIR: 'cardapio.item.excluir',
});

const ID = /^[A-Za-z0-9_-]{1,128}$/;

function exigirId(valor, campo) {
  if (typeof valor !== 'string' || !ID.test(valor)) throw Error(`${campo} inválido.`);
  return valor;
}

function limparNome(valor) {
  if (typeof valor !== 'string') throw Error('Informe o nome da categoria, com 2 a 60 caracteres.');
  return valor.trim().replace(/\s+/g, ' ');
}

function validarItemSalvar(parametros) {
  const draft = parametros.draft;
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) throw Error('Dados do item inválidos.');
  const modalidade = parametros.modalidade === undefined || parametros.modalidade === null ? modalidadeDoItem(draft) : parametros.modalidade;
  const erros = validarItem(draft, modalidade);
  if (Object.keys(erros).length) throw Error('Corrija os campos destacados antes de salvar.');
  const itemId = parametros.itemId === undefined || parametros.itemId === null ? null : exigirId(parametros.itemId, 'Item');
  const nome = String(draft.nome).trim().replace(/\s+/g, ' ');
  const variacoes = draft.tipo === 'produto' ? (draft.variacoes || []) : (draft.variacoes || []).map(v => ({ ...v, formacaoPreco: undefined }));
  const precoCentavos = (draft.variacoes || []).length
    ? Math.min(...draft.variacoes.map(v => precoEmCentavos(v.preco)))
    : precoEmCentavos(draft.preco);
  const payload = {
    tipo: draft.tipo,
    nome,
    nomeBusca: normalizarBusca(nome),
    categoriaId: draft.categoriaId,
    descricao: String(draft.descricao || '').trim(),
    precoCentavos,
    imagemUrl: String(draft.imagemUrl || '').trim(),
    codigoBarras: draft.tipo === 'produto' ? String(draft.codigoBarras || '').trim() : '',
    ...(draft.tipo === 'produto' && draft.formacaoPreco ? { formacaoPreco: draft.formacaoPreco } : {}),
    perguntas: perguntasParaSalvar(draft.perguntas || [], modalidade),
    variacoes: variacoesParaSalvar(variacoes),
    opcoesVariacao: itensVariacaoParaSalvar(draft.opcoesVariacao || []),
  };
  const grupos = (draft.perguntas || [])
    .filter(p => p.grupoId && p.syncGrupo)
    .map(p => ({
      id: exigirId(p.grupoId, 'Grupo'),
      novo: p.syncGrupo === 'novo',
      dados: { tituloBusca: normalizarBusca(p.titulo), pergunta: perguntasParaSalvar([basePergunta(p)])[0] },
    }));
  return { itemId, payload, grupos };
}

export function validarParametrosCardapio(tipo, parametros) {
  if (!parametros || typeof parametros !== 'object' || Array.isArray(parametros)) throw Error('Parâmetros inválidos.');
  if (tipo === TIPOS_CARDAPIO.CATEGORIA_CRIAR) {
    const nome = limparNome(parametros.nome);
    if (!categoriaValida(nome)) throw Error('Informe o nome da categoria, com 2 a 60 caracteres.');
    return { nome, nomeBusca: normalizarBusca(nome) };
  }
  if (tipo === TIPOS_CARDAPIO.CATEGORIA_EDITAR) {
    const categoriaId = exigirId(parametros.categoriaId, 'Categoria');
    const nome = limparNome(parametros.nome);
    if (!categoriaValida(nome)) throw Error('Informe o nome da categoria, com 2 a 60 caracteres.');
    return { categoriaId, nome, nomeBusca: normalizarBusca(nome) };
  }
  if (tipo === TIPOS_CARDAPIO.CATEGORIA_EXCLUIR) {
    return { categoriaId: exigirId(parametros.categoriaId, 'Categoria') };
  }
  if (tipo === TIPOS_CARDAPIO.ITEM_SALVAR) {
    return validarItemSalvar(parametros);
  }
  if (tipo === TIPOS_CARDAPIO.ITEM_EXCLUIR) {
    return { itemId: exigirId(parametros.itemId, 'Item') };
  }
  if (tipo === TIPOS_CARDAPIO.ITEM_DISPONIBILIDADE) {
    const itemId = exigirId(parametros.itemId, 'Item');
    if (typeof parametros.ativo !== 'boolean') throw Error('Seleção de disponibilidade inválida.');
    const modo = parametros.modo ?? 'manual';
    if (!['manual', 'hoje'].includes(modo)) throw Error('Seleção de disponibilidade inválida.');
    const fuso = typeof parametros.fuso === 'string' ? parametros.fuso : '';
    if (!Array.isArray(parametros.alvos) || !parametros.alvos.length || parametros.alvos.length > 640) throw Error('Seleção de disponibilidade inválida.');
    if (!parametros.ativo && modo === 'hoje' && !FUSOS_CARDAPIO.includes(fuso)) throw Error('Confirme o fuso horário do estabelecimento antes de pausar somente hoje.');
    let agora = null;
    if (parametros.agora !== undefined && parametros.agora !== null) {
      agora = new Date(parametros.agora);
      if (Number.isNaN(agora.getTime())) throw Error('Instante inválido.');
    }
    return { itemId, alvos: parametros.alvos, ativo: parametros.ativo, modo, fuso, agora: agora ? agora.toISOString() : null };
  }
  throw Error('Comando de cardápio desconhecido.');
}

/** Planeja a escrita a partir do estado lido. Não grava nada. */
export function planejarCardapio(tipo, parametros, estado = {}, { agora = new Date() } = {}) {
  if (tipo === TIPOS_CARDAPIO.CATEGORIA_CRIAR) {
    const id = exigirId(estado.id, 'Categoria');
    return { dados: { nome: parametros.nome, nomeBusca: parametros.nomeBusca }, resultado: { id, nome: parametros.nome, nomeBusca: parametros.nomeBusca } };
  }
  if (tipo === TIPOS_CARDAPIO.CATEGORIA_EDITAR) {
    if (estado.existe !== true) throw Error('Categoria não encontrada. Atualize a lista.');
    return { dados: { nome: parametros.nome, nomeBusca: parametros.nomeBusca }, resultado: { id: parametros.categoriaId } };
  }
  if (tipo === TIPOS_CARDAPIO.CATEGORIA_EXCLUIR) {
    if (estado.temItens === true) throw Error('Esta categoria possui itens vinculados. Altere a categoria de todos esses itens antes de excluir.');
    return { excluir: true, dados: null, resultado: { id: parametros.categoriaId } };
  }
  if (tipo === TIPOS_CARDAPIO.ITEM_SALVAR) {
    if (parametros.itemId && estado.existe !== true) throw Error('Item não encontrado.');
    const id = parametros.itemId ?? exigirId(estado.id, 'Item');
    return { dados: parametros.payload, grupos: parametros.grupos || [], resultado: { id } };
  }
  if (tipo === TIPOS_CARDAPIO.ITEM_EXCLUIR) {
    return { excluir: true, dados: null, resultado: { id: parametros.itemId } };
  }
  if (tipo === TIPOS_CARDAPIO.ITEM_DISPONIBILIDADE) {
    if (!estado.item) throw Error('Este item não está mais disponível. Atualize a página.');
    const momento = parametros.agora ? new Date(parametros.agora) : agora;
    const disponibilidade = alterarDisponibilidadeLocal(estado.item, parametros.alvos, parametros.ativo, parametros.modo, parametros.fuso, momento);
    return { dados: { disponibilidade }, resultado: { itemId: parametros.itemId, item: { ...estado.item, id: parametros.itemId, disponibilidade } } };
  }
  throw Error('Comando de cardápio desconhecido.');
}
