// Ciência e leitura individual: persistida por estabelecimento, usuário e
// identificador do aviso. Sobrevive a reload, troca de dispositivo, sessão e
// alternância de modo. A ciência de um usuário não interfere na de outro.
import {disparoDoTipo} from './catalogo.model.mjs';
export const COLECAO_CIENCIA='notificacoesCiencia';
export const LIMITE_CIENCIAS=200;
const idValido=id=>typeof id==='string'&&id.length>0&&id.length<=160;
const marcadorValido=m=>typeof m==='string'&&m.length<=4000;
export function normalizarCiencias(v){
 if(v===null||v===undefined)return {};
 if(typeof v!=='object'||Array.isArray(v))throw Error('Ciências de notificações inválidas.');
 const saida={};
 for(const [id,reg] of Object.entries(v)){
  if(!idValido(id)||!reg||typeof reg!=='object'||!Number.isFinite(reg.em))throw Error('Ciência de notificação inválida.');
  saida[id]={em:reg.em,...(marcadorValido(reg.marcador)?{marcador:reg.marcador}:{})};
 }
 return saida;
}
export function estaCiente(ciencias,id){
 return !!ciencias&&typeof ciencias==='object'&&Object.hasOwn(ciencias,id);
}
export function cienciaDe(ciencias,id){
 return estaCiente(ciencias,id)?ciencias[id]:null;
}
// Aplica a leitura individual sem alterar o aviso original.
export function aplicarCiencia(avisos,ciencias){
 return (Array.isArray(avisos)?avisos:[]).filter(a=>a&&typeof a==='object'&&typeof a.id==='string').map(a=>({...a,lida:estaCiente(ciencias,a.id)}));
}
// Registra a ciência dos IDs visíveis. `marcadores` guarda o marcador estável
// dos avisos agrupados no momento da ciência (ver agrupadoFinanceiro.model).
export function registrarCiencia(anteriores,ids,{agora=Date.now(),marcadores={}}={}){
 const base=normalizarCiencias(anteriores);
 const saida={...base};
 for(const id of Array.isArray(ids)?ids:[]){
  if(!idValido(id))continue;
  const marcador=marcadores&&marcadorValido(marcadores[id])?marcadores[id]:base[id]?.marcador;
  saida[id]={em:base[id]?.em??agora,...(marcador!==undefined?{marcador}:{})};
 }
 return limitar(saida);
}
// Mantém os IDs visíveis e os mais recentes, sem crescer sem limite.
export function mesclarCiencias(anteriores,novas,visiveis,{agora=Date.now()}={}){
 const base=normalizarCiencias(anteriores);
 const permitidas=new Set((Array.isArray(visiveis)?visiveis:[]).filter(idValido));
 const mapa={...base};
 for(const id of (Array.isArray(novas)?novas:[]))if(permitidas.has(id)&&!mapa[id])mapa[id]={em:agora};
 const ids=[...new Set([...Object.keys(mapa),...(Array.isArray(novas)?novas:[]).filter(id=>permitidas.has(id))])];
 const ordenados=ids.sort((a,b)=>(mapa[a]?.em??0)-(mapa[b]?.em??0));
 const manter=[...ordenados.filter(id=>!permitidas.has(id)),...ordenados.filter(id=>permitidas.has(id))].slice(-LIMITE_CIENCIAS);
 const saida={};
 for(const id of manter)if(mapa[id])saida[id]=mapa[id];
 return saida;
}
function limitar(mapa){
 const ids=Object.keys(mapa).sort((a,b)=>(mapa[a]?.em??0)-(mapa[b]?.em??0)).slice(-LIMITE_CIENCIAS);
 const saida={};
 for(const id of ids)saida[id]=mapa[id];
 return saida;
}
// Comportamento após a leitura, por tipo: só some quando o tipo encerra por ciência.
export function visivelAposCiencia(aviso,ciencias){
 if(!aviso||!estaCiente(ciencias,aviso.id))return true;
 const disparo=disparoDoTipo(aviso.tipo);
 return disparo?.cienciaEncerra!==true;
}