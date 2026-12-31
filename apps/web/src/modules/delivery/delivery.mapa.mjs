import {normalizarDelivery,sugerirFrete,validarConfig} from './delivery.model.mjs';
import {CATALOGO_RIO_BRANCO} from './catalogos/rio-branco.mjs';
import {normalizarEndereco,formatarEndereco,validarEndereco,validarLocalizacao} from '../configuracoes/configuracoes.model.mjs';
/** Reaproveita a estratégia geográfica V1: pontos/centros OSM + raio geodésico.
 * Sem busca em segundo plano, sem envio de endereço de consumidores, sem fallback fictício. */
const rad=n=>n*Math.PI/180;
export function distanciaGeografica(a,b){
 const dlat=rad(b.lat-a.lat),dlon=rad(b.lon-a.lon),v=Math.sin(dlat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dlon/2)**2;
 return 6371.0088*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,v))));
}
const ponto=p=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180;
// Primeiro valida a geometria e deduplica; preços são calculados apenas sobre os candidatos finais.
function candidatoGeografico(config,origem,e,existentes,novos){
 const nome=typeof e?.tags?.name==='string'?e.tags.name.trim():'',p=e?.type==='node'?e:e?.center;
 if(nome.length<2||nome.length>80||!ponto(p)||!['suburb','quarter','neighbourhood','borough'].includes(e.tags?.place)||!['node','way','relation'].includes(e.type)||!Number.isSafeInteger(e.id))return false;
 const d=distanciaGeografica(origem,p),chave=normalizarDelivery(nome),id='osm-'+e.type+'-'+e.id;
 if(d>config.raio||existentes.nomes.has(chave)||existentes.ids.has(id))return false;
 const distancia=Math.min(config.raio,Math.round(d*100)/100),anterior=novos.get(chave);
 if(!anterior||distancia<anterior.distancia)novos.set(chave,{id,nome,distancia});
 return !anterior;
}
const ordenarCandidatos=novos=>[...novos.values()].sort((a,b)=>a.distancia-b.distancia||a.nome.localeCompare(b.nome,'pt-BR')).slice(0,100);
function calcularCandidato(config,c){const s=sugerirFrete(config,c.distancia);return {...c,...s,ativo:true,minimo:0,gratisAcima:0,origem:'OpenStreetMap'};}
export function candidatosOsm(config,origem,elementos,bairros){
 if(!validarConfig(config)||!ponto(origem)||!Array.isArray(elementos))throw Error('Pesquisa geográfica inválida.');
 const existentes={nomes:new Set(bairros.map(b=>normalizarDelivery(b.nome))),ids:new Set(bairros.map(b=>b.id))},novos=new Map();
 for(const e of elementos)candidatoGeografico(config,origem,e,existentes,novos);
 return ordenarCandidatos(novos).map(c=>calcularCandidato(config,c));
}
function conferirCancelamento(signal){if(signal?.aborted)throw Error('Pesquisa cancelada.');}
async function json(url,options,fetcher,timeout=20000,signal){
 conferirCancelamento(signal);
 const ctrl=new AbortController();let expirou=false;
 const cancelar=()=>ctrl.abort();
 signal?.addEventListener('abort',cancelar,{once:true});
 const timer=setTimeout(()=>{expirou=true;ctrl.abort();},timeout);
 try{
  const r=await fetcher(url,{...options,signal:ctrl.signal,credentials:'omit',cache:'no-store'});
  conferirCancelamento(signal);
  if(!r.ok)throw Error('Serviço de mapas indisponível (HTTP '+r.status+').');
  const dados=await r.json();conferirCancelamento(signal);
  if(expirou)throw Error('O serviço de mapas demorou mais que o esperado.');
  return dados;
 }catch(e){
  conferirCancelamento(signal);
  if(expirou||e?.name==='AbortError'||e?.name==='TimeoutError')throw Error('O serviço de mapas demorou mais que o esperado.');
  if(e instanceof SyntaxError)throw Error('O serviço de mapas devolveu uma resposta inválida.');
  if(e instanceof TypeError)throw Error('Não foi possível conectar ao serviço de mapas.');
  throw e;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancelar);}
}
export async function localizarLoja(endereco,fetcher=fetch,signal){
 if(typeof endereco!=='string'||endereco.trim().length<10)throw Error('Endereço do estabelecimento incompleto. Confira o cadastro.');
 const params=new URLSearchParams({q:endereco,format:'jsonv2',limit:'5',countrycodes:'br',addressdetails:'1'});
 const dados=await json('https://nominatim.openstreetmap.org/search?'+params,{headers:{Accept:'application/json'}},fetcher,18000,signal);
 if(!Array.isArray(dados))throw Error('Resposta geográfica inválida.');
 return dados.map(x=>({lat:Number(x.lat),lon:Number(x.lon),label:String(x.display_name??'')})).filter(ponto);
}
// Seleção automática conservadora: não utilizar centroide de rua, bairro ou cidade.
const canon=v=>normalizarDelivery(v).replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const rua=v=>canon(v).replace(/^av /,'avenida ').replace(/^r /,'rua ').replace(/^rod /,'rodovia ').replace(/^trav /,'travessa ');
const estados={AC:'Acre',AL:'Alagoas',AP:'Amapá',AM:'Amazonas',BA:'Bahia',CE:'Ceará',DF:'Distrito Federal',ES:'Espírito Santo',GO:'Goiás',MA:'Maranhão',MT:'Mato Grosso',MS:'Mato Grosso do Sul',MG:'Minas Gerais',PA:'Pará',PB:'Paraíba',PR:'Paraná',PE:'Pernambuco',PI:'Piauí',RJ:'Rio de Janeiro',RN:'Rio Grande do Norte',RS:'Rio Grande do Sul',RO:'Rondônia',RR:'Roraima',SC:'Santa Catarina',SP:'São Paulo',SE:'Sergipe',TO:'Tocantins'};
export function selecionarOrigemEndereco(endereco,dados){
 const e=normalizarEndereco(endereco);
 if(!validarEndereco(e)||!Array.isArray(dados))return null;
 const candidatos=dados.flatMap(x=>{
  const a=x?.address;
  if(!a||a.country_code!=='br'||!a.house_number||canon(a.house_number)!==canon(e.numero))return [];
  const logradouro=a.road||a.pedestrian||a.residential||a.living_street||a.street||a.footway;
  if(!logradouro||rua(logradouro)!==rua(e.logradouro))return [];
  const cidades=[a.city,a.town,a.village,a.municipality].filter(Boolean).map(canon);
  if(!cidades.includes(canon(e.cidade)))return [];
  const iso=a['ISO3166-2-lvl4'];
  if(iso?iso!=='BR-'+e.uf:canon(a.state)!==canon(estados[e.uf]))return [];
  // CEP divergente, mesmo numeração e rua, não é localização confiável.
  if(a.postcode&&String(a.postcode).replace(/\D/g,'')!==e.cep)return [];
  const p={lat:Number(x.lat),lon:Number(x.lon),label:String(x.display_name??'').slice(0,600)};
  return x.lat!==''&&x.lon!==''&&x.lat!=null&&x.lon!=null&&validarLocalizacao(p)?[p]:[];
 });
 if(!candidatos.length)return null;
 // Resultados distintos do mesmo endereço só são aceitos automaticamente se próximos.
 if(candidatos.some(p=>distanciaGeografica(candidatos[0],p)>.1))return null;
 return candidatos[0];
}
export async function localizarEnderecoLoja(endereco,fetcher=fetch,signal){
 const e=normalizarEndereco(endereco);
 if(!validarEndereco(e))throw Error('Endereço da loja incompleto.');
 const params=new URLSearchParams({q:formatarEndereco({...e,complemento:''}),format:'jsonv2',limit:'5',countrycodes:'br',addressdetails:'1'});
 const iniciou=Date.now();
 const consultar=async p=>{
  const dados=await json('https://nominatim.openstreetmap.org/search?'+p,{headers:{Accept:'application/json'}},fetcher,18000,signal);
  if(!Array.isArray(dados))throw Error('Resposta geográfica inválida.');
  return selecionarOrigemEndereco(e,dados);
 };
 const primeiro=await consultar(params);
 if(primeiro)return primeiro;
 // Se o endereço completo não casar, tente a consulta estruturada sem bairro/CEP no filtro,
 // mas continue exigindo número, rua, cidade, UF e CEP compatível na resposta.
 // Não repita indisponibilidade/429; respeite o intervalo entre consultas públicas.
 const espera=Math.max(0,1100-(Date.now()-iniciou));
 if(espera)await new Promise(resolve=>setTimeout(resolve,espera));
 conferirCancelamento(signal);
 const estruturado=new URLSearchParams({street:e.numero+' '+e.logradouro,city:e.cidade,state:estados[e.uf],country:'Brasil',format:'jsonv2',limit:'5',countrycodes:'br',addressdetails:'1'});
 return consultar(estruturado);
}
// Estratégia V1: bounding box leve no servidor, depois raio geodésico exato no cliente.
// A sonda real de 18/12 confirmou 111 registros com a consulta V2 no servidor VK (já usado na V1).
// Só a área geográfica do estabelecimento vai aos provedores; nenhum token ou endereço de consumidor.
const INSTANCIAS_OVERPASS=[
 {nome:'VK Maps',url:'https://maps.mail.ru/osm/tools/overpass/api/interpreter'},
 {nome:'Private.coffee',url:'https://overpass.private.coffee/api/interpreter'},
 {nome:'Overpass principal',url:'https://overpass-api.de/api/interpreter'}
];
export function consultaBairrosOsm(config,origem){
 if(!validarConfig(config)||!ponto(origem))throw Error('Não foi possível utilizar o endereço da loja.');
 const angular=config.raio/6371.0088,deltaLat=angular*180/Math.PI,deltaLon=Math.asin(Math.min(1,Math.sin(angular)/Math.max(.000001,Math.cos(rad(origem.lat)))))*180/Math.PI;
 const limites=[Math.max(-90,origem.lat-deltaLat),Math.max(-180,origem.lon-deltaLon),Math.min(90,origem.lat+deltaLat),Math.min(180,origem.lon+deltaLon)];
 // Próximo aos polos ou antimeridiano, preserve a consulta circular.
 const area=Math.abs(origem.lat)>85||origem.lon-deltaLon < -180||origem.lon+deltaLon > 180
  ?`(around:${Math.ceil(config.raio*1000)},${origem.lat},${origem.lon})`: `(${limites.map((n,i)=>(i<2?Math.floor(n*1e6):Math.ceil(n*1e6))/1e6).join(',')})`;
 const tag='["place"~"^(suburb|quarter|neighbourhood|borough)$"]["name"]';
 return `[out:json][timeout:15][maxsize:8388608];(node${tag}${area};way${tag}${area};relation${tag}${area};);out center qt;`;
}
async function processarCandidatos(config,origem,elementos,bairros,{signal,progresso}={}){
 if(!progresso)return candidatosOsm(config,origem,elementos,bairros);
 const existentes={nomes:new Set(bairros.map(b=>normalizarDelivery(b.nome))),ids:new Set(bairros.map(b=>b.id))},novos=new Map();
 // A pausa breve é apenas ritmo de leitura após cada descoberta real, jamais simulação da consulta.
 const renderizar=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const publicar=(fase,processados,total,lista=[...novos.values()])=>progresso({fase,processados,total,encontrados:novos.size,nomes:lista.slice(0,100).map(x=>x.nome)});
 publicar('validacao',0,elementos.length);await renderizar(0);
 for(let i=0;i<elementos.length;i++){
  conferirCancelamento(signal);
  const novo=candidatoGeografico(config,origem,elementos[i],existentes,novos);
  if((novo&&novos.size<=100)||i%50===49||i===elementos.length-1){
   publicar('validacao',i+1,elementos.length);
   await renderizar(novo&&novos.size<=100?55:0);
  }
 }
 conferirCancelamento(signal);
 const lista=ordenarCandidatos(novos),resultado=[];
 publicar('calculo',0,lista.length,lista);await renderizar(80);
 for(let i=0;i<lista.length;i++){
  conferirCancelamento(signal);resultado.push(calcularCandidato(config,lista[i]));
  if(i%5===4||i===lista.length-1){publicar('calculo',i+1,lista.length,lista);await renderizar(45);}
 }
 conferirCancelamento(signal);return resultado;
}
export async function pesquisarBairrosOsm(config,origem,bairros,fetcher=fetch,{signal,progresso}={}){
 const query=consultaBairrosOsm(config,origem);
 let elementos=null,ultimaFalha;
 for(const [i,{nome,url}] of INSTANCIAS_OVERPASS.entries()){
  conferirCancelamento(signal);
  progresso?.({fase:'consulta',tentativa:i+1,totalTentativas:INSTANCIAS_OVERPASS.length,servidor:nome});
  try{
   const dados=await json(url,{method:'POST',headers:{Accept:'application/json'},body:new URLSearchParams({data:query}),redirect:'error'},fetcher,22000,signal);
   if(!Array.isArray(dados?.elements)||dados.remark)throw Error('O serviço de mapas retornou uma pesquisa incompleta.');
   elementos=dados.elements;break;
  }catch(e){conferirCancelamento(signal);ultimaFalha=e;}
 }
 if(elementos===null)throw Error('Não foi possível consultar os bairros nos servidores de mapas. '+(ultimaFalha instanceof Error?ultimaFalha.message+' ':'')+'Tente novamente em alguns instantes.');
 return processarCandidatos(config,origem,elementos,bairros,{signal,progresso});
}

/** Piloto: somente o município coberto pelo extrato real. Nunca usa centro de cidade
 * como localização de loja nem volta silenciosamente a servidores de mapas. */
export function catalogoMunicipio(endereco){
 return normalizarDelivery(endereco?.cidade)==='rio branco'&&String(endereco?.uf??'').trim().toUpperCase()==='AC'?CATALOGO_RIO_BRANCO:null;
}
export function bairroAmbiguoCatalogo(endereco,nome){
 const c=catalogoMunicipio(endereco),chave=normalizarDelivery(nome);
 return !!c&&c.elements.filter(e=>normalizarDelivery(e.tags.name)===chave).length>1;
}
export async function pesquisarBairrosCatalogo(config,origem,bairros,endereco,{signal,progresso}={}){
 conferirCancelamento(signal);
 const catalogo=catalogoMunicipio(endereco);
 if(!catalogo)throw Error('O catálogo geográfico local ainda não cobre esse município. Cadastre os bairros manualmente até a inclusão da cidade.');
 if(!validarConfig(config)||!ponto(origem))throw Error('Não foi possível utilizar a localização do estabelecimento.');
 // Proteção adicional contra coordenadas grosseiramente incompatíveis com o município.
 // A seleção por município se baseia no endereço estruturado oficial da loja.
 if(origem.lat< -10.486||origem.lat> -9.504||origem.lon< -69.365||origem.lon> -67.481)
  throw Error('As coordenadas da loja são incompatíveis com Rio Branco (AC). Confira os Dados da loja.');
 progresso?.({fase:'consulta',tentativa:1,totalTentativas:1,servidor:'Base local Mobbi · Rio Branco',local:true});
 // Carrega dados já distribuídos com o Web. A busca, distância e frete não fazem chamadas de rede.
 if(progresso)await new Promise(resolve=>setTimeout(resolve,0));
 conferirCancelamento(signal);
 return processarCandidatos(config,origem,catalogo.elements,bairros,{signal,progresso});
}
