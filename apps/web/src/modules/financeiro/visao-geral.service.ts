import {pagamentoDiretoCandidato} from './recebimento-direto.service';
import {transporteFinanceiroLocal} from './contingencia-financeira.service';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {cacheWeb,podeCacheWeb,CACHE_TTL} from '../../services/cache-sessao';
import {ambienteVisaoLocal,visaoGeralPiloto} from './visao-geral.local';
import {endpointPedidos} from '../pedidos/pedidos.service';
import type {PeriodoVisao,resumoVisaoGeral} from './visao-geral.model.mjs';
export type ResumoVisao=Omit<ReturnType<typeof resumoVisaoGeral>,'contas'|'alertas'>&{hoje:string;contas:{id:string;nome:string;valor:number}[];alertas:ReturnType<typeof resumoVisaoGeral>['alertas']|null;alertasVencimentos?:import('./vg-alertas.model.mjs').ResumoVencimentos};
export type PainelVisao=Record<PeriodoVisao,ResumoVisao>;
export function visaoGeralEmCache(tenant:string,uid:string):PainelVisao|null{
 if(pagamentoDiretoCandidato(tenant,uid))return null;
 if(!(ambienteVisaoLocal()&&tenant==='tenant-cap-ficticio'||visaoGeralPiloto(tenant))||!podeCacheWeb(tenant,uid,true))return null;
 return cacheWeb.anterior<PainelVisao>('visao-geral',[tenant,uid],true)??null;
}
export async function consultarVisaoGeral(tenant:string,uid:string,forcar=false):Promise<PainelVisao>{
 const auth=getAuth(getWebFirebaseApp()),local=ambienteVisaoLocal()&&tenant==='tenant-cap-ficticio';if(!(local||visaoGeralPiloto(tenant))||auth.currentUser?.uid!==uid||!navigator.onLine)throw Error('Sessão ou conexão indisponível.');
 if(pagamentoDiretoCandidato(tenant,uid)){const r=await transporteFinanceiroLocal('visao-geral',tenant,uid,{acao:'resumo',periodo:'todos'});if(r){const d=await r.json();if(!r.ok||auth.currentUser?.uid!==uid||!navigator.onLine)throw Error('Consulta indisponível.');return d as PainelVisao;}}
 const escopo=cacheWeb.estado();const dados=await cacheWeb.consultar('visao-geral',[tenant,uid],async()=>{
  const u=auth.currentUser;if(!u||u.uid!==uid)throw Error('Sessão alterada.');const token=await u.getIdToken();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
  const r=await transporteFinanceiroLocal('visao-geral',tenant,uid,{acao:'resumo',periodo:'todos'})??await fetch(local?'/v2/financeiro/visao-geral-local':`${endpointPedidos()}/v2/financeiro/visao-geral`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({acao:'resumo',estabelecimentoId:tenant,periodo:'todos'}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)});const d=await r.json();if(!r.ok)throw Object.assign(Error(d.erro??'Consulta indisponível.'),{status:r.status});return d as PainelVisao;
 },{ttl:CACHE_TTL.visaoGeral,permitido:podeCacheWeb(tenant,uid,true),forcar});
 if(!cacheWeb.valido(escopo)||auth.currentUser?.uid!==uid||!navigator.onLine)throw Error('Sessão alterada.');return dados;
}
