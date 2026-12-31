// Resumo sem dados pessoais ou financeiros. O backend é o único escritor.
import {PEDIDOS_FILA_SITUACOES as situacoes} from './pedidosFila.model.mjs';
export const CAMINHO_CONTADORES_3F='pedidosResumo/contadores';
export function normalizarContadores3F(tenant,d){
 if(!d||typeof d!=='object'||Array.isArray(d)||d.estabelecimentoId!==tenant||d.esquema!==1||d.escopo!=='piloto-3cd'||!Number.isSafeInteger(d.revisao)||d.revisao<0||!d.totais||typeof d.totais!=='object'||Object.keys(d).length!==5||Object.keys(d.totais).length!==situacoes.length||situacoes.some(s=>!Number.isSafeInteger(d.totais[s])||d.totais[s]<0))return null;
 return {estabelecimentoId:tenant,esquema:1,escopo:'piloto-3cd',revisao:d.revisao,totais:Object.fromEntries(situacoes.map(s=>[s,d.totais[s]]))};
}
export function transicionarContadores3F(tenant,d,anterior,proxima,contexto=null){
 const r=normalizarContadores3F(tenant,d);
 const permitido=anterior==='novo'?['confirmado','cancelado'].includes(proxima):anterior==='confirmado'&&['finalizado','cancelado'].includes(proxima)||(contexto==='cancelamento-entrega'&&anterior==='finalizado'&&proxima==='cancelado');
 if(!r||!permitido||r.totais[anterior]<1||r.revisao===Number.MAX_SAFE_INTEGER||r.totais[proxima]===Number.MAX_SAFE_INTEGER)throw Error('Contadores inconsistentes.');
 return {...r,revisao:r.revisao+1,totais:{...r.totais,[anterior]:r.totais[anterior]-1,[proxima]:r.totais[proxima]+1}};
}
// O resumo e as filas chegam por listeners independentes. Nunca exibir um
// número contraditório durante a entrega de uma transição ou reconexão.
export function totalFilaConfirmado(fila,total){
 if(!fila||fila.carregando||fila.erro||!Number.isSafeInteger(total)||total<0||total<fila.pedidos.length||(fila.mais&&total<=fila.pedidos.length)||(!fila.mais&&total!==fila.pedidos.length))return null;
 return total;
}
