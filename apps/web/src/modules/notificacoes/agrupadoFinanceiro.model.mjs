// Notificações financeiras agrupadas: derivadas de fontes/agregados existentes,
// com ID estável por tipo. A quantidade isolada NÃO é marcador de versão.
// O marcador é o conjunto estável (hash) dos IDs das pendências atuais.
import {DISPAROS_FINANCEIROS} from './catalogo.model.mjs';
import {vinculoPendencia} from './cicloVida.model.mjs';
export const PREFIXO_GRUPO='fin-grupo-';
export const LIMITE_MARCADOR=4000;
export function idAvisoAgrupado(tipo){
 if(!Object.hasOwn(DISPAROS_FINANCEIROS,tipo)||!DISPAROS_FINANCEIROS[tipo]?.agrupado)throw Error('Tipo financeiro não agrupado.');
 return `${PREFIXO_GRUPO}${tipo}`;
}
// Token determinístico de 8 hex por ID: mantém o marcador limitado mesmo com
// centenas de pendências e evita colisão com o separador '|'.
function tokenId(id){
 let h=0x811c9dc5;
 for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),0x01000193)>>>0;
 return h.toString(16).padStart(8,'0');
}
function idsValidos(pendencias){
 return [...new Set((Array.isArray(pendencias)?pendencias:[]).map(p=>typeof p==='string'?p:p?.id).filter(x=>typeof x==='string'&&x.length>0))];
}
export function marcadorAgrupado(pendencias){
 const tokens=idsValidos(pendencias).map(tokenId).sort();
 const saida=[];
 let tamanho=0;
 for(const t of tokens){
  const extra=tamanho===0?8:9;
  if(tamanho+extra>LIMITE_MARCADOR)break;
  saida.push(t);
  tamanho+=extra;
 }
 return saida.join('|');
}
export function novasPendencias(marcadorAnterior,marcadorAtual){
 const antes=new Set(String(marcadorAnterior??'').split('|').filter(Boolean));
 return String(marcadorAtual??'').split('|').filter(Boolean).filter(id=>!antes.has(id));
}
function descricaoAgrupada(tipo,n){
 if(tipo==='pagamento_vencido')return `Você possui ${n} ${n===1?'compromisso':'compromissos'} com pagamentos em atraso.`;
 if(tipo==='recebimento_vencido')return `Você possui ${n} ${n===1?'recebimento':'recebimentos'} com prazo ultrapassado.`;
 return n===1?'Existe uma movimentação que requer revisão.':`Existem ${n} movimentações que requerem revisão.`;
}
// Retorna null quando a quantidade chega a zero (o aviso desaparece).
// lida = ciência anterior preservada, salvo se surgiu pendência nova.
export function calcularAvisoAgrupado({tipo,pendencias,agora=Date.now(),lido=false,marcadorLido='',data}={}){
 if(!Object.hasOwn(DISPAROS_FINANCEIROS,tipo))return null;
 const disparo=DISPAROS_FINANCEIROS[tipo];
 if(!disparo?.agrupado)return null;
 const ids=idsValidos(pendencias);
 const quantidade=ids.length;
 if(quantidade===0)return null;
 const id=idAvisoAgrupado(tipo);
 const marcador=marcadorAgrupado(ids);
 const novas=novasPendencias(marcadorLido,marcador);
 const ciente=lido===true&&novas.length===0;
 const momento=Number.isFinite(data)?data:agora;
 return {
  id,
  tipo,
  codigo:disparo.codigo,
  data:momento,
  referencia:`${quantidade} ${quantidade===1?'pendência':'pendências'}`,
  descricao:descricaoAgrupada(tipo,quantidade),
  quantidade,
  marcador,
  lida:ciente,
  cicloVida:vinculoPendencia('financeiro',id)
 };
}