/** Preferências sonoras locais do módulo Corridas (por usuário, estabelecimento e navegador).
 * Não são permissões nem dados de pedidos. */
export const SOM_CORRIDAS_ARQUIVO = '/audio/mobbi-nova-corrida.wav';
export const SOM_CORRIDAS_PADRAO = Object.freeze({ ativo: true, modo: 'uma-vez' });
// Ciclo de 4 s entre o início de um toque e o início do próximo (WAV tem ~0,88 s).
export const ATRASO_REPETICAO_CORRIDA_MS = 3120;

export function normalizarPreferenciasSomCorrida(valor) {
  const objeto = valor && typeof valor === 'object' && !Array.isArray(valor) ? valor : {};
  return {
    ativo: typeof objeto.ativo === 'boolean' ? objeto.ativo : SOM_CORRIDAS_PADRAO.ativo,
    modo: objeto.modo === 'repetir' || objeto.modo === 'uma-vez' ? objeto.modo : SOM_CORRIDAS_PADRAO.modo
  };
}

export function chavePreferenciasSomCorrida(usuarioId, estabelecimentoId) {
  const seguro = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
  return seguro(usuarioId) && seguro(estabelecimentoId)
    ? `mobbi:corridas:som:v1:${usuarioId}:${estabelecimentoId}`
    : null;
}
