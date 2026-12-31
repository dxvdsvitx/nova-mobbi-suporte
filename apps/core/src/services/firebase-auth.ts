import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  confirmPasswordReset, getAuth, sendPasswordResetEmail,
  signInWithEmailAndPassword, signOut, verifyPasswordResetCode,
  onAuthStateChanged, EmailAuthProvider, reauthenticateWithCredential, updatePassword, updateProfile, type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { parseCoreAdminRecord } from './core-admin-permission.js';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_MOBBI_FIREBASE_API_KEY?.trim() || '',
  authDomain: import.meta.env.VITE_MOBBI_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID?.trim() || '',
  appId: import.meta.env.VITE_MOBBI_FIREBASE_APP_ID?.trim() || '',
  storageBucket: import.meta.env.VITE_MOBBI_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
  messagingSenderId: import.meta.env.VITE_MOBBI_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
};

export const firebaseConfigured = Object.values(firebaseConfig).every(Boolean);

function getFirebaseApp(): FirebaseApp {
  if (!firebaseConfigured) {
    throw new Error('A autenticação ainda não foi configurada. Esta é a prévia visual do Core da Mobbi.');
  }
  return getApps().find(app => app.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);
}

function auth() { return getAuth(getFirebaseApp()); }

export async function signIn(email: string, password: string) {
  const credential = await signInWithEmailAndPassword(auth(), email.trim(), password);
  // Autenticação Firebase não concede autorização Core; nenhum dado administrativo pode ser aberto nesta etapa.
  return { email: credential.user.email || email };
}


// Sessão persistente do Firebase. Autoriza apenas a visualização desta estrutura vazia;
// dados de estabelecimentos/Core só serão liberados após regras de autorização no backend.
export function observeAuthSession(onChange: (user: User | null) => void) {
  if (!firebaseConfigured) { onChange(null); return () => undefined; }
  return onAuthStateChanged(auth(), onChange);
}

// Consulta pontual ao SERVIDOR: nunca liberar o Core por cache local.
// Firestore Rules devem permitir get somente de coreAdmins/{UID autenticado}
// e bloquear escrita pelo cliente, inclusive para administradores.
export async function getCoreAdminAccess(user: User): Promise<{ authorized: boolean; name: string }> {
  const db = getFirestore(getFirebaseApp());
  const snapshot = await getDocFromServer(doc(db, 'coreAdmins', user.uid));
  if (!snapshot.exists()) return { authorized: false, name: '' };
  return parseCoreAdminRecord(snapshot.data());
}

export async function saveDisplayName(displayName: string) {
  const user = auth().currentUser;
  if (!user) throw new Error('Sua sessão expirou. Entre novamente.');
  const name = displayName.trim();
  if (!name || name.length > 80) throw new Error('Informe um nome de até 80 caracteres.');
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

// Primeiro acesso: somente e-mail pré-criado por fluxo administrativo confiável. Esta tela não cria usuários públicos.
// Depois o e-mail recebe link de definição de senha; não existe cadastro público.
export async function requestAccessLink(email: string) {
  await sendPasswordResetEmail(auth(), email.trim());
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
  if (code === 'auth/weak-password') return 'Escolha uma senha mais forte.';
  if (code === 'auth/requires-recent-login') return 'Por segurança, entre novamente e repita a operação.';
  if (error instanceof Error && !code) return error.message;
  return 'Não foi possível concluir a operação. Tente novamente.';
}

/** Acesso a Firestore compartilhando a instância Firebase já autenticada no Core. */
export function getCoreFirestore() {
  return getFirestore(getFirebaseApp());
}

