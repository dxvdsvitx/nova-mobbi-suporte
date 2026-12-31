/** MOBBI — Fase 2: leitura da política de modo no Firestore (nunca no Worker). */
import { doc, getDocFromServer } from 'firebase/firestore';
import { getWebFirestore } from './firebase-firestore';
import { MODOS } from '@mobbi/fundacao/modo';

export type PoliticaModo = { esquema: 1; modo: 'PADRAO' | 'CONTINGENCIA' | 'RECUPERANDO'; versao: number; atorUid: string; eventoId: string; motivo: string; atualizadoEm: number };

/** Sem documento, o estado inicial é PADRAO v1. */
export async function lerPoliticaModo(): Promise<PoliticaModo> {
  const snap = await getDocFromServer(doc(getWebFirestore(), 'infraestruturaWeb', 'politicaModo'));
  if (!snap.exists()) {
    return { esquema: 1, modo: MODOS.PADRAO, versao: 1, atorUid: 'sistema', eventoId: 'inicial', motivo: 'Estado inicial', atualizadoEm: Date.now() };
  }
  const dados = snap.data() as Partial<PoliticaModo>;
  return {
    esquema: 1,
    modo: dados.modo === MODOS.CONTINGENCIA || dados.modo === MODOS.RECUPERANDO ? dados.modo : MODOS.PADRAO,
    versao: Number.isSafeInteger(dados.versao) && Number(dados.versao) >= 1 ? Number(dados.versao) : 1,
    atorUid: typeof dados.atorUid === 'string' ? dados.atorUid : 'sistema',
    eventoId: typeof dados.eventoId === 'string' ? dados.eventoId : 'inicial',
    motivo: typeof dados.motivo === 'string' ? dados.motivo : 'Política vigente',
    atualizadoEm: Date.now(),
  };
}

/** Endpoint público do Worker (HTTPS, raiz, sem credenciais). */
export function endpointWorker(valor: string | undefined): string {
  const limpo = String(valor || '').trim().replace(/\/$/, '');
  try {
    const url = new URL(limpo);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/' ? url.origin : '';
  } catch { return ''; }
}

/** Converte o resultado em dados ou lança erro com code compatível com o tratamento existente. */
export function exigirComando<T>(resultado: { ok: boolean; codigo: string; mensagem?: string; dados?: unknown }): T {
  if (resultado.ok) return resultado.dados as T;
  const code = resultado.codigo === 'NEGADO' ? 'permission-denied'
    : resultado.codigo === 'CONFLITO' ? 'aborted'
    : resultado.codigo === 'INVALIDO' ? 'invalid-argument'
    : 'unavailable';
  throw Object.assign(Error(resultado.mensagem || 'Operação não confirmada. Consulte novamente.'), { code });
}

export function chaveComando(): string {
  return globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : 'chave-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}
