import { initializeFirestore, getFirestore, type Firestore } from 'firebase/firestore';
import { getWebFirebaseApp, demoVisual, capLocal } from './firebase-auth';

/**
 * Instância única do Firestore do Mobbi Web.
 *
 * A configuração de transporte PRECISA acontecer antes de qualquer consulta
 * ou listener. O modo de long-polling contorna alguns erros de comunicação
 * do WebChannel (Listen), sem modificar Rules, dados ou autenticação.
 * O Core possui inicialização independente e não é alterado.
 */
let instanciaWeb: Firestore | undefined;

export function getWebFirestore(): Firestore {
  if (!instanciaWeb) {
    if (demoVisual || capLocal) return instanciaWeb = getFirestore(getWebFirebaseApp());
    instanciaWeb = initializeFirestore(getWebFirebaseApp(), {
      experimentalForceLongPolling: true,
    });
  }
  return instanciaWeb;
}
