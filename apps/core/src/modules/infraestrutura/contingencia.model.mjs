/** V120: simulação administrativa isolada. Nenhum estado autoriza gravações reais. */
export const MOTIVO_MAX = 500;
export const HISTORICO_MAX = 20;
export function estadoInicialContingencia() { return { ativa:false, historico:[] }; }
export function normalizarMotivo(valor) {
  if (typeof valor !== 'string') return null;
  const motivo=valor.trim();
  return motivo.length > 0 && motivo.length <= MOTIVO_MAX ? motivo : null;
}
export function transicaoPrevia(estado, { previa, ativa, motivo, agora }) {
  // Mesmo a simulação só aceita uma mudança explícita e motivada.
  if (previa !== true || typeof ativa !== 'boolean' || ativa === estado.ativa) return estado;
  const texto=normalizarMotivo(motivo);
  if (!texto || !Number.isFinite(agora) || !Number.isFinite(new Date(agora).getTime())) return estado;
  return { ativa, historico:[{ ativa, motivo:texto, quando:agora }, ...estado.historico].slice(0,HISTORICO_MAX) };
}
