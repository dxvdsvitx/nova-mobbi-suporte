/** Catálogo extensível de fontes da central única de notificações.
 * Central única na interface não exige uma única coleção no Firestore:
 * cada fonte declara seção, prefixo de ID e como é lida/marcada.
 * Novos módulos entram registrando uma fonte aqui, sem duplicar controladores. */
export const FONTES_CENTRAL = Object.freeze([
  Object.freeze({ id: 'pedidos', secao: 'pedidos', prefixo: null }),
  Object.freeze({ id: 'financeiro', secao: 'financeiro', prefixo: 'fin-' }),
  Object.freeze({ id: 'delivery', secao: 'delivery', prefixo: 'del-' })
]);

export function fonteDoAviso(id) {
  if (typeof id !== 'string') return null;
  for (const fonte of FONTES_CENTRAL) {
    if (fonte.prefixo && id.startsWith(fonte.prefixo)) return fonte.id;
  }
  return 'pedidos';
}

export function mesclarAvisos(listas, limite = 50) {
  const todas = [];
  for (const lista of listas) if (Array.isArray(lista)) todas.push(...lista);
  return todas.sort((a, b) => b.data - a.data || a.id.localeCompare(b.id)).slice(0, limite);
}
