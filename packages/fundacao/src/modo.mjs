/** MOBBI — política de modo operacional.
 * PADRAO: Worker Cloudflare é o caminho de execução.
 * CONTINGENCIA: Firebase direto (SDK + Rules) é o caminho de execução.
 * RECUPERANDO: nenhuma operação nova; reconciliação em andamento até voltar a PADRAO.
 * A versão é monotônica: toda transição incrementa e invalida quem leu a anterior.
 */
export const MODOS = Object.freeze({ PADRAO: 'PADRAO', CONTINGENCIA: 'CONTINGENCIA', RECUPERANDO: 'RECUPERANDO' });
export const ESQUEMA_POLITICA = 1;
export const MOTIVO_MAX = 500;
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const TRANSICOES = Object.freeze({
  PADRAO: ['CONTINGENCIA'],
  CONTINGENCIA: ['RECUPERANDO'],
  RECUPERANDO: ['PADRAO'],
});
const TRANSPORTE_DO_MODO = Object.freeze({
  PADRAO: 'worker',
  CONTINGENCIA: 'firebase',
  RECUPERANDO: null,
});

function instanteValido(valor) {
  if (typeof valor === 'number') return Number.isFinite(valor);
  if (typeof valor === 'string') return Number.isFinite(Date.parse(valor));
  return Boolean(valor) && typeof valor.toMillis === 'function' && Number.isFinite(valor.toMillis());
}

export function validarPolitica(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error('Política de modo inválida.');
  if (doc.esquema !== ESQUEMA_POLITICA) throw Error('Versão de política não suportada.');
  if (!Object.hasOwn(MODOS, doc.modo)) throw Error('Modo operacional inválido.');
  if (!Number.isSafeInteger(doc.versao) || doc.versao < 1 || doc.versao > 2147483647) throw Error('Versão de política inválida.');
  if (typeof doc.atorUid !== 'string' || !ID.test(doc.atorUid)) throw Error('Autor da política inválido.');
  if (typeof doc.eventoId !== 'string' || !ID.test(doc.eventoId)) throw Error('Evento da política inválido.');
  if (typeof doc.motivo !== 'string' || !doc.motivo.trim() || doc.motivo.length > MOTIVO_MAX) throw Error('Motivo da política inválido.');
  if (!instanteValido(doc.atualizadoEm)) throw Error('Instante da política inválido.');
  return doc;
}

export function politicaInicial({ atorUid, eventoId, agora, motivo = 'Inicialização' }) {
  return validarPolitica({
    esquema: ESQUEMA_POLITICA,
    modo: MODOS.PADRAO,
    versao: 1,
    atorUid,
    eventoId,
    motivo,
    atualizadoEm: agora,
  });
}

/** Planeja a próxima política. Só aceita transição válida e versão esperada exata. */
export function planejarTransicao(atual, { modo, versaoEsperada, motivo, atorUid, eventoId, agora }) {
  validarPolitica(atual);
  if (!Object.hasOwn(MODOS, modo)) throw Error('Modo operacional inválido.');
  if (!Number.isSafeInteger(versaoEsperada) || versaoEsperada !== atual.versao) throw Error('Política alterada. Consulte novamente antes de confirmar.');
  if (!TRANSICOES[atual.modo].includes(modo)) throw Error(`Transição de modo não permitida: ${atual.modo} → ${modo}.`);
  if (atual.versao >= 2147483647) throw Error('Versão de política no limite.');
  const texto = typeof motivo === 'string' ? motivo.trim() : '';
  if (!texto || texto.length > MOTIVO_MAX) throw Error('Informe o motivo da mudança de modo.');
  if (typeof atorUid !== 'string' || !ID.test(atorUid)) throw Error('Autor da política inválido.');
  if (typeof eventoId !== 'string' || !ID.test(eventoId)) throw Error('Evento da política inválido.');
  if (!instanteValido(agora)) throw Error('Instante da política inválido.');
  return validarPolitica({
    esquema: ESQUEMA_POLITICA,
    modo,
    versao: atual.versao + 1,
    atorUid,
    eventoId,
    motivo: texto,
    atualizadoEm: agora,
  });
}

/** Transporte autorizado pelo modo. RECUPERANDO não autoriza operação nova. */
export function transporteDoModo(politica) {
  validarPolitica(politica);
  return TRANSPORTE_DO_MODO[politica.modo];
}

export function transportePermitido(politica, transporte) {
  return transporteDoModo(politica) === transporte;
}

/** Compatibilidade com o documento legado {ativa, versao}. */
export function modoLegado(politica) {
  validarPolitica(politica);
  return { ativa: politica.modo === MODOS.CONTINGENCIA, versao: politica.versao };
}

export function modoDeLegado({ ativa, versao }) {
  if (typeof ativa !== 'boolean' || !Number.isSafeInteger(versao) || versao < 1) throw Error('Política legada inválida.');
  return ativa ? MODOS.CONTINGENCIA : MODOS.PADRAO;
}
