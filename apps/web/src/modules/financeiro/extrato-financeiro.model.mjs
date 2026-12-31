import {deslocarDia,saldoConta,filtrarMovimentacoes,extratoConta,resumoMovimentacoes} from './contas-movimentacoes.model.mjs';
export function periodoExtrato(base,conta,modo='30'){
 const inicio=modo==='mes'?base.hoje.slice(0,7)+'-01':modo==='hoje'?base.hoje:deslocarDia(base.hoje,modo==='7'?-6:-29);
 return {inicio:inicio<conta.dataReferencia?conta.dataReferencia:inicio,fim:base.hoje};
}
const diaValido=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
export function consultarExtrato(base,contaId,{inicio,fim,busca='',direcao='',origem='',tipo='',minimo=null,maximo=null}){
 const conta=base.contas.find(c=>c.id===contaId);
 if(!conta||!diaValido(inicio)||!diaValido(fim)||inicio<conta.dataReferencia||fim<inicio||fim>base.hoje)return null;
 const periodo=filtrarMovimentacoes(base,{contaId,inicio,fim});
 const resumo=resumoMovimentacoes(base,periodo,contaId);
 const aberturaInicial=inicio===conta.dataReferencia;
 const dataSaldoAnterior=aberturaInicial?inicio:deslocarDia(inicio,-1);
 const saldoAnterior=aberturaInicial?conta.saldoInicialCentavos:saldoConta(base,contaId,dataSaldoAnterior);
 // Contar contrapartidas da conta no período completo, antes de busca, filtros ou paginação.
 let quantidadeCreditos=0,quantidadeDebitos=0;
 for(const m of periodo)for(const e of m.entradas){if(e.contaId!==contaId)continue;if(e.centavos>0)quantidadeCreditos++;else if(e.centavos<0)quantidadeDebitos++;}
 const saldoFinal=saldoConta(base,contaId,fim);
 const saldos=new Map(extratoConta(base,contaId).map(e=>[e.id,e]));
 const linhas=filtrarMovimentacoes(base,{contaId,inicio,fim,busca,origem,tipo}).reverse().map(m=>({movimento:m,...saldos.get(m.id)})).filter(l=>(!direcao||(direcao==='entrada'?l.valorCentavos>0:direcao==='saida'&&l.valorCentavos<0))&&(minimo===null||Math.abs(l.valorCentavos)>=minimo)&&(maximo===null||Math.abs(l.valorCentavos)<=maximo));
 return {saldoAnterior,saldoFinal,dataSaldoAnterior,aberturaInicial,quantidadeCreditos,quantidadeDebitos,...resumo,totalPeriodo:periodo.length,linhas};
}
export function agruparExtrato(linhas){const grupos=[];for(const linha of linhas){const data=linha.movimento.data;let g=grupos.at(-1);if(!g||g.data!==data){g={data,linhas:[]};grupos.push(g);}g.linhas.push(linha);}return grupos;}

// Campos monetários usam o contrato da máscara compartilhada (decimal sem milhares).
export function limiteExtrato(valor){if(valor==='')return null;if(!/^\d+,\d{2}$/.test(valor))return NaN;const n=Number(valor.replace(',',''));return Number.isSafeInteger(n)&&n>=0?n:NaN;}
