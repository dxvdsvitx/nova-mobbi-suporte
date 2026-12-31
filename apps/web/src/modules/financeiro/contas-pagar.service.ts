import {transporteFinanceiroLocal} from './contingencia-financeira.service';
import {comandoFinanceiro,TIPOS_FINANCEIRO,financeiroFundacaoAtiva} from './financeiro-comandos.service';
import {cacheWeb,CACHE_TTL,podeCacheWeb,alterarCacheWeb,medirHttpWeb} from '../../services/cache-sessao';
import {getAuth} from 'firebase/auth';
import {endpointPedidos} from '../pedidos/pedidos.service';
import {getWebFirebaseApp,capLocal} from '../../services/firebase-auth';
import type {BaseCadastros} from './cadastros.model.mjs';
import type {Obrigacao,BaixaEntrada} from './contas-pagar.model.mjs';
import {mesclarConsultaPagar,juntarPaginasPagar} from './contas-pagar-consulta.mjs';
export type ConsultaPagar={registros:Obrigacao[];revisoes:Record<string,number>;series:Record<string,number>;base:BaseCadastros;hoje:string;padrao:boolean;versao:string|null};
export type CursorPagar={origem:string;numero:number;versao:string;delta?:string};
export type PaginaPagar=ConsultaPagar&{delta?:string;continuacao?:CursorPagar};
export type RespostaPagar=PaginaPagar|{inalterado:true;versao:string};
export type EscopoPagar={tipo:'geral'|'cadastros'}|{tipo:'serie'|'beneficiario';id:string};
// A versão anterior também usa a memória limitada e escopada. Só pode ser
// reaproveitada como delta depois que o Worker confirmar a revisão.
// Ativação explícita: laboratório isolado ou projeto e estabelecimento piloto autorizados.
export function contasPagarLocal(tenant:string){return import.meta.env.VITE_MOBBI_FINANCEIRO_PAGAR_ATIVO==='1'&&tenant===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT&&Boolean(endpointPedidos())&&(capLocal?window.location.origin==='http://127.0.0.1:5173':import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID==='gestao-mobbi-v2'&&tenant==='0MDFf7OZb2iDZSBPABP5'&&import.meta.env.VITE_MOBBI_FINANCEIRO_PAGAR_PERMISSOES_ATIVAS==='1'&&window.isSecureContext);}
export function baixaParaBackend(b:BaixaEntrada){const {id:_,...dados}=b;return dados;}
export class FalhaPagar extends Error{constructor(public status:number,mensagem:string,public codigo:string){super(mensagem);}}
export async function chamarPagar<T>(tenant:string,uid:string,entrada:object):Promise<T>{
 if(!contasPagarLocal(tenant))throw Error('Persistência de Contas a pagar indisponível.');
 const auth=getAuth(getWebFirebaseApp()),u=auth.currentUser;if(!u||u.uid!==uid)throw Error('Sessão alterada.');
 const operar=async()=>{
 if(financeiroFundacaoAtiva()&&!['listar','consultar'].includes(String((entrada as {acao?:string}).acao??'')))return comandoFinanceiro(tenant,TIPOS_FINANCEIRO.CAP,{...entrada,estabelecimentoId:tenant}) as Promise<T>;
 const token=await u.getIdToken();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
 const r=await transporteFinanceiroLocal('contas-a-pagar',tenant,uid,entrada)??await medirHttpWeb('CAP/'+String((entrada as {acao?:string}).acao??'desconhecida'),()=>fetch(`${endpointPedidos()}/v2/financeiro/contas-a-pagar`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({...entrada,estabelecimentoId:tenant}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)}));
 const d=await r.json();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');if(!r.ok)throw new FalhaPagar(r.status,typeof d.erro==='string'?d.erro:'Operação não confirmada. Atualize a consulta.',typeof d.codigo==='string'?d.codigo:'');return d as T;
 };
 const acao=(entrada as {acao?:string}).acao;
 if(acao==='listar'||acao==='consultar')return operar();
 // Inclusive recuperação e falha incerta: não conservar resultado financeiro anterior.
 return alterarCacheWeb(['pagar','pagar-detalhe','cadastros','cem'],operar);
}
export function pagarEmCache(tenant:string,uid:string,escopo:EscopoPagar):ConsultaPagar|null{
 if(!contasPagarLocal(tenant)||!podeCacheWeb(tenant,uid,true))return null;
 if(escopo.tipo==='cadastros'){const geral=cacheWeb.anterior<ConsultaPagar>('pagar',JSON.stringify([sessaoPagarLocal(),tenant,uid,{tipo:'geral'}]),true);if(geral)return {...geral,registros:[],revisoes:{},series:{},versao:null};}
 return cacheWeb.anterior<ConsultaPagar>('pagar',JSON.stringify([sessaoPagarLocal(),tenant,uid,escopo]),true)??null;
}
export async function listarPagar(tenant:string,uid:string,escopo:EscopoPagar={tipo:'geral'},vigente:()=>boolean=()=>true,forcar=false){
 if(!contasPagarLocal(tenant)||getAuth(getWebFirebaseApp()).currentUser?.uid!==uid)throw Error('Sessão alterada.');
 const permitido=podeCacheWeb(tenant,uid,true),candidato=permitido,g=cacheWeb.estado().geracao;
 if(forcar)cacheWeb.invalidar('pagar','pagar-detalhe','cem');
 const k=JSON.stringify([sessaoPagarLocal(),tenant,uid,escopo]);
 // O escopo geral já contém a projeção mínima de cadastros autorizada pelo CAP.
 // Não misturar esta projeção com o cadastro completo (permissões diferentes).
 if(permitido&&!forcar&&escopo.tipo==='cadastros'){
  const geral=cacheWeb.anterior<ConsultaPagar>('pagar',JSON.stringify([sessaoPagarLocal(),tenant,uid,{tipo:'geral'}]),true);
  if(geral&&vigente())return {...geral,registros:[],revisoes:{},series:{},versao:null};
 }
 const atual=await cacheWeb.consultar('pagar',k,async()=>{
 const anterior=candidato?cacheWeb.anterior<ConsultaPagar>('pagar-versao',k):undefined;
 try{
 const buscar=async(continuacao?:CursorPagar,usarVersao=true)=>{if(candidato&&cacheWeb.estado().geracao!==g)throw Error('Consulta substituída.');return chamarPagar<RespostaPagar>(tenant,uid,{acao:'listar',escopo,...(continuacao?{continuacao}:usarVersao&&anterior?.versao?{seVersao:anterior.versao}:{})});};
 let r:RespostaPagar;
 try{r=await juntarPaginasPagar(await buscar(),c=>buscar(c));}
 catch(e){if(!(e instanceof FalhaPagar)||e.codigo!=='consulta_alterada')throw e;r=await juntarPaginasPagar(await buscar(undefined,false),c=>buscar(c));}
 if(candidato&&cacheWeb.estado().geracao!==g)throw Error('Consulta substituída.');
 if('inalterado' in r){if(!anterior||r.versao!==anterior.versao)throw Error('Versão de consulta inválida.');if(candidato)cacheWeb.guardar('pagar-versao',k,anterior,180_000);return anterior;}
 const atual=r.delta?mesclarConsultaPagar(anterior,r):r;
 if(candidato)cacheWeb.guardar('pagar-versao',k,atual,180_000);
 return atual;
 }catch(e){if(candidato)cacheWeb.invalidar('pagar-versao');throw e;}
 },{ttl:CACHE_TTL.pagar,forcar,permitido});
 if(!vigente())throw Error('Consulta substituída.');return atual;
}
export function consultarDetalhePagar<T>(tenant:string,uid:string,entrada:{acao:'consultar';origem:string;numero:number},versao:string|null){
 if(!contasPagarLocal(tenant)||getAuth(getWebFirebaseApp()).currentUser?.uid!==uid)throw Error('Sessão alterada.');
 return cacheWeb.consultar('pagar-detalhe',[tenant,uid,entrada.origem,entrada.numero,versao],()=>chamarPagar<T>(tenant,uid,entrada),{ttl:CACHE_TTL.detalhe,permitido:podeCacheWeb(tenant,uid,true)});
}
export function sessaoPagarLocal(){return capLocal?String(import.meta.env.VITE_MOBBI_CAP_SESSAO??''):'gestao-mobbi-v2';}

export function storagePagarLocal(tenant:string){if(!contasPagarLocal(tenant)||!sessaoPagarLocal())throw Error('Recuperação indisponível para este acesso.');return window.localStorage;}
