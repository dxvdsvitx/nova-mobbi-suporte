import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {endpointPedidos} from '../pedidos/pedidos.service';
import type {TentativaCaixa,ComprovanteCaixa} from './caixa.model.mjs';
export async function abrirCaixaIntegrado3H1(tenant:string,uid:string,tentativa:TentativaCaixa,conferir:()=>void):Promise<ComprovanteCaixa>{
 conferir();const endpoint=endpointPedidos(),u=getAuth(getWebFirebaseApp()).currentUser;
 if(!endpoint||!u||u.uid!==uid||!import.meta.env.DEV||import.meta.env.VITE_MOBBI_CAIXA_3H1_ATIVA!=='1')throw Error('Abertura integrada indisponível.');
 const token=await u.getIdToken();conferir();
 const r=await fetch(`${endpoint}/v2/caixa/abrir-3h1`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({estabelecimentoId:tenant,...tentativa}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)});
 const d=await r.json();conferir();if(!r.ok)throw Object.assign(Error(d.erro||'Abertura não confirmada.'),{codigo:d.codigo});
 if(d.sessaoId!==tentativa.sessaoId||d.situacao!=='aberto'||d.versao!==tentativa.versaoEsperada+1||typeof d.repetido!=='boolean'||!Array.isArray(d.pedidos)||d.pedidos.length!==4)throw Error('Abertura não confirmada.');
 return d;
}
