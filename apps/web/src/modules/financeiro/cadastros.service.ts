import {transporteFinanceiroLocal} from './contingencia-financeira.service';
import {comandoFinanceiro,TIPOS_FINANCEIRO,financeiroFundacaoAtiva} from './financeiro-comandos.service';
import {cacheWeb,CACHE_TTL,podeCacheWeb,alterarCacheWeb,medirHttpWeb} from '../../services/cache-sessao';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {endpointPedidos} from '../pedidos/pedidos.service';
import {novoRascunho,type BaseCadastros,type Rascunho} from './cadastros.model.mjs';
import type {SecaoCadastro} from './financeiro.routes.mjs';
export type RevisoesCadastros=Record<SecaoCadastro,number>;
export type ResultadoCadastros={base:BaseCadastros;revisoes:RevisoesCadastros;repetida?:boolean};
export function cadastrosAtivos(tenant:string){return import.meta.env.VITE_MOBBI_FINANCEIRO_CADASTROS_ATIVO==='1'&&tenant===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT&&Boolean(endpointPedidos());}
export type AcaoCadastro={acao:'criar'|'editar'|'status'|'excluir';secao:SecaoCadastro;id:string;revisao:number;operacaoId:string;draft?:Rascunho};
export class FalhaCadastro extends Error{constructor(public status:number,mensagem:string,public codigo:string){super(mensagem);}}
export function cadastrosEmCache(tenant:string,uid:string):ResultadoCadastros|null{return cadastrosAtivos(tenant)&&podeCacheWeb(tenant,uid,true)?cacheWeb.anterior<ResultadoCadastros>('cadastros',[tenant,uid],true)??null:null;}
export async function chamarCadastros(tenant:string,uid:string,entrada:{acao:'listar'}|AcaoCadastro,forcar=false):Promise<ResultadoCadastros>{
 if(!cadastrosAtivos(tenant))throw Error('Cadastros reais ainda não habilitados.');
 const auth=getAuth(getWebFirebaseApp()),u=auth.currentUser;if(!u||u.uid!==uid)throw Error('Sessão alterada.');
 const operar=async()=>{
 if(financeiroFundacaoAtiva()&&entrada.acao!=='listar')return comandoFinanceiro(tenant,TIPOS_FINANCEIRO.CADASTROS,{...entrada,estabelecimentoId:tenant}) as Promise<ResultadoCadastros>;
 const token=await u.getIdToken();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
 const corpo='draft' in entrada&&entrada.draft?{...entrada,draft:Object.fromEntries(Object.keys(novoRascunho(entrada.secao)).map(k=>[k,entrada.draft![k as keyof Rascunho]]))}:entrada;
 const r=await transporteFinanceiroLocal('cadastros',tenant,uid,corpo)??await medirHttpWeb('Cadastros/'+String((entrada as {acao?:string}).acao??'desconhecida'),()=>fetch(`${endpointPedidos()}/v2/financeiro/cadastros`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({...corpo,estabelecimentoId:tenant}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)}));
 const d=await r.json();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');if(!r.ok)throw new FalhaCadastro(r.status,typeof d.erro==='string'?d.erro:'Operação não confirmada. Atualize a consulta.',typeof d.codigo==='string'?d.codigo:'');return d as ResultadoCadastros;
 };
 const permitido=podeCacheWeb(tenant,uid,true);
 if(entrada.acao==='listar'){if(forcar)cacheWeb.invalidar('pagar','pagar-detalhe','cem');return cacheWeb.consultar('cadastros',[tenant,uid],operar,{ttl:CACHE_TTL.cadastros,forcar,permitido});}
 return alterarCacheWeb(['cadastros','pagar','pagar-detalhe','cem','car','recebimentos','conciliacao','visao-geral'],operar);
}
