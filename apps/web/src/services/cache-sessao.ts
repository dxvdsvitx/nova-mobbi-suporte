import {criarCacheSessao} from '@mobbi/ui/session-cache';
import {dominiosAfetadosWeb} from './cache-financeiro.model.mjs';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp} from './firebase-auth';
export const cacheWeb=criarCacheSessao();
export const CACHE_TTL={configuracoes:300_000,fretes:300_000,cardapio:300_000,equipe:300_000,cadastros:300_000,pagar:300_000,detalhe:300_000,car:300_000,visaoGeral:300_000,cem:300_000,conciliacao:300_000,delivery:300_000} as const;
let identidade:{uid:string;tenant:string;papel:string;autorizacao:string}|null=null;
let modo:{ativa:boolean;versao:number}|null=null;
let modoIdentidade:string|null=null;
const chaveIdentidade=(uid:string,tenant:string)=>JSON.stringify([uid,tenant]);
export function observarModoFinanceiro(fn:()=>void){window.addEventListener('mobbi:modo-financeiro',fn);return()=>window.removeEventListener('mobbi:modo-financeiro',fn);}
export function chaveModoFinanceiro(uid:string,tenant:string){return identidade?.uid===uid&&identidade.tenant===tenant&&modo&&modoIdentidade===chaveIdentidade(uid,tenant)?`${modo.versao}:${modo.ativa}`:null;}
function aplicar(){const antes=cacheWeb.estado();cacheWeb.definirEscopo(identidade?JSON.stringify([import.meta.env.MODE,import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID,location.origin,identidade.uid,identidade.tenant,identidade.papel,identidade.autorizacao,modo?.ativa??null,modo?.versao??null]):null);if(!cacheWeb.valido(antes)){window.dispatchEvent(new Event('mobbi:invalidar-visao-geral'));window.dispatchEvent(new Event('mobbi:invalidar-car'));}window.dispatchEvent(new Event('mobbi:modo-financeiro'));}
export function definirCacheWeb(novo:typeof identidade){if(novo&&modoIdentidade!==chaveIdentidade(novo.uid,novo.tenant))modo=null;identidade=novo;aplicar();}
export function definirModoCacheWeb(novo:typeof modo,uid?:string,tenant?:string){modo=novo;modoIdentidade=novo&&uid&&tenant?chaveIdentidade(uid,tenant):null;aplicar();}
export function limparCacheWeb(){identidade=null;modo=null;modoIdentidade=null;cacheWeb.definirEscopo(null);window.dispatchEvent(new Event('mobbi:modo-financeiro'));}
export function podeCacheWeb(tenant:string,uid?:string,financeiro=false){if(!identidade||!navigator.onLine)return false;const u=getAuth(getWebFirebaseApp()).currentUser;return Boolean(u?.uid===identidade.uid&&tenant===identidade.tenant&&(!uid||uid===u.uid)&&(!financeiro||identidade.papel==='responsavel'&&modo!==null&&modoIdentidade===chaveIdentidade(identidade.uid,tenant)));}
// Mensagens entre abas não carregam dados financeiros: apenas invalidam a memória local.
const canal=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('mobbi-cache-invalida-v1'):null;
canal?.addEventListener('message',e=>{if(e.data?.tenant===identidade?.tenant&&Array.isArray(e.data?.dominios)){cacheWeb.invalidar(...e.data.dominios.filter((x:unknown):x is string=>typeof x==='string'&&['cardapio-categorias','cardapio-itens','cardapio-grupos','equipe','cadastros','pagar','pagar-detalhe','pagar-versao','cem','conciliacao','visao-geral','car','configuracoes','delivery-fretes','delivery-entregas'].includes(x)));if(e.data.dominios.includes('visao-geral'))window.dispatchEvent(new Event('mobbi:invalidar-visao-geral'));if(e.data.dominios.includes('car'))window.dispatchEvent(new Event('mobbi:invalidar-car'));}});
export function invalidarCacheWebConfirmado(tenant:string,uid:string,escopo:ReturnType<typeof cacheWeb.estado>,dominios:string[]){
 if(identidade?.tenant!==tenant||identidade.uid!==uid||!cacheWeb.valido(escopo))return;
 const afetados=dominiosAfetadosWeb(dominios);
 cacheWeb.invalidar(...afetados);
 canal?.postMessage({tenant,dominios:afetados});
 if(afetados.includes('visao-geral'))window.dispatchEvent(new Event('mobbi:invalidar-visao-geral'));
 if(afetados.includes('car'))window.dispatchEvent(new Event('mobbi:invalidar-car'));
}
export async function alterarCacheWeb<T>(dominios:string[],operar:()=>Promise<T>){const tenant=identidade?.tenant;dominios=dominiosAfetadosWeb(dominios);try{return await cacheWeb.alterar(dominios,operar);}finally{if(tenant)canal?.postMessage({tenant,dominios});if(dominios.includes('visao-geral'))window.dispatchEvent(new Event('mobbi:invalidar-visao-geral'));if(dominios.includes('car'))window.dispatchEvent(new Event('mobbi:invalidar-car'));}}
window.addEventListener('offline',()=>{definirModoCacheWeb(null);cacheWeb.limpar();});
window.addEventListener('pagehide',()=>cacheWeb.limpar());

export function diagnosticoCacheWeb(){return cacheWeb.metricas();}
export function zerarDiagnosticoCacheWeb(){cacheWeb.zerarMetricas();}

// Duração até os cabeçalhos HTTP; o tempo total da consulta fica nas métricas de cache.
// Não coletar URL, corpo, token, usuário ou dados de negócio.
type MedidaHttp={envios:number;falhasHttp:number;falhasRede:number;ms:number};
const rede=new Map<string,MedidaHttp>();
export async function medirHttpWeb(chave:string,enviar:()=>Promise<Response>){
 const segura=/^(CAP|Cadastros|CEM)\/[a-z-]{1,32}$/.test(chave)?chave:'outra';
 const m=rede.get(segura)??{envios:0,falhasHttp:0,falhasRede:0,ms:0};rede.set(segura,m);m.envios++;const inicio=performance.now();
 try{const r=await enviar();if(!r.ok)m.falhasHttp++;return r;}catch(e){m.falhasRede++;throw e;}finally{m.ms+=performance.now()-inicio;}
}
export function diagnosticoHttpWeb(){return [...rede].map(([operacao,m])=>({operacao,envios:m.envios,falhasHttp:m.falhasHttp,falhasRede:m.falhasRede,mediaMs:Math.round(m.ms/m.envios)}));}
export function zerarDiagnosticoHttpWeb(){rede.clear();}
