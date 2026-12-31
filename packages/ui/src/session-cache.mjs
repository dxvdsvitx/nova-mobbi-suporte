// Cache de dados, não de autorização. Somente memória, TTL absoluto, sem timers.
export function criarCacheSessao({agora=Date.now,maxEntradas=64,maxBytes=8*1024*1024}={}){
 let escopo=null,geracao=0,bytes=0;
 const dados=new Map(),pendentes=new Map(),versoes=new Map(),mutacoes=new Map(),metricas=new Map();
 const medir=(dominio,campo,valor=1)=>{const m=metricas.get(dominio)??{hits:0,consultas:0,unidas:0,erros:0,ms:0,invalidacoes:0};m[campo]+=valor;metricas.set(dominio,m);};
 const tocar=(k,e)=>{dados.delete(k);dados.set(k,e);};
 const remover=k=>{const e=dados.get(k);if(e){bytes-=e.bytes;dados.delete(k);}};
 const limpar=()=>{geracao++;dados.clear();pendentes.clear();versoes.clear();mutacoes.clear();bytes=0;};
 const definirEscopo=novo=>{if(novo!==escopo){limpar();escopo=novo;}};
 const invalidar=(...dominios)=>{for(const d of dominios){versoes.set(d,(versoes.get(d)??0)+1);medir(d,'invalidacoes');for(const [k,e] of dados)if(e.dominio===d)remover(k);for(const [k,e] of pendentes)if(e.dominio===d)pendentes.delete(k);}};
 const versao=d=>versoes.get(d)??0;
 const chave=(d,k)=>JSON.stringify([escopo,d,k]);
 const estado=()=>({escopo,geracao});
 const valido=(s)=>s.escopo===escopo&&s.geracao===geracao;
 const negacao=e=>e?.status===401||e?.status===403||['permission-denied','unauthenticated'].includes(e?.code);
 function anterior(d,k,contar=false){const e=dados.get(chave(d,k));if(escopo&&e&&e.expira>agora()&&!mutacoes.get(d)){if(contar)medir(d,'hits');tocar(chave(d,k),e);return e.valor;}return undefined;}
 function guardar(d,k,valor,ttl){if(!escopo||mutacoes.get(d)||ttl<=0)return;for(const [id,e] of dados)if(e.expira<=agora())remover(id);let tamanho;try{const medido=valor&&typeof valor==='object'&&!Array.isArray(valor)?{...valor,...('proximo' in valor?{proximo:valor.proximo?.id??null}:{}),...('proximoCursor' in valor?{proximoCursor:valor.proximoCursor?.id??null}:{})}:valor;tamanho=JSON.stringify(medido)?.length*2||0;}catch{return;}if(tamanho>maxBytes)return;const id=chave(d,k);remover(id);dados.set(id,{dominio:d,valor,expira:agora()+ttl,bytes:tamanho});bytes+=tamanho;while(dados.size>maxEntradas||bytes>maxBytes)remover(dados.keys().next().value);}
 async function consultar(d,k,carregar,{ttl=0,forcar=false,permitido=true}={}){
  const s=estado(),v=versao(d),id=chave(d,k),usar=Boolean(escopo&&permitido&&ttl>0&&!mutacoes.get(d));
  if(usar&&!forcar){const e=dados.get(id);if(e&&e.expira>agora()){medir(d,'hits');tocar(id,e);return e.valor;}remover(id);const p=pendentes.get(id);if(p){medir(d,'unidas');return p.promessa;}}
  if(usar&&forcar){remover(id);pendentes.delete(id);}
  medir(d,'consultas');const inicio=agora();let promessa;
  promessa=Promise.resolve().then(carregar).then(valor=>{
   if(usar&&(!valido(s)||versao(d)!==v))throw Error('Consulta substituída. Atualize os dados.');
   if(usar&&pendentes.get(id)?.promessa===promessa&&!mutacoes.get(d))guardar(d,k,valor,ttl);
   return valor;
  }).catch(e=>{medir(d,'erros');if(valido(s)&&negacao(e))limpar();if(usar&&pendentes.get(id)?.promessa===promessa)remover(id);throw e;}).finally(()=>{medir(d,'ms',Math.max(0,agora()-inicio));if(pendentes.get(id)?.promessa===promessa)pendentes.delete(id);});
  if(usar)pendentes.set(id,{dominio:d,promessa});return promessa;
 }
 async function alterar(dominios,operar){const s=estado();invalidar(...dominios);for(const d of dominios)mutacoes.set(d,(mutacoes.get(d)??0)+1);try{return await operar();}catch(e){if(valido(s)&&negacao(e))limpar();throw e;}finally{if(valido(s)){invalidar(...dominios);for(const d of dominios){const n=(mutacoes.get(d)??1)-1;if(n>0)mutacoes.set(d,n);else mutacoes.delete(d);}}}}
 return {definirEscopo,limpar,invalidar,consultar,alterar,anterior,guardar,estado,valido,metricas:()=>Array.from(metricas,([dominio,m])=>({dominio,...m,mediaMs:m.consultas?Math.round(m.ms/m.consultas):0})),zerarMetricas:()=>metricas.clear()};
}
