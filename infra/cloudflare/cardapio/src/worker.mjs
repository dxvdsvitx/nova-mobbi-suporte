import { excluirCategoriaVazia, validarPedido, Falha } from './operacao.mjs';
import { ROTA_COMANDOS, executarComandoCardapio } from './comandos.mjs';
const enc=new TextEncoder();
const b64=v=>btoa(String.fromCharCode(...v)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const json64=v=>b64(enc.encode(JSON.stringify(v)));
let cache;
async function googleToken(env){
  if(cache?.projeto===env.FIREBASE_PROJECT_ID && cache?.email===env.GOOGLE_CLIENT_EMAIL && cache.expira>Date.now()+60000)return cache.token;
  const now=Math.floor(Date.now()/1000);
  const aud='https://oauth2.googleapis.com/token';
  const assertion=json64({alg:'RS256',typ:'JWT'})+'.'+json64({iss:env.GOOGLE_CLIENT_EMAIL,scope:'https://www.googleapis.com/auth/datastore',aud,iat:now,exp:now+3500});
  const pem=env.GOOGLE_PRIVATE_KEY.replace(/\\n/g,'\n').replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'');
  const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const sig=b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(assertion))));
  const res=await fetch(aud,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:assertion+'.'+sig})});
  if(!res.ok)throw new Falha(503,'Autorização do servidor indisponível.');
  const token=await res.json();if(!token.access_token)throw new Falha(503,'Autorização do servidor indisponível.');
  cache={projeto:env.FIREBASE_PROJECT_ID,email:env.GOOGLE_CLIENT_EMAIL,token:token.access_token,expira:Date.now()+Math.min(Number(token.expires_in)||0,3500)*1000};
  return cache.token;
}
async function autenticar(request,env){
  const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9._-]+)$/)?.[1];
  if(!token || token.length>8192)throw new Falha(401,'Sessão inválida.');
  const res=await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})});
  if(!res.ok)throw new Falha(401,'Sessão expirada ou inválida.');
  const user=(await res.json()).users?.[0];
  // O token foi validado pelo Firebase. Conferir projeto, usuário e revogação.
  let claims;try{claims=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))));}catch{throw new Falha(401,'Sessão inválida.');}
  if(!user || user.disabled || !/^[A-Za-z0-9_-]{1,128}$/.test(user.localId) || typeof user.email!=='string' || claims.sub!==user.localId || typeof claims.email!=='string' || claims.email.toLowerCase()!==user.email.toLowerCase() || claims.aud!==env.FIREBASE_PROJECT_ID || claims.iss!==`https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}` || typeof claims.exp!=='number' || claims.exp<=Date.now()/1000 || typeof claims.auth_time!=='number' || claims.auth_time<Number(user.validSince||0))throw new Falha(401,'Sessão inválida ou revogada.');
  return {uid:user.localId,email:user.email.toLowerCase()};
}
function decodificarValor(v){
  if(Object.hasOwn(v,'stringValue'))return v.stringValue;
  if(Object.hasOwn(v,'integerValue'))return Number(v.integerValue);
  if(Object.hasOwn(v,'doubleValue'))return Number(v.doubleValue);
  if(Object.hasOwn(v,'booleanValue'))return v.booleanValue;
  if(Object.hasOwn(v,'nullValue'))return null;
  if(Object.hasOwn(v,'timestampValue'))return v.timestampValue;
  if(Object.hasOwn(v,'mapValue'))return decodificarCampos(v.mapValue?.fields||{});
  if(Object.hasOwn(v,'arrayValue'))return (v.arrayValue?.values||[]).map(decodificarValor);
  throw new Falha(503,'Leitura incompleta.');
}
function decodificarCampos(campos={}){return Object.fromEntries(Object.entries(campos).map(([k,v])=>[k,decodificarValor(v)]));}
// Origem alternativa é exclusivamente injeção do teste local, nunca da requisição HTTP.
export async function abrirTransacaoFirestore(projectId,token,apiOrigin='https://firestore.googleapis.com'){
  const root=`projects/${projectId}/databases/(default)/documents`,base=`${apiOrigin}/v1/${root}`;
  const post=async(path,body)=>{
    const r=await fetch(base+path,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(!r.ok)throw new Falha(r.status===409?409:503,'Operação não confirmada. Atualize a página e tente novamente.');
    return r.json();
  };
  const {transaction}=await post(':beginTransaction',{options:{readWrite:{}}});
  if(typeof transaction!=='string'||!transaction)throw new Falha(503,'Transação indisponível.');
  let encerrada=false;
  return {
    async ler(paths){
      const nomes=paths.map(p=>`${root}/${p}`),r=await post(':batchGet',{documents:nomes,transaction});
      if(!Array.isArray(r))throw new Falha(503,'Leitura incompleta.');
      return nomes.map(n=>{const row=r.find(v=>v.found?.name===n||v.missing===n);if(!row)throw new Falha(503,'Leitura incompleta.');return row.found?decodificarCampos(row.found.fields):null;});
    },
    async temItem(parent,id){
      const r=await post(`/${parent}:runQuery`,{transaction,structuredQuery:{select:{fields:[{fieldPath:'categoriaId'}]},from:[{collectionId:'cardapioItens'}],where:{fieldFilter:{field:{fieldPath:'categoriaId'},op:'EQUAL',value:{stringValue:id}}},limit:1}});
      // Não confundir resposta inválida, parcial ou sem readTime com consulta vazia.
      if(!Array.isArray(r)||!r.length||r.some(v=>!v.document&&!v.readTime||v.document&&(!v.document.name?.startsWith(`${root}/${parent}/cardapioItens/`)||v.document.fields?.categoriaId?.stringValue!==id)))throw new Falha(503,'Consulta de vínculos incompleta.');
      return r.some(v=>Boolean(v.document));
    },
    async excluir(path){await post(':commit',{transaction,writes:[{delete:`${root}/${path}`,currentDocument:{exists:true}}]});encerrada=true;},
    async gravar(writes){await post(':commit',{transaction,writes});encerrada=true;},
    raiz:root,
    async fechar(){if(!encerrada){try{await post(':rollback',{transaction});}catch{/* Não repetir exclusão automaticamente. */}}}
  };
}
export default {async fetch(request,env){
  const origin=request.headers.get('Origin')||'';
  const allowed=(env.WEB_ORIGINS||'').split(',').map(v=>v.trim()).includes(origin)&&Boolean(origin);
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin',...(allowed?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS'}:{})};
  const out=(status,data)=>new Response(JSON.stringify(data),{status,headers});
  if(!allowed)return out(403,{erro:'Origem não autorizada.'});
  const rota=new URL(request.url).pathname;
  if(rota!==ROTA_COMANDOS&&rota!=='/categorias/excluir')return out(404,{erro:'Rota inexistente.'});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return out(405,{erro:'Método não permitido.'});
  if(rota===ROTA_COMANDOS){
    if(!env.FIREBASE_PROJECT_ID||!env.FIREBASE_API_KEY||!env.GOOGLE_CLIENT_EMAIL||!env.GOOGLE_PRIVATE_KEY)return out(503,{erro:'Operação temporariamente indisponível.'});
    let tx;
    try{
      if(Number(request.headers.get('Content-Length')||0)>400000)throw new Falha(400,'Pedido inválido.');
      const raw=await request.text();if(raw.length>400000)throw new Falha(400,'Pedido inválido.');
      let corpo;try{corpo=JSON.parse(raw);}catch{throw new Falha(400,'Pedido inválido.');}
      const identidade=await autenticar(request,env);tx=await abrirTransacaoFirestore(env.FIREBASE_PROJECT_ID,await googleToken(env));
      return out(200,await executarComandoCardapio(tx,identidade,corpo));
    }catch(e){return out(e instanceof Falha?e.status:503,{erro:e instanceof Falha?e.message:'Operação não confirmada. Atualize a página e tente novamente.'});}
    finally{await tx?.fechar();}
  }
  if(env.EXCLUSAO_CATEGORIAS_ATIVA!=='1'||!env.FIREBASE_PROJECT_ID||!env.FIREBASE_API_KEY||!env.GOOGLE_CLIENT_EMAIL||!env.GOOGLE_PRIVATE_KEY)return out(503,{erro:'Exclusão de categorias ainda não habilitada.'});
  let tx;
  try{
    if(Number(request.headers.get('Content-Length')||0)>2048)throw new Falha(400,'Pedido inválido.');
    const raw=await request.text();if(raw.length>2048)throw new Falha(400,'Pedido inválido.');
    let pedido;try{pedido=validarPedido(JSON.parse(raw));}catch(e){throw e instanceof Falha?e:new Falha(400,'Pedido inválido.');}
    const identidade=await autenticar(request,env);tx=await abrirTransacaoFirestore(env.FIREBASE_PROJECT_ID,await googleToken(env));
    return out(200,await excluirCategoriaVazia(tx,identidade,pedido));
  }catch(e){return out(e instanceof Falha?e.status:503,{erro:e instanceof Falha?e.message:'Operação não confirmada. Atualize a página e tente novamente.'});}
  finally{await tx?.fechar();}
}};
