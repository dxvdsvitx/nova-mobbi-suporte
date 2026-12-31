/** MOBBI — recibo de comando: prova imutável de que o comando foi aplicado uma vez.
 * Mesmo comando (mesmo ID e mesma impressão) devolve o recibo; corpo diferente é conflito.
 */
import { CODIGOS, resultadoErro, resultadoOk } from './resultado.mjs';

export const ESQUEMA_RECIBO = 1;
const ID = /^[A-Za-z0-9_-]{1,128}$/;

export function caminhoDoRecibo(tenantId, comandoId) {
  if (typeof tenantId !== 'string' || !ID.test(tenantId)) throw Error('Estabelecimento inválido.');
  if (typeof comandoId !== 'string' || !/^cmd_[a-f0-9]{48}$/.test(comandoId)) throw Error('Comando inválido.');
  return `estabelecimentos/${tenantId}/fundacaoComandos/${comandoId}`;
}

export function validarRecibo(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error('Recibo inválido.');
  if (doc.esquema !== ESQUEMA_RECIBO) throw Error('Versão de recibo não suportada.');
  if (typeof doc.comandoId !== 'string' || !/^cmd_[a-f0-9]{48}$/.test(doc.comandoId)) throw Error('Recibo sem comando.');
  if (typeof doc.atorUid !== 'string' || !ID.test(doc.atorUid)) throw Error('Recibo sem autor.');
  if (typeof doc.impressao !== 'string' || !/^[a-f0-9]{64}$/.test(doc.impressao)) throw Error('Recibo sem impressão.');
  if (!Number.isSafeInteger(doc.versao) || doc.versao < 0) throw Error('Recibo sem versão.');
  return doc;
}

/** Executa dentro de uma transação já aberta: lê o recibo, aplica uma vez, grava o recibo. */
export async function executarComRecibo({ ler, gravar, caminho, comando, id, impressao, aplicar }) {
  const recibo = await ler(caminho);
  if (recibo) {
    validarRecibo(recibo);
    if (recibo.comandoId !== id) throw Error('Recibo de outro comando.');
    if (recibo.atorUid !== comando.atorUid) return resultadoErro(CODIGOS.CONFLITO, 'Comando já usado com outro conteúdo.', id);
    if (recibo.impressao !== impressao) return resultadoErro(CODIGOS.CONFLITO, 'Comando já usado com outro conteúdo.', id);
    return resultadoOk({ comandoId: id, versao: recibo.versao, dados: recibo.dados ?? null, duplicado: true });
  }
  const aplicado = await aplicar();
  if (!aplicado || !Number.isSafeInteger(aplicado.versao) || aplicado.versao < 0) throw Error('Aplicação sem versão.');
  const dados = aplicado.dados ?? null;
  gravar(caminho, { esquema: ESQUEMA_RECIBO, comandoId: id, atorUid: comando.atorUid, impressao, versao: aplicado.versao, dados });
  return resultadoOk({ comandoId: id, versao: aplicado.versao, dados });
}
