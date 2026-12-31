/** MOBBI — contrato de comandos de Configurações (Fase 2): Dados da loja.
 * Validação e planejamento puros: o mesmo contrato roda no Worker e no Firebase direto.
 */
import { validarEndereco, validarLocalizacao, validarNome, chaveEndereco } from './configuracoes.model.mjs';

export const TIPOS_CONFIGURACOES = Object.freeze({
  DADOS_SALVAR: 'configuracoes.dados.salvar',
});

export function dadosLojaValidos(d, t) {
  return Boolean(d) && d.esquema === 1 && d.estabelecimentoId === t
    && Number.isSafeInteger(d.revisao) && d.revisao > 0
    && Number.isSafeInteger(d.revisaoOrigem) && d.revisaoOrigem > 0
    && validarNome(d.nome) && validarEndereco(d.endereco) && validarLocalizacao(d.localizacao);
}

function mesmaLocalizacao(a, b) {
  if (a === null && b === null) return true;
  return Boolean(a && b) && ['lat', 'lon', 'label'].every(k => a[k] === b[k]);
}

export function validarParametrosConfiguracoes(tipo, parametros) {
  if (tipo !== TIPOS_CONFIGURACOES.DADOS_SALVAR) throw Error('Comando de configurações desconhecido.');
  if (!parametros || typeof parametros !== 'object' || Array.isArray(parametros)) throw Error('Parâmetros inválidos.');
  const { revisao, nome, endereco, localizacao } = parametros;
  if (!Number.isSafeInteger(revisao) || revisao < 0 || !validarNome(nome) || !validarEndereco(endereco) || !validarLocalizacao(localizacao)) {
    throw Error('Dados da loja inválidos.');
  }
  return { revisao, nome, endereco, localizacao };
}

export function planejarConfiguracoes(tipo, parametros, estado = {}, { tenant, uid, agora = Date.now() } = {}) {
  if (tipo !== TIPOS_CONFIGURACOES.DADOS_SALVAR) throw Error('Comando de configurações desconhecido.');
  const ant = estado.ant ?? null;
  if (ant && !dadosLojaValidos(ant, tenant)) throw Error('Cadastro operacional inconsistente.');
  if (parametros.revisao !== (ant?.revisao ?? 0)) throw Error('Cadastro alterado. Atualize a página antes de salvar.');
  const mesmaOrigem = Boolean(ant) && chaveEndereco(ant.endereco) === chaveEndereco(parametros.endereco) && mesmaLocalizacao(ant.localizacao, parametros.localizacao);
  const revisaoOrigem = mesmaOrigem ? ant.revisaoOrigem : (ant?.revisaoOrigem ?? 0) + 1;
  const novo = {
    esquema: 1,
    estabelecimentoId: tenant,
    revisao: parametros.revisao + 1,
    revisaoOrigem,
    nome: parametros.nome,
    endereco: parametros.endereco,
    localizacao: parametros.localizacao,
    atualizadoPorUid: uid,
    atualizadoEm: agora,
  };
  return {
    dados: novo,
    arquivarFrete: Boolean(ant) && ant.revisaoOrigem !== revisaoOrigem,
    resultado: { revisao: novo.revisao, revisaoOrigem, nome: novo.nome },
  };
}
