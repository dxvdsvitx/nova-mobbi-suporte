/** Consulta e confirmação manual de repasses de pedidos. Exclusivo do laboratório.
 * Não envia pagamentos, não presume crédito bancário, não altera pedido operacional. */
import {FalhaPedido} from './operacao.mjs';
import {normalizarResumoPedido} from '../../../../apps/web/src/modules/pedidos/pedidosFila.model.mjs';
import {ABAS_RECEBIMENTOS} from '../../../../apps/web/src/modules/financeiro/recebimentos.model.mjs';
const exigir=(ok,m,status=409)=>{if(!ok)throw new FalhaPedido(status,m,'car_pedido');};
const doc=(d,t)=>d?.esquema===1&&d.estabelecimentoId===t&&Number.isSafeInteger(d.revisao)&&d.revisao>0;
const canon=x=>Array.isArray(x)?`[${x.map(canon).join(',')}]`:x&&typeof x==='object'?`{${Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')}}`:JSON.stringify(x);
export async function consultarPedidosCar(tx,t,revisaoConsulta){
 exigir(tx.carPedidosLaboratorio===true||tx.carPilotoTenant===t,'Pedidos fora do escopo CAR.',503);const b=`estabelecimentos/${t}`;
 const [controle,caixa]=await tx.ler([`${b}/financeiroCarControle/atual`,`${b}/caixaControle/atual`]);
 exigir((controle?.revisao??0)===revisaoConsulta&&(!controle||doc(controle,t)),'Dados alterados durante a consulta. Atualize.');exigir(caixa&&['aberto','fechado'].includes(caixa.situacao),'Caixa indisponível.');
 const docs=await tx.listarPedidosCarLocal(t),selecionados=docs.flatMap(({id,dados:d})=>{const estado=Object.keys(ABAS_RECEBIMENTOS).find(a=>[ABAS_RECEBIMENTOS[a].situacao].flat().includes(d.situacao)&&d.pagamento?.situacao===ABAS_RECEBIMENTOS[a].pagamento);if(!estado||estado==='pendentes'&&caixa.situacao==='aberto'&&caixa.sessaoId===d.caixaSessaoId)return [];return [{id,d,estado}];});
 const planos=new Map();for(let i=0;i<selecionados.length;i+=40){const lote=selecionados.slice(i,i+40),ds=await tx.ler(lote.map(x=>`${b}/financeiroCarPedidos/${x.id}`));lote.forEach((x,j)=>planos.set(x.id,ds[j]));}
 const itens=selecionados.map(({id,d,estado})=>{const r=normalizarResumoPedido(id,d),p=planos.get(id),campo=estado==='pendentes'?'criadoEm':estado==='estornados'?'financeiroEstornadoEm':'financeiroRecebidoEm';const data=Date.parse(d[campo]);exigir(r&&Number.isFinite(data),'Pedido financeiro inconsistente.');if(estado!=='pendentes')exigir(doc(p,t)&&p.pedidoId===id&&p.revisao===d.pagamento.revisaoFinanceira&&p.plano?.totalCentavos===d.totalCentavos,'Pedido recebido sem integração financeira. Confira antes de operar.');return {...r,estado,financeiroDataMs:data,nomeClientePrevia:typeof d.atendimento?.nomeCliente==='string'?d.atendimento.nomeCliente:'',...(p?{repasses:{revisao:p.revisaoRepasses??0,parcelas:p.plano.parcelas}}:{})};});
 return {itens,revisaoConsulta};
}
export async function operarParcelaPedidoCar(tx,ident,p,hoje){
 const t=p.estabelecimentoId;exigir(tx.carPedidosLaboratorio===true||tx.carPilotoTenant===t,'Pedidos fora do escopo CAR.',503);const b=`estabelecimentos/${t}`,id=p.pedidoId,pp=`${b}/financeiroCarPedidos/${id}`,ap=`${b}/financeiroCarPedidoAuditoria/${p.operacaoId}`,cp=`${b}/financeiroCarControle/atual`,cemPath=`${b}/financeiroCemControle/atual`;
 const [d,plano,aud,controle,cem]=await tx.ler([`${b}/pedidos/${id}`,pp,ap,cp,cemPath]),intencao=canon(p);
 if(aud){exigir(doc(aud,t)&&aud.atorUid===ident.uid&&aud.intencao===intencao,'Identificador em uso.');return {...aud.resultado,repetida:true};}
 exigir(d?.estabelecimentoId===t&&d.pagamento?.situacao==='confirmado'&&d.pagamento.revisaoFinanceira===1&&doc(plano,t)&&plano.pedidoId===id&&plano.revisao===1&&plano.plano.totalCentavos===d.totalCentavos&&doc(controle,t)&&(!cem||doc(cem,t)),'Pedido não disponível para repasse.');
 exigir((plano.revisaoRepasses??0)===p.revisaoRepasses,'Repasse alterado. Atualize a consulta.');const q=plano.plano.parcelas[p.parcela];exigir(q&&q.metodo!=='dinheiro','Parcela inválida.');
 const liquidar=p.acao==='liquidar-parcela',cancelar=!liquidar&&q.estado==='aguardando';let nova,movimento=null;
 if(liquidar){exigir(q.estado==='aguardando'&&p.valorCentavos>0&&p.valorCentavos<=q.brutoCentavos,'Informe o crédito efetivo, até o valor bruto.');nova={...q,estado:'liquidada',liquidadaEm:hoje,valorLiquidadoCentavos:p.valorCentavos,taxaEfetivaCentavos:q.brutoCentavos-p.valorCentavos};}
 else {exigir(d.situacao==='cancelado','Cancele o pedido antes de registrar devolução.');exigir(cancelar?p.valorCentavos===0:q.estado==='liquidada'&&p.valorCentavos>0&&p.valorCentavos<=q.brutoCentavos,'Informe o débito efetivo ou confirme o cancelamento sem movimentação.');nova={...q,estado:cancelar?'cancelada':'devolvida',devolvidaEm:hoje,valorDevolvidoCentavos:p.valorCentavos};}
 const writes=[];if(!cancelar){const mid=`repasse_${p.operacaoId}`,mp=`${b}/financeiroCemMovimentos/${mid}`,[existente,cad]=await tx.ler([mp,`${b}/financeiroCadastros/contas`]);exigir(!existente&&doc(cad,t)&&cad.registros.some(c=>c.id===q.contaId&&c.dataReferencia<=hoje),'Conta ou movimento inconsistente.');
 if(!liquidar){const [original]=await tx.ler([`${b}/financeiroCemMovimentos/${String(q.movimentoId).slice(4)}`]);exigir(original?.esquema===1&&original.estabelecimentoId===t&&original.carPedidoId===id&&original.movimento?.id===q.movimentoId&&original.movimento.tipo==='entrada'&&original.movimento.entradas.length===1&&original.movimento.entradas[0].contaId===q.contaId&&original.movimento.entradas[0].centavos===q.valorLiquidadoCentavos,'Crédito original inconsistente.');}
 movimento={id:'cem_'+mid,tipo:liquidar?'entrada':'estorno',origem:'receber',descricao:`${liquidar?'Repasse':'Devolução bancária'} · Pedido #${d.numeroPedido}`,data:hoje,entradas:[{contaId:q.contaId,centavos:liquidar?p.valorCentavos:-p.valorCentavos}],registradoPor:ident.uid,estornoDe:liquidar?null:q.movimentoId};
 if(liquidar)nova.movimentoId=movimento.id;else nova.movimentoDevolucaoId=movimento.id;
 writes.push({path:mp,dados:{esquema:1,estabelecimentoId:t,atorUid:ident.uid,carPedidoId:id,movimento}},{path:cemPath,dados:{esquema:1,estabelecimentoId:t,revisao:(cem?.revisao??0)+1}});}
 const posterior={...plano,revisaoRepasses:p.revisaoRepasses+1,plano:{...plano.plano,parcelas:plano.plano.parcelas.map((x,i)=>i===p.parcela?nova:x)}};const resultado={id,revisao:posterior.revisaoRepasses,estado:nova.estado};
 writes.push({path:pp,dados:posterior},{path:ap,dados:{esquema:1,estabelecimentoId:t,revisao:1,atorUid:ident.uid,pedidoId:id,intencao,anterior:q,posterior:nova,resultado,data:hoje}},{path:cp,dados:{esquema:1,estabelecimentoId:t,revisao:controle.revisao+1,ultimaOperacao:p.operacaoId}});
 await tx.gravarParcelaCar(t,writes,hoje);return {...resultado,repetida:false};
}
