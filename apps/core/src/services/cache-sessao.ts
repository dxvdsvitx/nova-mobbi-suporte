import {criarCacheSessao} from '@mobbi/ui/session-cache';
import {getAuth} from 'firebase/auth';
import {getCoreFirestore} from './firebase-auth';
export const cacheCore=criarCacheSessao({maxEntradas:24,maxBytes:4*1024*1024});
let uidAtual:string|null=null;
export function definirCacheCore(uid:string|null){uidAtual=uid;cacheCore.definirEscopo(uid?JSON.stringify([import.meta.env.MODE,import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID,location.origin,uid,'core-admin']):null);}
export function podeCacheCore(){return Boolean(uidAtual&&navigator.onLine&&getAuth(getCoreFirestore().app).currentUser?.uid===uidAtual);}
const canal=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('mobbi-core-cache-v1'):null;
canal?.addEventListener('message',()=>cacheCore.invalidar('estabelecimentos'));
export async function alterarCacheCore<T>(operar:()=>Promise<T>){try{return await cacheCore.alterar(['estabelecimentos'],operar);}finally{canal?.postMessage('invalidar');}}
window.addEventListener('offline',()=>cacheCore.limpar());window.addEventListener('pagehide',()=>cacheCore.limpar());
export function diagnosticoCacheCore(){return cacheCore.metricas();}
export function zerarDiagnosticoCacheCore(){cacheCore.zerarMetricas();}
