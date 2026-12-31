/** Ferramenta pontual F12, importada manualmente; nenhum efeito ao importar. */
import {getAuth} from 'firebase/auth';
import {getDocsFromServer} from 'firebase/firestore';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {getWebFirestore} from '../../services/firebase-firestore';
import {endpointPedidos} from './pedidos.service';
import {construirConsultaFila} from './pedidosFila.query.mjs';
import {REFERENCIAS_3B} from './pedidosProjecao.model.mjs';
const tenant=import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT||'';
const uid=import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID||'';
function sessao(){
  if(!import.meta.env.DEV||!tenant||!uid||import.meta.env.VITE_MOBBI_PEDIDOS_CRIACAO_ATIVA!=='0'||import.meta.env.VITE_MOBBI_NUMERACAO_CAIXA_ATIVA!=='0')throw Error('Exclusivo do piloto DEV com criação/numeração OFF.');
  const u=getAuth(getWebFirebaseApp()).currentUser;
  if(!u||u.uid!==uid)throw Error('Entre como responsável do piloto.');
  return u;
}
async function inventariarIds(){
  sessao();const snap=await getDocsFromServer(construirConsultaFila(getWebFirestore(),tenant,'novo'));sessao();
  if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)throw Error('Inventário não confirmado no servidor.');
  const ids=snap.docs.filter(d=>Object.hasOwn(REFERENCIAS_3B,d.id.slice(-8).toUpperCase())).map(d=>d.id);
  if(snap.size!==4||ids.length!==4||new Set(ids.map(id=>id.slice(-8).toUpperCase())).size!==4)throw Error('Os quatro registros não estão inequivocamente na primeira página. PARE e envie o resultado; não varrer outras páginas.');
  return ids;
}
async function enviar(ids:string[],modo:'inventario'|'aplicar',confirmacao?:string){
  const u=sessao(),endpoint=endpointPedidos();if(!endpoint)throw Error('Worker não configurado.');
  const token=await u.getIdToken();sessao();
  const r=await fetch(`${endpoint}/v2/pedidos/recuperar-projecoes-3b`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({estabelecimentoId:tenant,ids,modo,...(modo==='aplicar'?{confirmacao}:{})}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)});
  const resposta=await r.json();if(!r.ok)throw Error(resposta.erro||'Operação não confirmada. Refaça inventário.');
  sessao();return resposta;
}
export async function inventario3B(){const r=await enviar(await inventariarIds(),'inventario');console.table(r.pedidos);console.log('Inventário 3B:',r);return r;}
export async function aplicar3B(inventario:{modo:string;confirmacao:string;pedidos:{id:string}[]}){
  if(inventario?.modo!=='inventario'||!Array.isArray(inventario.pedidos)||inventario.pedidos.length!==4||!/^[a-f0-9]{64}$/.test(inventario.confirmacao))throw Error('Forneça o inventário confirmado.');
  const ids=inventario.pedidos.map(p=>p.id),r=await enviar(ids,'aplicar',inventario.confirmacao);console.log('Aplicação 3B:',r);
  const depois=await enviar(ids,'inventario');console.table(depois.pedidos);console.log('Conferência 3B:',depois);
  if(depois.confirmacao!==inventario.confirmacao||depois.projecoesAusentesAntes!==0)throw Error('Conferência divergente. PARE; não habilite a fila.');
  return {antes:inventario,aplicacao:r,depois};
}
