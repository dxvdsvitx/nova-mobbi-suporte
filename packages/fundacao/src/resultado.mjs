/** MOBBI — resultado de comando. Confirmação, recusa e indeterminado são distintos. */
export const CODIGOS = Object.freeze({
  OK: 'OK',
  DUPLICADO: 'DUPLICADO',
  CONFLITO: 'CONFLITO',
  NEGADO: 'NEGADO',
  INVALIDO: 'INVALIDO',
  INDISPONIVEL: 'INDISPONIVEL',
});

export function resultadoOk({ comandoId, versao, dados = null, duplicado = false }) {
  if (typeof comandoId !== 'string' || !comandoId) throw Error('Resultado sem comando.');
  if (!Number.isSafeInteger(versao) || versao < 0) throw Error('Resultado sem versão.');
  return { ok: true, codigo: duplicado ? CODIGOS.DUPLICADO : CODIGOS.OK, comandoId, versao, dados };
}

export function resultadoErro(codigo, mensagem, comandoId = null) {
  if (![CODIGOS.CONFLITO, CODIGOS.NEGADO, CODIGOS.INVALIDO, CODIGOS.INDISPONIVEL].includes(codigo)) throw Error('Código de erro inválido.');
  return { ok: false, codigo, mensagem: String(mensagem || 'Operação não confirmada.'), comandoId };
}

export function ehResultado(valor) {
  return Boolean(valor) && typeof valor === 'object' && typeof valor.ok === 'boolean' && typeof valor.codigo === 'string';
}
