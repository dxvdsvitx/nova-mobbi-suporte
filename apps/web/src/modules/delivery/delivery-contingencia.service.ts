import {getAuth} from 'firebase/auth';
import {doc,collection,query,where,limit,getFirestore,getDocFromServer,getDocsFromServer,runTransaction} from 'firebase/firestore';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {contingenciaIntegradaHabilitada} from '../pedidos/contingencia-integrada.service';
import {criarDeliveryContingenciaSDK} from './delivery-contingencia.firestore.mjs';
export function deliveryContingenciaAtiva(tenant:string){
 return import.meta.env.VITE_MOBBI_DELIVERY_CONTINGENCIA_ATIVA==='1'&&contingenciaIntegradaHabilitada(tenant);
}
export function deliveryContingenciaSDK(tenant:string,uid:string){
 const app=getWebFirebaseApp(),auth=getAuth(app),u=auth.currentUser;
 if(!u||u.uid!==uid||!u.email)throw Error('Sessão alterada.');
 const identidade={uid,email:u.email.toLowerCase()};
 return criarDeliveryContingenciaSDK({db:getFirestore(app),doc,collection,query,where,limit,getDocFromServer,getDocsFromServer,runTransaction,identidade,tenant,uidResponsavel:import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID,conferirSessao:()=>{if(auth.currentUser?.uid!==uid||auth.currentUser?.email?.toLowerCase()!==identidade.email)throw Error('Sessão alterada.');}});
}
