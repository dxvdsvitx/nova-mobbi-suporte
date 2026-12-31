/** Projeções mínimas de atenção: marcadores opacos sem valores/nomes e saldo de pedidos fechado. */
const exigir=x=>{if(!x)throw Error('Dados de atenção financeira temporariamente indisponíveis.');};
export const VG_ATENCAO_COLECAO='financeiroContingenciaVg';
export const LIMITE_MARCADORES_CF=10000;
const hash=async xs=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(xs)))),n=>n.toString(16).padStart(2,'0')).join('');
export const chaveFonteCf=async (tipo,chave,indice)=>'c_'+await hash([tipo,chave,indice]);
export const colecaoFonteCf=tipo=>tipo==='movimentacoes'?'cfMov':tipo==='repasses'?'cfRep':null;
export const marcadorCf=(pendente,origem,revisao)=>({esquema:1,pendente,origem,revisao});
export function planoAtencao(t,v,fontes){
 const base=`estabelecimentos/${t}/${VG_ATENCAO_COLECAO}/${v}`,pedidos={esquema:1,valor:0,qtd:0,origem:'base',revisao:0};
 for(const d of fontes.pendenciasPedidos){exigir(Number.isSafeInteger(d.totalCentavos)&&d.totalCentavos>0);pedidos.valor+=d.totalCentavos;pedidos.qtd++;}
 exigir(Number.isSafeInteger(pedidos.valor));
 const usados=new Set(),writes=[{path:base+'/resumos/pedidos',dados:pedidos}];
 for(const r of fontes.conferencias){
  const c=colecaoFonteCf(r.tipo),k=c+'/'+r.id;exigir(c&&/^c_[a-f0-9]{64}$/.test(r.id)&&!usados.has(k));usados.add(k);
  writes.push({path:base+'/'+k,dados:marcadorCf(r.estado==='pendentes','base',0)});
 }
 exigir(writes.length<=LIMITE_MARCADORES_CF+1);
 return writes;
}
export async function marcadoresEfeito(z,e){
 const d=z.intent,p=d.entrada,out=[],add=async(tipo,chave,ind,pendente)=>out.push({colecao:colecaoFonteCf(tipo),id:await chaveFonteCf(tipo,chave,ind),dados:marcadorCf(pendente,'diario',d.ordem)});
 for(const x of e.movimento?.entradas??[])await add('movimentacoes',e.movimento.id,x.contaId,true);
 if(d.modulo==='pedido'&&p.acao==='receber'){
  for(const [i,r] of p.parcelas.entries())if(r.metodo!=='dinheiro')await add('repasses',p.pedidoId,i,true);
 }else if(d.modulo==='car'&&p.pedidoId)await add('repasses',p.pedidoId,p.parcela,p.acao==='liquidar-parcela');
 return out;
}
export function deltaPedidosRecebimento(z){
 const d=z.intent,p=d.entrada;
 return d.modulo==='pedido'&&p.acao==='receber'&&p.origem==='financeiro'?{valor:-z.shadow.totalCentavos,qtd:-1}:null;
}
export function pedidoFechamento(f,s){
 exigir(f&&['finalizado','cancelado'].includes(f.situacao));
 const base=f.esquemaProjecao===2?{situacao:'a_confirmar',revisaoFinanceira:0}:f.pagamento;
 exigir(base&&['a_confirmar','confirmado','estornado'].includes(base.situacao));
 const pg=s?.pagamento?.revisaoFinanceira>(base.revisaoFinanceira??0)?s.pagamento:base;
 const valor=f.esquemaProjecao===2?f.estimativa?.totalCentavos:f.totalCentavos;
 exigir(Number.isSafeInteger(valor)&&valor>0);
 return f.situacao==='finalizado'&&pg.situacao==='a_confirmar'?{valor,qtd:1}:{valor:0,qtd:0};
}
export function chaveProvaCaixa(sid,revisao,ordem){return sid+'_'+revisao+'_'+ordem;}
export function resumirAtencao(v,pedidos,movimentos,repasses){
 exigir(pedidos?.esquema===1&&[pedidos.valor,pedidos.qtd,movimentos,repasses].every(x=>Number.isSafeInteger(x)&&x>=0)&&movimentos<LIMITE_MARCADORES_CF&&repasses<LIMITE_MARCADORES_CF);
 const r={...v,receber:v.receber+pedidos.valor,receberQtd:v.receberQtd+pedidos.qtd,movimentos,repasses};
 exigir(Object.values(r).every(x=>Number.isSafeInteger(x)&&x>=0));return r;
}
