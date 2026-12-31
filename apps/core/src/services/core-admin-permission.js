/**
 * Valida a estrutura do documento coreAdmins/{uid} recebido do Firestore.
 * Só aceita boolean true e role "admin" exata: fail-closed.
 * @param {unknown} value
 * @returns {{ authorized: boolean, name: string }}
 */
export function parseCoreAdminRecord(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { authorized: false, name: '' };
  }
  const record = /** @type {Record<string, unknown>} */ (value);
  const authorized = record.ativo === true && record.role === 'admin';
  const name = typeof record.nome === 'string' ? record.nome.trim().slice(0, 80) : '';
  return { authorized, name: authorized ? name : '' };
}
