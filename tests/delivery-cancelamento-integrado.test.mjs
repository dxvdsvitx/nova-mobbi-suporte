import test from 'node:test';
import assert from 'node:assert/strict';
import {proximaSituacaoPedido,CONTEXTO_CANCELAMENTO_ENTREGA} from '../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {transicionarContadores3F} from '../apps/web/src/modules/pedidos/contadoresFila.model.mjs';
import {projetarPedido3B} from '../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
import {avisoFinanceiro,CONSULTAS_FINANCEIRAS} from '../apps/web/src/modules/notificacoes/avisosFinanceiros.model.mjs';
import {planejarCancelamentoPedidoEntrega,MOTIVO_CANCELAMENTO_ENTREGA} from '../infra/cloudflare/pedidos/src/cancelamento-entrega.mjs';
import {abrirTransacaoPedidos,codificarCampos,decodificarCampos} from '../infra/cloudflare/pedidos/src/firestore-rest.mjs';

const t='tenant-teste',pid='p_'+'a'.repeat(48);
const pedido=(extra={})=>({esquema:1,estabelecimentoId:t,situacao:'finalizado',origem:'atendimento',versao:3,versaoContrato:2,criadoEm:'2026-12-27T10:00:00Z',atualizadoEm:'2026-12-27T10:05:00Z',caixaSessaoId:'11111111-1111-4111-8111-111111111111',numeroPedido:1,totalCentavos:3600,atendimento:{tipo:'entrega',nomeCliente:'Cliente',bairro:'Centro',endereco:'Rua X',numero:'1',cidade:'Rio Branco',uf:'AC',cep:'69900000',observacoesEntrega:''},pagamento:{situacao:'confirmado',momento:'depois',parcelas:[{metodo:'dinheiro',valorCentavos:3600}],revisaoFinanceira:1},itens:[{itemId:'i1',nome:'Estrogonofe',quantidade:1,unitarioCentavos:3600,subtotalCentavos:3600,variacao:null,escolhas:[]}],...extra});
const contadores={esquema:1,estabelecimentoId:t,escopo:'piloto-3cd',revisao:5,totais:{novo:0,confirmado:0,finalizado:1,cancelado:0}};
const entrega={id:pid,estabelecimentoId:t,status:'cancelado',historico:[{em:1,acao:'Cancelamento da entrega',detalhe:'Cliente solicitou'}]};

test('Cancelamento integrado: finalizado -> cancelado só no contexto de cancelamento de entrega',()=>{
 assert.equal(proximaSituacaoPedido('finalizado','cancelar'),null);
 assert.equal(proximaSituacaoPedido('finalizado','cancelar',CONTEXTO_CANCELAMENTO_ENTREGA),'cancelado');
 assert.equal(proximaSituacaoPedido('novo','cancelar',CONTEXTO_CANCELAMENTO_ENTREGA),'cancelado');
 assert.throws(()=>transicionarContadores3F(t,contadores,'finalizado','cancelado'));
 const r=transicionarContadores3F(t,contadores,'finalizado','cancelado',CONTEXTO_CANCELAMENTO_ENTREGA);
 assert.equal(r.totais.finalizado,0);assert.equal(r.totais.cancelado,1);assert.equal(r.revisao,6);
});

test('Cancelamento integrado: pedido pago gera Estorno pendente e preserva pagamento/valores',()=>{
 const d=pedido();
 const atual=projetarPedido3B(t,pid,d);
 const plano=planejarCancelamentoPedidoEntrega({tenant:t,pedidoId:pid,pedido:d,operacional:atual.operacional,valores:atual.valores,contadores,entregaCancelada:entrega,motivoEntrega:'Cliente solicitou',atorUid:'gestor',perfil:'atendimento'});
 assert.equal(plano.patch.situacao,'cancelado');
 assert.equal(plano.patch.versao,4);
 assert.equal(plano.patch.motivoCancelamento,MOTIVO_CANCELAMENTO_ENTREGA);
 assert.equal(plano.patch.comentarioCancelamento,'Cliente solicitou');
 assert.equal(plano.projecoes.valores.pagamento.situacao,'confirmado');
 assert.equal(plano.projecoes.valores.totalCentavos,3600);
 assert.equal(plano.evento.anterior,'finalizado');
 assert.equal(plano.evento.proxima,'cancelado');
 const proj=plano.projecoes.valores;
 assert.equal(proj.situacao,CONSULTAS_FINANCEIRAS.estorno_pendente.situacao);
 assert.equal(proj.pagamento.situacao,CONSULTAS_FINANCEIRAS.estorno_pendente.pagamento);
 const estorno=avisoFinanceiro(t,pid,proj,'estorno_pendente');
 assert.ok(estorno,'estorno pendente deve aparecer para pedido cancelado e pago');
 assert.equal(estorno.codigo,'MOB-NOT-0006');
 assert.equal(avisoFinanceiro(t,pid,proj,'recebimento_pendente'),null);
});

test('Cancelamento integrado: pedido não pago encerra a cobrança sem gerar estorno',()=>{
 const d=pedido({pagamento:{situacao:'a_confirmar',momento:'depois',parcelas:[],revisaoFinanceira:0}});
 const atual=projetarPedido3B(t,pid,d);
 const plano=planejarCancelamentoPedidoEntrega({tenant:t,pedidoId:pid,pedido:d,operacional:atual.operacional,valores:atual.valores,contadores,entregaCancelada:entrega,motivoEntrega:'Cliente desistiu',atorUid:'gestor',perfil:'atendimento'});
 const proj=plano.projecoes.valores;
 assert.equal(proj.situacao,'cancelado');
 assert.equal(proj.pagamento.situacao,'a_confirmar');
 assert.equal(avisoFinanceiro(t,pid,proj,'estorno_pendente'),null);
 assert.equal(avisoFinanceiro(t,pid,proj,'recebimento_pendente'),null);
});

test('Cancelamento integrado: bloqueia entrega concluída, pedido não finalizado e motivo vazio',()=>{
 const d=pedido();
 const atual=projetarPedido3B(t,pid,d);
 const base={tenant:t,pedidoId:pid,pedido:d,operacional:atual.operacional,valores:atual.valores,contadores,entregaCancelada:entrega,motivoEntrega:'Cliente solicitou',atorUid:'gestor',perfil:'atendimento'};
 assert.throws(()=>planejarCancelamentoPedidoEntrega({...base,entregaCancelada:{...entrega,status:'entregue'}}),e=>e.codigo==='cancelamento_entrega');
 assert.throws(()=>planejarCancelamentoPedidoEntrega({...base,pedido:{...d,situacao:'cancelado'}}),e=>e.codigo==='cancelamento_entrega');
 assert.throws(()=>planejarCancelamentoPedidoEntrega({...base,pedido:{...d,atendimento:{...d.atendimento,tipo:'retirada'}}}),e=>e.codigo==='cancelamento_entrega');
 assert.throws(()=>planejarCancelamentoPedidoEntrega({...base,motivoEntrega:'  '}),e=>e.status===400);
});

test('Cancelamento integrado: commit único grava pedido, projeções, contadores, avisos e entrega',async()=>{
 const d=pedido();const atual=projetarPedido3B(t,pid,d);
 const plano=planejarCancelamentoPedidoEntrega({tenant:t,pedidoId:pid,pedido:d,operacional:atual.operacional,valores:atual.valores,contadores,entregaCancelada:entrega,motivoEntrega:'Cliente solicitou',atorUid:'gestor',perfil:'atendimento'});
 const docs=new Map();
 docs.set(`estabelecimentos/${t}/pedidos/${pid}`,d);
 docs.set(`estabelecimentos/${t}/pedidosOperacionais/${pid}`,atual.operacional);
 docs.set(`estabelecimentos/${t}/pedidosOperacionaisValores/${pid}`,atual.valores);
 docs.set(`estabelecimentos/${t}/deliveryEntregas/${pid}`,{id:pid,estabelecimentoId:t,status:'disponivel'});
 let writes=[];
 const fetcher=async(url,o)=>{
  const b=JSON.parse(o.body);
  if(url.endsWith(':beginTransaction'))return Response.json({transaction:'t'});
  if(url.endsWith(':batchGet'))return Response.json(b.documents.map(name=>{const rel=name.split('/documents/')[1],x=docs.get(rel);return x?{found:{name,fields:codificarCampos(x)}}:{missing:name};}));
  if(url.endsWith(':commit')){writes=b.writes;return Response.json({writeResults:writes.map(()=>({}))});}
  return Response.json({});
 };
 const tx=await abrirTransacaoPedidos('demo-mobbi','owner',{fetcher,avisosIndividuais:true});
 await tx.ler([`estabelecimentos/${t}/deliveryEntregas/${pid}`]);
 await tx.cancelarEntregaPedidoAtomico(t,pid,plano.patch,plano.projecoes,plano.evento,plano.resumo,entrega);
 const nomes=writes.map(w=>w.update?.name??'');
 const tem=s=>nomes.some(n=>n.endsWith(s));
 assert.ok(tem(`/pedidos/${pid}`));
 assert.ok(tem(`/pedidosOperacionais/${pid}`));
 assert.ok(tem(`/pedidosOperacionaisValores/${pid}`));
 assert.ok(tem(`/pedidos/${pid}/eventos/operacao-4`));
 assert.ok(tem(`/deliveryEntregas/${pid}`));
 assert.ok(tem(`/deliveryOperacional/${pid}`));
 assert.ok(tem(`/deliveryHistorico/${pid}`));
 assert.ok(tem('/pedidosResumo/contadores'));
 assert.ok(tem(`/notificacoesNovosPedidos/${pid}-4`));
 assert.ok(tem(`/notificacoesPedidos/${pid}-4`));
 const pedW=writes.find(w=>w.update.name.endsWith(`/pedidos/${pid}`));
 const campos=decodificarCampos(pedW.update.fields);
 assert.equal(campos.situacao,'cancelado');assert.equal(campos.versao,4);
 const finW=writes.find(w=>w.update.name.endsWith(`/pedidosOperacionaisValores/${pid}`));
 const fin=decodificarCampos(finW.update.fields);
 assert.equal(fin.situacao,'cancelado');assert.equal(fin.versao,4);assert.equal(fin.motivoCancelamento,MOTIVO_CANCELAMENTO_ENTREGA);assert.equal(fin.comentarioCancelamento,'Cliente solicitou');
});