import {doc,getDocFromServer,setDoc,serverTimestamp} from 'firebase/firestore';
import {getWebFirestore} from '../../services/firebase-firestore';
import {validarOcultas,type AcaoPreferencia} from './preferenciasOperacionais.model.mjs';
const ref=(id:string,uid:string)=>doc(getWebFirestore(),'estabelecimentos',id,'preferenciasOperacionais',uid);
export const preferenciasAtivas=()=>import.meta.env.VITE_MOBBI_PREFERENCIAS_OPERACIONAIS_ATIVAS==='1';
export async function consultarPreferencias(id:string,uid:string):Promise<AcaoPreferencia[]>{
 const snap=await getDocFromServer(ref(id,uid));return snap.exists()?validarOcultas(snap.data().ocultas):[];
}
export async function salvarPreferencias(id:string,uid:string,ocultas:AcaoPreferencia[]){
 await setDoc(ref(id,uid),{ocultas:validarOcultas(ocultas),atualizadoEm:serverTimestamp()});
}
