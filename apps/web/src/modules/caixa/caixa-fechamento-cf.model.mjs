// Fechamento operacional CF: guarda somente fatos que as Rules podem verificar.
// A apuração monetária oficial é feita pelo Worker depois da promoção dos pedidos.
import {normalizarContadores3F} from '../pedidos/contadoresFila.model.mjs';
import {dataPedidoMs} from '../pedidos/pedidosFila.model.mjs';
export const LIMITE_CAIXA_CF=2000;
export const TOTAL_ZERO={novo:0,confirmado:0,finalizado:0,cancelado:0};
export function resumoCaixaCF(tenant,sessao,contadores){
 const r=normalizarContadores3F(tenant,contadores);
 if(!r||r.revisao>=Number.MAX_SAFE_INTEGER||!Number.isSafeInteger(sessao?.ultimoNumeroPedido)||sessao.ultimoNumeroPedido<0||sessao.ultimoNumeroPedido>LIMITE_CAIXA_CF||Object.values(r.totais).reduce((a,b)=>a+b,0)!==sessao.ultimoNumeroPedido)return null;
 return {revisao:r.revisao,totais:r.totais,totalPedidos:sessao.ultimoNumeroPedido,financeiroPendente:true};
}
export function marcadorCaixaCF(tenant,sessao,h){
 if(!h||h.estadoConciliacao!=='pendente'||Object.keys(h).sort().join(',')!=='estabelecimentoId,estadoConciliacao,fechadoEm,fechadoPorUid,revisao,sessaoId,totais,totalPedidos,versaoAbertura,versaoPolitica'||!sessao||sessao.situacao!=='fechado'||sessao.estabelecimentoId!==tenant||h.estabelecimentoId!==tenant||h.sessaoId!==sessao.sessaoId||h.versaoAbertura!==sessao.versaoAbertura||h.fechadoPorUid!==sessao.fechadoPorUid||!Number.isFinite(dataPedidoMs(h.fechadoEm))||dataPedidoMs(h.fechadoEm)!==dataPedidoMs(sessao.fechadoEm)||!Number.isFinite(dataPedidoMs(sessao.abertoEm))||dataPedidoMs(sessao.fechadoEm)<dataPedidoMs(sessao.abertoEm)||!Number.isSafeInteger(h.versaoPolitica)||h.versaoPolitica<2||h.versaoPolitica>2147483647)return null;
 const r=resumoCaixaCF(tenant,sessao,{estabelecimentoId:tenant,esquema:1,escopo:'piloto-3cd',revisao:h.revisao,totais:h.totais});
 return r&&r.totalPedidos===h.totalPedidos&&!r.totais.novo&&!r.totais.confirmado?r:null;
}
