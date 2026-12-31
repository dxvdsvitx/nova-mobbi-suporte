/** MOBBI — base monetária: centavos inteiros. Nunca float para somar saldo ou total. */
export const CENTAVOS_MAX = Number.MAX_SAFE_INTEGER;

export function ehCentavos(valor, { negativo = false } = {}) {
  return Number.isSafeInteger(valor) && (negativo || valor >= 0);
}

export function exigirCentavos(valor, { negativo = false, campo = 'valor' } = {}) {
  if (!ehCentavos(valor, { negativo })) throw Error(`Centavos inválidos em ${campo}.`);
  return valor;
}

export function somarCentavos(...valores) {
  let total = 0;
  for (const valor of valores) {
    exigirCentavos(valor, { negativo: true });
    total += valor;
    if (!Number.isSafeInteger(total)) throw Error('Soma de centavos excede o limite seguro.');
  }
  return total;
}

export function subtrairCentavos(a, b) {
  exigirCentavos(a, { negativo: true });
  exigirCentavos(b, { negativo: true });
  const total = a - b;
  if (!Number.isSafeInteger(total)) throw Error('Subtração de centavos excede o limite seguro.');
  return total;
}

export function multiplicarCentavos(valor, quantidade) {
  exigirCentavos(valor, { negativo: true });
  if (!Number.isSafeInteger(quantidade) || quantidade < 0) throw Error('Quantidade inválida.');
  const total = valor * quantidade;
  if (!Number.isSafeInteger(total)) throw Error('Multiplicação de centavos excede o limite seguro.');
  return total;
}

/** Distribui um total em partes inteiras somando exatamente o total (resíduo nas primeiras). */
export function distribuirCentavos(total, partes) {
  exigirCentavos(total);
  if (!Number.isSafeInteger(partes) || partes < 1 || partes > 1000) throw Error('Número de partes inválido.');
  const base = Math.floor(total / partes);
  const resto = total % partes;
  return Array.from({ length: partes }, (_, i) => base + (i < resto ? 1 : 0));
}

export function formatarCentavos(valor) {
  exigirCentavos(valor, { negativo: true });
  const sinal = valor < 0 ? '-' : '';
  const absoluto = Math.abs(valor);
  const inteiro = Math.floor(absoluto / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const centavos = String(absoluto % 100).padStart(2, '0');
  return `${sinal}R$ ${inteiro},${centavos}`;
}
