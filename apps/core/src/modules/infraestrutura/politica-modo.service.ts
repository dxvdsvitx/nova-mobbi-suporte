import { getAuth } from 'firebase/auth';
import { getCoreFirestore } from '../../services/firebase-auth';
import { lerPoliticaModo, transacionarPoliticaModo, type AlteracaoPolitica } from './politica-modo-firestore.mjs';
import type { PoliticaModo } from '@mobbi/fundacao/modo';

/** Fase 5: flag de liberação do painel da política de modo. Não substitui as Rules. */
export function politicaModoHabilitada() { return import.meta.env.VITE_MOBBI_POLITICA_MODO_ATIVO === '1'; }

function bancoAutorizado() {
  if (!politicaModoHabilitada()) throw Error('Política de modo ainda não habilitada.');
  const db = getCoreFirestore();
  const usuario = getAuth(db.app).currentUser;
  if (!usuario) throw Error('Sessão expirada.');
  return { db, usuario };
}

export async function consultarPoliticaModo(): Promise<PoliticaModo | null> {
  return lerPoliticaModo(bancoAutorizado().db);
}

export async function gravarPoliticaModo(args: AlteracaoPolitica): Promise<void> {
  const { db, usuario } = bancoAutorizado();
  await transacionarPoliticaModo(db, usuario.uid, args);
}
