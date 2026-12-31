import {getAuth} from 'firebase/auth';
import {getFirestore,doc,runTransaction,serverTimestamp,getDocFromServer} from 'firebase/firestore';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {criarContingenciaIntegradaSDK} from './contingencia-integrada.firestore.mjs';
export function contingenciaIntegradaHabilitada(tenant:string){
 return import.meta.env.VITE_MOBBI_PEDIDOS_CONTINGENCIA_INTEGRADA_ATIVA==='1'&&import.meta.env.VITE_MOBBI_PEDIDOS_CONTINGENCIA_ATIVA==='1'&&import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO==='1'&&import.meta.env.VITE_MOBBI_NUMERACAO_CAIXA_ATIVA==='1'&&tenant===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT&&Boolean(import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID);
}
export function origemFilaResponsavel(tenant:string):'pedidos'|'pedidosOperacionaisValores'{return contingenciaIntegradaHabilitada(tenant)?'pedidosOperacionaisValores':'pedidos';}
export function contingenciaIntegradaSDK(tenant:string,uid:string){
 if(!contingenciaIntegradaHabilitada(tenant))throw Error('Contingência integrada indisponível.');
 const app=getWebFirebaseApp(),auth=getAuth(app),u=auth.currentUser;
 if(!u||u.uid!==uid||!u.email)throw Error('Sessão alterada.');
 const identidade={uid,email:u.email.toLowerCase()};
 const conferirSessao=()=>{if(auth.currentUser?.uid!==uid||auth.currentUser?.email?.toLowerCase()!==identidade.email)throw Error('Sessão alterada. Preserve a tentativa.');};
 return criarContingenciaIntegradaSDK({db:getFirestore(app),doc,runTransaction,serverTimestamp,getDocFromServer,identidade,piloto:tenant,uidResponsavel:import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID,conferirSessao});
}
