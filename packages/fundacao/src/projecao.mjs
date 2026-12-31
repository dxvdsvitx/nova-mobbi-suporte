/** MOBBI — envelope de projeção de leitura.
 * Toda projeção declara esquema, revisão e proveniência. A tela só usa se a revisão confere.
 */
export const ESQUEMA_PROJECAO = 1;
const PROVENIENCIAS = new Set(['worker', 'firebase', 'migracao']);

function instanteValido(valor) {
  if (typeof valor === 'number') return Number.isFinite(valor);
  if (typeof valor === 'string') return Number.isFinite(Date.parse(valor));
  return Boolean(valor) && typeof valor.toMillis === 'function' && Number.isFinite(valor.toMillis());
}

export function validarProjecao(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error('Projeção inválida.');
  if (doc.esquema !== ESQUEMA_PROJECAO) throw Error('Versão de projeção não suportada.');
  if (!Number.isSafeInteger(doc.revisao) || doc.revisao < 0) throw Error('Revisão de projeção inválida.');
  if (!PROVENIENCIAS.has(doc.proveniencia)) throw Error('Proveniência de projeção inválida.');
  if (!instanteValido(doc.atualizadoEm)) throw Error('Instante de projeção inválido.');
  return doc;
}

export function projecaoVigente(projecao, revisaoEsperada) {
  validarProjecao(projecao);
  if (!Number.isSafeInteger(revisaoEsperada) || revisaoEsperada < 0) throw Error('Revisão esperada inválida.');
  return projecao.revisao === revisaoEsperada;
}

export function projecaoMaisNova(a, b) {
  validarProjecao(a);
  validarProjecao(b);
  return a.revisao >= b.revisao ? a : b;
}
