/** Fase 5 — Core escreve a política de modo da fundação (infraestruturaWeb/politicaModo).
 * Somente chamadas explícitas; sem listener, polling ou cache local. */
import { doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import { validarPolitica, politicaInicial, planejarTransicao } from '@mobbi/fundacao/modo';

export const CAMINHO_POLITICA = 'infraestruturaWeb/politicaModo';

function decodificar(s) {
  if (!s.exists()) return null;
  const d = s.data();
  validarPolitica(d);
  return d;
}

export async function lerPoliticaModo(db) {
  return decodificar(await getDocFromServer(doc(db, CAMINHO_POLITICA)));
}

/** Cria a política inicial (PADRAO v1) ou aplica uma transição válida com versão esperada exata. */
export async function transacionarPoliticaModo(db, atorUid, args) {
  const ref = doc(db, CAMINHO_POLITICA);
  await runTransaction(db, async tx => {
    const atual = decodificar(await tx.get(ref));
    const agora = Date.now();
    const dados = atual
      ? planejarTransicao(atual, { ...args, atorUid, agora })
      : politicaInicial({ atorUid, eventoId: args.eventoId, agora, motivo: args.motivo });
    tx.set(ref, { ...dados, atualizadoEm: serverTimestamp() });
  }, { maxAttempts: 1 });
}
