import {saldo,baixado,filtrarPagar,temHistoricoPagar} from './contas-pagar.model.mjs';
// Uma origem é um lançamento; o valor cadastrado mensal é uma referência, não a soma de meses materializados.
export function agruparLancamentos(registros,hoje){
 const grupos=new Map();for(const x of registros){if(!grupos.has(x.origem))grupos.set(x.origem,[]);grupos.get(x.origem).push(x);}
 return [...grupos.values()].map(l=>{l.sort((a,b)=>a.numero-b.numero);const x=l[0],ativas=l.filter(y=>!y.cancelamento),abertas=ativas.filter(y=>saldo(y)>0),pendente=abertas.reduce((n,y)=>n+saldo(y),0),principal=ativas.reduce((n,y)=>n+baixado(y),0),previstas=abertas.filter(y=>y.previsto).length;
 const situacao=!ativas.length?'cancelado':!pendente?'pago':abertas.some(y=>y.vencimento<hoje)?'vencido':principal>0?'parcial':'pendente';
 return {alvo:x,ocorrencias:l,valor:x.totalOrigem,saldo:pendente,principal,previstas,situacao};}).sort((a,b)=>b.alvo.data.localeCompare(a.alvo.data)||a.alvo.origem.localeCompare(b.alvo.origem));
}
export function filtrarLancamentos(grupos,hoje,f={}){
 return grupos.filter(g=>{const x=g.alvo,s=f.situacao;return (!f.tipo||x.tipo===f.tipo)&&(!f.inicio||x.data>=f.inicio)&&(!f.fim||x.data<=f.fim)&&(!s||s==='todos'||(s==='aberto'?g.saldo>0:s==='parcial'?g.saldo>0&&g.principal>0:s==='previsto'?g.previstas>0:g.situacao===s))&&filtrarPagar(g.ocorrencias,hoje,{busca:f.busca,categoria:f.categoria,subcategoria:f.subcategoria,beneficiario:f.beneficiario}).length>0;});
}
export function resumoLancamentos(grupos){const r={compra:{valor:0,quantidade:0},despesa:{valor:0,quantidade:0}};for(const g of grupos){if(g.situacao==='cancelado')continue;const t=r[g.alvo.tipo];t.valor+=g.valor;t.quantidade++;}return r;}

// Seleção de baixa individual: somente saldos válidos da origem solicitada, em ordem de vencimento.
export function ocorrenciasParaPagar(registros,origem,podeConfirmar){return registros.filter(x=>x.origem===origem&&!x.cancelamento&&saldo(x)>0&&(!x.previsto||(podeConfirmar===true&&!temHistoricoPagar(x)))).sort((a,b)=>a.vencimento.localeCompare(b.vencimento)||a.numero-b.numero||a.id.localeCompare(b.id));}
