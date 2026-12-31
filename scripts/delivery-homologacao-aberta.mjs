/** Ponte exclusivamente para o Vite do laboratório Delivery. Nenhuma execução
 * de seed, criação de Auth, recarga de Rules, troca de sessão ou deploy.
 * O Vite recompila este módulo e suas dependências ao recarregar a config. */
import {resolve} from 'node:path';
import {criarManipuladorPedidos} from '../infra/cloudflare/pedidos/src/worker.mjs';
import {FalhaPedido} from '../infra/cloudflare/pedidos/src/operacao.mjs';
import {abrirTransacaoPedidos} from '../infra/cloudflare/pedidos/src/firestore-rest.mjs';
export const PROJETO='demo-mobbi-contas-pagar',TENANT='tenant-cap-ficticio',DONO='dono-cap-local';
export const WEB='http://127.0.0.1:5173',AUTH='http://127.0.0.1:9199',DB='http://127.0.0.1:8189';
export const ROTA_SONDA='/__mobbi_delivery_homologacao_aberta',VERSAO_PONTE='2026-12-18-integracao-frete-3';
const rotas=new Set(['/v2/delivery','/v2/configuracoes','/v2/pedidos/impressao','/v2/pedidos/criar']);
export const enderecoAnterior=Object.freeze({logradouro:'Praça da Revolução',numero:'100',bairro:'Centro',cidade:'Rio Branco',uf:'AC',cep:'69900000',complemento:''});
export const enderecoCorrigido=Object.freeze({...enderecoAnterior,logradouro:'Avenida Epaminondas Jácome',numero:'1398',bairro:'Cadeia Velha',cep:'69905232'});
const igual=(a,b)=>!!a&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>a[k]===b[k]);
export function decisaoEndereco(endereco){return igual(endereco,enderecoCorrigido)?'atual':igual(endereco,enderecoAnterior)?'corrigir':'preservar';}
export function ambientePonteDelivery({command,mode},env=process.env){
 return command==='serve'&&mode==='mobbi-cap-local'&&env.MOBBI_DELIVERY_LOCAL==='1'&&env.MOBBI_CAR_LOCAL==='1'&&env.MOBBI_CEM_LOCAL==='1'&&env.GCLOUD_PROJECT===PROJETO&&(!env.GOOGLE_CLOUD_PROJECT||env.GOOGLE_CLOUD_PROJECT===PROJETO)&&env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:8189'&&env.FIREBASE_AUTH_EMULATOR_HOST==='127.0.0.1:9199'&&env.VITE_MOBBI_FIREBASE_PROJECT_ID===PROJETO&&env.VITE_MOBBI_CONFIGURACOES_ATIVAS==='1'&&env.VITE_MOBBI_DELIVERY_ATIVO==='1'&&!!env.VITE_MOBBI_CAP_SESSAO&&!!env.MOBBI_CAP_ENV_DIR;
}
export function fetchEmulator(url,options={},fetcher=fetch){
 const u=new URL(url);
 if(![AUTH,DB].includes(u.origin)||u.username||u.password)throw Error('Destino externo bloqueado.');
 return fetcher(u.href,{...options,redirect:'error',signal:options.signal??AbortSignal.timeout(30000)});
}
export function incluirViaCep(csp){
 if(typeof csp!=='string')throw Error('CSP do laboratório ausente.');
 const partes=csp.split(';'),i=partes.findIndex(s=>/^\s*connect-src\s/.test(s));
 if(i<0||![AUTH,DB,'https://nominatim.openstreetmap.org','https://overpass-api.de'].every(x=>partes[i].trim().split(/\s+/).includes(x)))throw Error('CSP do laboratório inesperada.');
 for(const permitido of ['https://viacep.com.br','https://overpass.private.coffee','https://maps.mail.ru/osm/tools/overpass/api/interpreter'])if(!partes[i].trim().split(/\s+/).includes(permitido))partes[i]+=' '+permitido;
 return partes.join(';');
}
const envWorker={
 CONFIGURACOES_ATIVAS:'1',PEDIDOS_IMPRESSAO_DETALHES_ATIVA:'1',DELIVERY_ATIVO:'1',DELIVERY_FRETE_PEDIDO_ATIVO:'1',
 FINANCEIRO_RECEBIMENTOS_ATIVO:'1',CAIXA_FECHAMENTO_ATIVO:'1',FINANCEIRO_CEM_ATIVO:'1',
 FIREBASE_PROJECT_ID:PROJETO,FIREBASE_API_KEY:'ficticia',GOOGLE_CLIENT_EMAIL:'local',GOOGLE_PRIVATE_KEY:'local',WEB_ORIGINS:WEB,
 PILOTO_PEDIDOS_TENANT:TENANT,PILOTO_PEDIDOS_UID:DONO,FINANCEIRO_PAGAR_ATIVO:'1',FINANCEIRO_CADASTROS_ATIVO:'1',
 CRIACAO_PEDIDOS_ATIVA:'1',NUMERACAO_CAIXA_ATIVA:'1',CAIXA_3H1_ATIVA:'0',PEDIDOS_CICLO_3H2_ATIVO:'1',
 PEDIDOS_TRANSICOES_3CD_ATIVAS:'1',PEDIDOS_PROJECAO_3B_ATIVA:'0',PEDIDOS_CONTINGENCIA_3G_ATIVA:'0',PEDIDOS_CONTADORES_3F_ATIVOS:'1',
};
function handlerLocal(fetcher){
 const local=(url,options)=>fetchEmulator(url,options,fetcher);
 async function autenticar(req){
  try{
   const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9._-]+)$/)?.[1];
   if(!token||token.length>8192)throw Error();
   const [h,p,s]=token.split('.'),head=JSON.parse(Buffer.from(h,'base64url')),claims=JSON.parse(Buffer.from(p,'base64url'));
   if(head.alg!=='none'||s!==''||claims.aud!==PROJETO||claims.iss!==`https://securetoken.google.com/${PROJETO}`||!Number.isFinite(claims.exp)||claims.exp<=Date.now()/1000)throw Error();
   const r=await local(AUTH+'/identitytoolkit.googleapis.com/v1/accounts:lookup?key=cap-local-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})});
   if(!r.ok)throw Error();const u=(await r.json()).users?.[0];
   if(!u||u.disabled||!u.email||u.localId!==claims.sub||u.email!==claims.email||!Number.isFinite(claims.auth_time)||claims.auth_time<Number(u.validSince||0))throw Error();
   return {uid:u.localId,email:u.email.toLowerCase()};
  }catch{throw new FalhaPedido(401,'Sessão local inválida.','sem_sessao');}
 }
 return criarManipuladorPedidos({autenticar,googleToken:async()=> 'owner',abrirTransacao:(p,t,o)=>{
  if(p!==PROJETO||t!=='owner')throw Error('Projeto local inválido.');
  return abrirTransacaoPedidos(p,t,{...o,cemIndexado:true,carLaboratorio:true,carPedidosLaboratorio:true,origin:DB,fetcher:local});
 }});
}
export function middlewareDeliveryRecarregavel({fetcher=fetch}={}){
 const handler=handlerLocal(fetcher);
 return async(req,res,next)=>{
  if(req.url!==ROTA_SONDA&&!rotas.has(req.url))return next();
  const responder=(status,d)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(d));};
  if(req.headers.host!=='127.0.0.1:5173'||!['127.0.0.1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return responder(403,{erro:'Acesso local obrigatório.'});
  if(req.url===ROTA_SONDA){
   if(req.method!=='GET'||req.headers.origin&&req.headers.origin!==WEB)return responder(403,{erro:'Sonda local.'});
   return responder(200,{ok:true,projeto:PROJETO,tenant:TENANT,versao:VERSAO_PONTE});
  }
  try{
   const chunks=[];let n=0;
   for await(const chunk of req){n+=chunk.length;if(n>32768)return responder(400,{erro:'Pedido excede tamanho permitido.'});chunks.push(chunk);}
   const h=new Headers();for(const [k,v] of Object.entries(req.headers))if(typeof v==='string')h.set(k,v);
   const method=req.method||'GET',request=new Request(WEB+req.url,{method,headers:h,...(['GET','HEAD'].includes(method)?{}:{body:Buffer.concat(chunks)})});
   const r=await handler(request,envWorker);
   res.statusCode=r.status;r.headers.forEach((v,k)=>res.setHeader(k,v));res.end(Buffer.from(await r.arrayBuffer()));
  }catch{return responder(503,{erro:'Backend local indisponível.'});}
 };
}
export function pluginDeliveryRecarregavel(env=process.env){
 let ativo=false;
 return {name:'mobbi-delivery-homologacao-recarregavel',enforce:/** @type {'pre'} */('pre'),
  configResolved(config){
   ativo=false;
   if(!ambientePonteDelivery(config,env))return;
   const {server}=config,raiz=resolve(config.root,'../..');
   if(server.host!=='127.0.0.1'||server.port!==5173||!server.strictPort||!resolve(env.MOBBI_CAP_ENV_DIR).startsWith(resolve(raiz,'.mobbi-cap-'))||resolve(config.envDir)!==resolve(env.MOBBI_CAP_ENV_DIR))throw Error('Configuração local Delivery inválida.');
   const headers=server.headers??{},chave=Object.keys(headers).find(k=>k.toLowerCase()==='content-security-policy');
   if(!chave)throw Error('CSP local do Vite ausente.');
   headers[chave]=incluirViaCep(headers[chave]);server.headers=headers;
   ativo=true;
  },
  configureServer(server){if(ativo)server.middlewares.use(middlewareDeliveryRecarregavel());}
 };
}
