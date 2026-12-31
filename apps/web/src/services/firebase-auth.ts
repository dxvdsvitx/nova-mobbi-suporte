import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  confirmPasswordReset, getAuth, initializeAuth, browserSessionPersistence, inMemoryPersistence, connectAuthEmulator, sendPasswordResetEmail,
  signInWithEmailAndPassword, signOut, verifyPasswordResetCode,
  createUserWithEmailAndPassword, deleteUser,
  onAuthStateChanged, EmailAuthProvider, reauthenticateWithCredential, updatePassword, updateProfile, type User,
} from 'firebase/auth';

import { initializeFirestore, connectFirestoreEmulator } from 'firebase/firestore';

export const capLocal = import.meta.env.DEV && import.meta.env.MODE === 'mobbi-cap-local';
export const demoVisual = import.meta.env.DEV && import.meta.env.MODE === 'mobbi-demo';
const firebaseConfig = {
  apiKey: import.meta.env.VITE_MOBBI_FIREBASE_API_KEY?.trim() || '',
  authDomain: import.meta.env.VITE_MOBBI_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID?.trim() || '',
  appId: import.meta.env.VITE_MOBBI_FIREBASE_APP_ID?.trim() || '',
  storageBucket: import.meta.env.VITE_MOBBI_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
  messagingSenderId: import.meta.env.VITE_MOBBI_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
};

export const firebaseConfigured = Object.values(firebaseConfig).every(Boolean);

export function getWebFirebaseApp(): FirebaseApp {
  if (!firebaseConfigured) {
    throw new Error('A autenticação ainda não foi configurada. Esta é a prévia visual da Mobbi 2.');
  }
  const existente = getApps().find(app => app.name === '[DEFAULT]');
  if (capLocal) {
    if (window.location.origin !== 'http://127.0.0.1:5173' || firebaseConfig.projectId !== 'demo-mobbi-contas-pagar') throw new Error('Homologação CAP local indisponível.');
    if (existente) { if (existente.options.projectId !== 'demo-mobbi-contas-pagar') throw new Error('Projeto CAP inválido.'); return existente; }
    const app = initializeApp(firebaseConfig);
    connectAuthEmulator(initializeAuth(app, { persistence: [browserSessionPersistence, inMemoryPersistence] }), 'http://127.0.0.1:9199', { disableWarnings: true });
    const db = initializeFirestore(app, { experimentalForceLongPolling: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8189);
    return app;
  }
  if (firebaseConfig.projectId === 'demo-mobbi-contas-pagar') throw new Error('Projeto CAP requer Emulator local.');
  if (demoVisual) {
    if (window.location.origin !== 'http://127.0.0.1:5183' || firebaseConfig.projectId !== 'demo-mobbi-visual') throw new Error('DEMO isolado indisponível.');
    if (existente) { if (existente.options.projectId !== 'demo-mobbi-visual') throw new Error('Projeto DEMO inválido.'); return existente; }
    const app = initializeApp(firebaseConfig);
    // DEMO: preservar a sessão na mesma aba em recargas completas do Vite.
    // Não compartilhar entre abas/perfis; fallback em memória se storage indisponível.
    connectAuthEmulator(initializeAuth(app, { persistence: [browserSessionPersistence, inMemoryPersistence] }), 'http://127.0.0.1:9299', { disableWarnings: true });
    const db = initializeFirestore(app, { experimentalForceLongPolling: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8289);
    return app;
  }
  if (firebaseConfig.projectId === 'demo-mobbi-visual') throw new Error('Projeto DEMO requer terminal dedicado.');
  return existente ?? initializeApp(firebaseConfig);
}

function auth() { return getAuth(getWebFirebaseApp()); }

export async function signIn(email: string, password: string) {
  const credential = await signInWithEmailAndPassword(auth(), email.trim(), password);
  // Até existir autorização por estabelecimento no backend, NÃO abrir dados do restaurante.
  return { email: credential.user.email || email };
}


// Sessão persistente do Firebase. Autoriza apenas a visualização desta estrutura vazia;
// dados de estabelecimentos/Core só serão liberados após regras de autorização no backend.
export function observeAuthSession(onChange: (user: User | null) => void) {
  if (!firebaseConfigured) { onChange(null); return () => undefined; }
  return onAuthStateChanged(auth(), onChange);
}

export async function saveDisplayName(displayName: string) {
  const user = auth().currentUser;
  if (!user) throw new Error('Sua sessão expirou. Entre novamente.');
  const name = displayName.trim();
  if (!name || name.length > 120) throw new Error('Informe um nome de até 120 caracteres.');
  await updateProfile(user, { displayName: name });
  return name;
}

export async function changeCurrentPassword(currentPassword: string, newPassword: string) {
  const user = auth().currentUser;
  if (!user || !user.email) throw new Error('Sua sessão expirou. Entre novamente.');
  if (!currentPassword) throw new Error('Informe sua senha atual.');
  if (newPassword.length < 8) throw new Error('A nova senha deve ter pelo menos 8 caracteres.');
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
  await updatePassword(user, newPassword);
}

export async function signOutNow() { await signOut(auth()); }

// Recuperação de senha de contas já existentes. Primeiro acesso Web é um fluxo
// separado e não envia e-mail nem link de ativação.
export async function requestAccessLink(email: string) {
  await sendPasswordResetEmail(auth(), email.trim());
}
/** Cria a credencial de login. O Firestore só libera Web com autorização prévia do Core.
 * Se a conta foi criada, mas o vínculo falhou por conexão, permite retomar com a mesma senha. */
export async function criarCredencialPrimeiroAcesso(email:string,password:string):Promise<{usuario:User;novo:boolean}> {
  const normalizado=email.trim().toLowerCase();
  try {
    return {usuario:(await createUserWithEmailAndPassword(auth(),normalizado,password)).user,novo:true};
  } catch(err) {
    if (typeof err === 'object' && err !== null && 'code' in err && err.code === 'auth/email-already-in-use') {
      return {usuario:(await signInWithEmailAndPassword(auth(),normalizado,password)).user,novo:false};
    }
    throw err;
  }
}
/** Desfaz um cadastro Auth recém-criado se não havia autorização no Core. */
export async function desfazerCredencialSemAutorizacao(usuario:User) {
  await deleteUser(usuario);
}
export async function verifyPasswordLink(code: string) {
  return await verifyPasswordResetCode(auth(), code);
}
export async function setPasswordFromLink(code: string, newPassword: string) {
  await confirmPasswordReset(auth(), code, newPassword);
}

export function readableAuthError(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') return 'E-mail ou senha incorretos.';
  if (code === 'auth/too-many-requests') return 'Muitas tentativas. Tente novamente mais tarde.';
  if (code === 'auth/network-request-failed') return 'Falha de conexão. Verifique sua internet.';
  if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') return 'Este link expirou ou já foi utilizado. Solicite um novo.';
  if (code === 'auth/email-already-in-use') return 'Este e-mail já possui uma conta. Use Entrar ou recupere sua senha.';
  if (code === 'auth/weak-password') return 'Escolha uma senha mais forte.';
  if (code === 'auth/requires-recent-login') return 'Por segurança, entre novamente e repita a operação.';
  if (error instanceof Error && !code) return error.message;
  return 'Não foi possível concluir a operação. Tente novamente.';
}
