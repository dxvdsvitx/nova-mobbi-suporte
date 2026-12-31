import {itemNaData} from './cardapio-historico.mjs';
/** 3H.2C.3B — promoção integrada; rota HTTP protegida por flag própria OFF. */
import {cotarFretePedido} from './delivery.mjs';
import {criarDeliveryCF,conferirDeliveryCF,COLECAO_DELIVERY_CF} from '../../../../apps/web/src/modules/delivery/delivery-contingencia.model.mjs';
import {hashRegistro} from '../../../../apps/web/src/modules/comanda/registroPedido.model.mjs';
import {CONTEXTO_CANCELAMENTO_ENTREGA,proximaSituacaoPedido,validarEstruturaPedido,idPedidosValido,avaliarPermissaoPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {MOTIVO_CANCELAMENTO_ENTREGA} from './cancelamento-entrega.mjs';
import {cancelamentoValido} from '../../../../apps/web/src/modules/pedidos/pedidosUx.model.mjs';
import {planejarNumeroPedido} from '../../../../apps/web/src/modules/caixa/caixa-numeracao.model.mjs';
import {marcadorCaixaCF} from '../../../../apps/web/src/modules/caixa/caixa-fechamento-cf.model.mjs';
import {normalizarContadores3F} from '../../../../apps/web/src/modules/pedidos/contadoresFila.model.mjs';
import {materializarAvisoNovo3H2,materializarAvisoOperacional3H2B1,materializarAvisoOperacionalRefinado,COLECAO_NOVOS,COLECAO_AVISOS} from '../../../../apps/web/src/modules/notificacoes/persistencia.model.mjs';
import {validarReconciliacaoContingencia} from './reconciliacao-contingencia.mjs';
import {FUSOS_CARDAPIO} from '../../../../apps/web/src/modules/cardapio/cardapio.model.mjs';
import {intencaoCanonicaV2,validarSolicitacaoCriacaoV2,conferirPrecosCriacaoV2,projetarIntencaoPagamentoV2} from './contrato-criacao-v2.mjs';
import {FalhaPedido,calcularLinhaAutorizada} from './operacao.mjs';
import {projetarPedido3B} from '../../../../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
import {dataPedidoMs} from '../../../../apps/web/src/modules/pedidos/pedidosFila.model.mjs';
import {identidadePedido} from '../../../../apps/web/src/modules/pedidos/contingencia-web.model.mjs';
import {lerProjecaoCompactaLab,compactarProjecaoLab} from '../../../../apps/web/src/modules/pedidos/contingencia-projecao-compacta.model.mjs';
export async function conferirConteudoProvisorio({tenant,pedidoId,provisorio,operacional,financeira,catalogo,freteAutorizado}){
 try{
  const p=validarSolicitacaoCriacaoV2(provisorio.solicitacao),t=dataPedidoMs(provisorio.criadoEm),sessao=provisorio.caixaSessaoId,numeroPedido=provisorio.numeroPedido;
  if(provisorio.estabelecimentoId!==tenant||p.estabelecimentoId!==tenant||provisorio.tipoRegistro!=='contingencia_provisoria'||provisorio.estadoConciliacao!=='pendente'||!Number.isFinite(t)||pedidoId!==await identidadePedido(tenant,provisorio.criadoPorUid,p.chaveIdempotencia))throw Error('Identidade inválida.');
  const itens=p.itens.map(i=>calcularLinhaAutorizada(catalogo.get(i.itemId),i,new Date(t))),totalCentavos=conferirPrecosCriacaoV2(p,itens,freteAutorizado),pagamento=projetarIntencaoPagamentoV2(p,totalCentavos);
  const esperado=projetarPedido3B(tenant,pedidoId,{estabelecimentoId:tenant,origem:'atendimento',situacao:'novo',versao:1,criadoEm:provisorio.criadoEm,atualizadoEm:provisorio.criadoEm,caixaSessaoId:sessao,numeroPedido,atendimento:p.atendimento,itens,totalCentavos,pagamento,...(freteAutorizado?{frete:freteAutorizado}:{})});
  for(const [d,ref,particao] of [[operacional,esperado.operacional,'operacional'],[financeira,esperado.valores,'financeira']]){
   const scope={tenant,sessao,particao};if(!lerProjecaoCompactaLab(pedidoId,d,scope)||d.numeroPedido!==numeroPedido||dataPedidoMs(d.criadoEm)!==t||dataPedidoMs(d.atualizadoEm)!==t)throw Error('Projeção inválida.');
   const canon=compactarProjecaoLab(pedidoId,{...ref,estadoConciliacao:'pendente'},scope);
   if(d.itensTexto!==canon.itensTexto||!igual(d.atendimento,canon.atendimento)||!igual(d.estimativa,canon.estimativa))throw Error('Conteúdo divergente.');
  }
  return {situacao:'conteudo_conferido',totalCentavos};
 }catch{return {situacao:'divergente'};}
}
const estados={novo:[1],confirmado:[2],finalizado:[3],cancelado:[2,3,4]};
// Valida o conteúdo imutável pelo leitor de criação, sem fingir que houve
// validação comercial. O cancelamento guarda o motivo no evento, não em texto livre na fila.
function lerProjecaoTransicao(id,d,scope){
 if(!d||!Object.hasOwn(estados,d.situacao)||!estados[d.situacao].includes(d.versao))return null;
 const criado=dataPedidoMs(d.criadoEm),atual=dataPedidoMs(d.atualizadoEm);
 if(!Number.isFinite(criado)||!Number.isFinite(atual)||atual<criado||(d.versao===1&&atual!==criado))return null;
 const r=lerProjecaoCompactaLab(id,{...d,situacao:'novo',versao:1,atualizadoEm:d.criadoEm},scope);
 return r?{...r,situacao:d.situacao,versao:d.versao,atualizadoEmMs:atual}:null;
}
const ordenar=x=>Array.isArray(x)?x.map(ordenar):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,ordenar(x[k])])):x;
const igual=(a,b)=>JSON.stringify(ordenar(a))===JSON.stringify(ordenar(b));
const falha=codigo=>({tipo:'bloqueado',codigo,escritas:[]});
export async function planejarPromocaoIntegrada({tenant,pedidoId,admin,adminDoc,politica,controle,sessao,resumo,fechamentoCF=null,provisorio:d,reserva,oficial,operacional:o,financeira:f,eventos,avisos,catalogo,agora,freteAutorizado,deliveryCF=null,eventosDelivery=[],marcaCancelamento=null}){
 try{
  if(!idPedidosValido(admin?.uid)||adminDoc?.role!=='admin'||adminDoc.ativo!==true)return falha('admin');
  if(politica?.ativa!==false||!Number.isSafeInteger(politica.versao)||!Number.isSafeInteger(d?.versaoPolitica)||d.versaoPolitica>=politica.versao||d.versaoPolitica<2)return falha('politica');
  if(oficial!==null||d?.conciliacao||d?.estadoConciliacao!=='pendente'||reserva?.rota!=='contingencia'||reserva.atorUid!==d.criadoPorUid)return falha('identidade_ou_repeticao');
  let sid,r;
  if(sessao?.situacao==='fechado'){
   // O fechamento selou contadores e ticket final. Nunca usar contadores do caixa novo.
   sid=sessao.sessaoId;r=marcadorCaixaCF(tenant,sessao,fechamentoCF);
   if(!r||!Number.isInteger(controle?.versao)||controle.versao<sessao.versaoAbertura+1||controle.versao===sessao.versaoAbertura+1&&(controle.sessaoId!==sid||controle.situacao!=='fechado')||fechamentoCF.versaoPolitica>=politica.versao||d.versaoPolitica>fechamentoCF.versaoPolitica)return falha('caixa');
  }else{
   const n=planejarNumeroPedido(tenant,pedidoId,controle,sessao);sid=n.vinculo.caixaSessaoId;r=normalizarContadores3F(tenant,resumo);
   if(!r||Object.values(r.totais).reduce((s,v)=>s+v,0)!==sessao.ultimoNumeroPedido)return falha('caixa');
  }
  if(d.caixaSessaoId!==sid||!Number.isInteger(d.numeroPedido)||d.numeroPedido<1||d.numeroPedido>sessao.ultimoNumeroPedido)return falha('caixa');
  const v4=o?.situacao==='cancelado'&&o.versao===4;
  const fim=dataPedidoMs(o?.atualizadoEm),fechado=dataPedidoMs(sessao.fechadoEm);
  const aposFechamento=sessao.situacao==='fechado'&&fim>fechado;
  if(v4&&(!marcaCancelamento||marcaCancelamento.pedidoId!==pedidoId||marcaCancelamento.caixaSessaoId!==sid||marcaCancelamento.versao!==4||marcaCancelamento.provisoria!==true||marcaCancelamento.origemFechada!==aposFechamento||dataPedidoMs(marcaCancelamento.atualizadoEm)!==fim))return falha('cancelamento_entrega');
  const op=lerProjecaoTransicao(pedidoId,o,{tenant,sessao:sid,particao:'operacional'}),fin=lerProjecaoTransicao(pedidoId,f,{tenant,sessao:sid,particao:'financeira'});
  const {estimativa,...fSemEstimativa}=f??{};
  if(!op||!fin||!Object.hasOwn(estados,o.situacao)||!igual(o,fSemEstimativa)||o.numeroPedido!==d.numeroPedido||!r.totais[v4&&aposFechamento?'finalizado':o.situacao])return falha('projecoes');
  const t=dataPedidoMs(d.criadoEm);
  if(!Number.isFinite(t)||!Number.isFinite(fim)||sessao.situacao==='fechado'&&(t<dataPedidoMs(sessao.abertoEm)||aposFechamento&&!v4)||!(agora instanceof Date)||!Number.isFinite(+agora)||fim>+agora)return falha('tempo');
  const inicial=x=>({...x,situacao:'novo',versao:1,atualizadoEm:d.criadoEm});
  const c=await conferirConteudoProvisorio({tenant,pedidoId,provisorio:d,operacional:inicial(o),financeira:inicial(f),catalogo,freteAutorizado});
  if(c.situacao!=='conteudo_conferido')return falha('conteudo_divergente');
  if(!Array.isArray(eventos)||eventos.length!==o.versao-1||!(avisos instanceof Map))return falha('historico');
  const p=validarSolicitacaoCriacaoV2(d.solicitacao),itens=p.itens.map(i=>calcularLinhaAutorizada(catalogo.get(i.itemId),i,new Date(t))),totalCentavos=conferirPrecosCriacaoV2(p,itens,freteAutorizado),pagamento=projetarIntencaoPagamentoV2(p,totalCentavos);
  const base=`estabelecimentos/${tenant}`,path=(col,id=pedidoId)=>`${base}/${col}/${id}`,of=path('pedidos');
  const avisoInicial=materializarAvisoNovo3H2(pedidoId,inicial(o),{tipo:'criacao',versao:1,proxima:'novo'});
  if(!igual(avisos.get(path(COLECAO_NOVOS,avisoInicial.id)),{...avisoInicial.dados,descricao:'Pedido registrado em contingência',criadoEm:d.criadoEm}))return falha('avisos');
  let anterior='novo',ultimo=t,cancelamento={},finalizadoEm=null;
  for(const [i,e] of eventos.entries()){
   const ms=dataPedidoMs(e?.criadoEm),definitivo=v4&&i===2&&e?.acao==='cancelar';
   const alvo=proximaSituacaoPedido(anterior,e?.acao==='aceitar'?'confirmar':e?.acao,definitivo?CONTEXTO_CANCELAMENTO_ENTREGA:undefined);
   if(!e||Object.keys(e).sort().join(',')!=='acao,anterior,atorUid,comentario,criadoEm,motivo,perfil,proxima,tipo,versao'||e.tipo!=='operacao'||!['aceitar','finalizar','cancelar'].includes(e.acao)||!idPedidosValido(e.atorUid)||!['cozinha','atendimento'].includes(e.perfil)||e.versao!==i+2||e.anterior!==anterior||!alvo||alvo!==e.proxima||!Number.isFinite(ms)||ms<ultimo||ms>fim)return falha('historico');
   if(e.acao==='cancelar'){if(definitivo?(e.motivo!==MOTIVO_CANCELAMENTO_ENTREGA||e.atorUid!==marcaCancelamento.atorUid||typeof e.comentario!=='string'||!e.comentario.trim()||e.comentario.length>300):!cancelamentoValido(e))return falha('historico');cancelamento={motivoCancelamento:e.motivo,comentarioCancelamento:e.comentario};}else if(e.motivo!==''||e.comentario!=='')return falha('historico');
   const a=materializarAvisoOperacional3H2B1(pedidoId,{...o,situacao:alvo,versao:e.versao},e),dados={...a.dados,criadoEm:e.criadoEm};
   const opAviso=avisos.get(path(COLECAO_NOVOS,a.id));
   const refinado={...materializarAvisoOperacionalRefinado(pedidoId,{...o,situacao:alvo,versao:e.versao},e).dados,criadoEm:e.criadoEm};
   if((!igual(opAviso,dados)&&!igual(opAviso,refinado))||(['finalizado','cancelado'].includes(alvo)&&!igual(avisos.get(path(COLECAO_AVISOS,a.id)),{...dados,perfil:e.perfil})))return falha('avisos');
   if(alvo==='finalizado')finalizadoEm=ms;
   anterior=alvo;ultimo=ms;
  }
  if(anterior!==o.situacao||ultimo!==fim)return falha('historico');
  const hashIntencao=await hashRegistro(intencaoCanonicaV2(p));
  const registro={esquema:1,versaoContrato:2,estabelecimentoId:tenant,situacao:anterior,versao:o.versao,origem:'atendimento',moeda:'BRL',criadoPorUid:d.criadoPorUid,chaveIdempotencia:p.chaveIdempotencia,hashIntencao,totalCentavos,atendimento:p.atendimento,pagamento,itens,...(freteAutorizado?{frete:freteAutorizado}:{}),origemRegistro:'contingencia',conciliadoPorUid:admin.uid,numeroPedido:d.numeroPedido,caixaSessaoId:sid,criadoEm:d.criadoEm,atualizadoEm:o.atualizadoEm,...cancelamento};
  if(validarEstruturaPedido(registro).length)return falha('snapshot');
  let entrega=null;
 if(p.atendimento.tipo==='entrega'){
  if(!freteAutorizado||!deliveryCF)return falha('delivery_pendente');
  try{
   const esperado=criarDeliveryCF(pedidoId,p,sid,d.numeroPedido,d.versaoPolitica);
   entrega=conferirDeliveryCF(deliveryCF,esperado,finalizadoEm,+agora,eventosDelivery);
   if(v4){
    const log=eventosDelivery.at(-1),comercial=eventos.at(-1);
    if(deliveryCF.estado.status!=='cancelado'||log?.acao!=='cancelar'||log.uid!==comercial.atorUid||log.motivo!==comercial.comentario||Math.abs(log.em-fim)>120000||aposFechamento&&finalizadoEm>fechado)return falha('delivery_pendente');
   }
   if(anterior==='cancelado'?deliveryCF.estado.status!==(v4?'cancelado':'anulado'):anterior!=='finalizado'&&deliveryCF.estado.status!=='preparo')return falha('delivery_pendente');
   if(entrega)entrega={...entrega,total:totalCentavos,frete:freteAutorizado.valorCentavos};
  }catch{return falha('delivery_pendente');}
 }else if(deliveryCF!==null)return falha('delivery_pendente');
 const proj=projetarPedido3B(tenant,pedidoId,registro),write=(caminho,dados,operacao)=>({caminho,dados,operacao});
  return {tipo:'promocao_integrada',pedidoId,situacao:anterior,numeroPedido:d.numeroPedido,escritas:[write(of,registro,'criar'),write(`${of}/eventos/criacao`,{tipo:'criacao',acao:'criar',atorUid:d.criadoPorUid,versao:1,anterior:null,proxima:'novo',totalCentavos,origemRegistro:'contingencia',conciliadoPorUid:admin.uid,numeroPedido:d.numeroPedido,caixaSessaoId:sid,criadoEm:d.criadoEm},'criar'),...eventos.map(e=>write(`${of}/eventos/operacao-${e.versao}`,structuredClone(e),'criar')),write(path('pedidosOperacionais'),proj.operacional,'substituir_existente'),write(path('pedidosOperacionaisValores'),proj.valores,'substituir_existente'),...(entrega?[write(path('deliveryEntregas'),entrega,'criar')]:[]),...(deliveryCF?[...eventosDelivery.map((_,i)=>write(path(COLECAO_DELIVERY_CF)+'/eventos/'+(i+1),{},'excluir')),write(path(COLECAO_DELIVERY_CF),{},'excluir')]:[]),write(path('pedidosContingencia'),{estadoConciliacao:'conciliado',conciliacao:{situacao:'conciliado',codigo:'ok',atorUid:admin.uid,hashIntencao}},'atualizar')]};
 }catch{return falha('snapshot_inconsistente');}
}

/** Recebe apenas identidade autenticada e IDs; snapshots nunca vêm do navegador.
 * O chamador é responsável pelo fechamento da transação, inclusive em erro.
 * A rota HTTP permanece desabilitada por padrão; depende de Rules definitivas e leitor Web.
 */
export async function reconciliarContingenciaIntegrada(tx,admin,entrada,{piloto,uidResponsavel,agora=new Date(),registrarDivergencia=false}={}){
 const {estabelecimentoId:tenant,pedidoId}=validarReconciliacaoContingencia(entrada);
 const negar=()=>{throw new FalhaPedido(403,'Administrador não autorizado.','nao_autorizado');};
 const conflito=()=>{throw new FalhaPedido(409,'Pedido provisório exige conferência. Preserve a pendência.','registro_indeterminado');};
 if(tenant!==piloto||!idPedidosValido(admin?.uid)||!idPedidosValido(uidResponsavel))negar();
 const b=`estabelecimentos/${tenant}`,path=(c,id=pedidoId)=>`${b}/${c}/${id}`,prov=path('pedidosContingencia'),of=path('pedidos');
 const [adminDoc,politica,provisorio,reserva,oficial,operacional,financeira,controle,resumo,e,plano]=await tx.ler([`coreAdmins/${admin.uid}`,'infraestrutura/pedidosContingencia',prov,path('reservasPedidos'),of,path('pedidosOperacionais'),path('pedidosOperacionaisValores'),path('caixaControle','atual'),path('pedidosResumo','contadores'),b,`planosWeb/${tenant}`]);
 if(adminDoc?.role!=='admin'||adminDoc.ativo!==true)negar();
 if(politica?.ativa!==false||!Number.isSafeInteger(politica.versao)||politica.versao<1)conflito();
 if(!provisorio||provisorio.estabelecimentoId!==tenant||provisorio.criadoPorUid!==uidResponsavel||reserva?.rota!=='contingencia'||reserva.atorUid!==uidResponsavel)conflito();
 if(provisorio.estadoConciliacao==='divergente'){
  const c=provisorio.conciliacao;
  if(oficial!==null||c?.situacao!=='divergente'||c.codigo!=='conteudo_divergente'||!idPedidosValido(c.atorUid)||!Number.isFinite(dataPedidoMs(c.processadoEm)))conflito();
  return {pedidoId,situacao:'divergente',codigo:c.codigo,repetido:true};
 }
 if(provisorio.estadoConciliacao==='conciliado'){
  const c=provisorio.conciliacao;
  let original;try{original=validarSolicitacaoCriacaoV2(provisorio.solicitacao);}catch{conflito();}
  if(original.estabelecimentoId!==tenant||await identidadePedido(tenant,uidResponsavel,original.chaveIdempotencia)!==pedidoId||await hashRegistro(intencaoCanonicaV2(original))!==c?.hashIntencao)conflito();
  if(c?.situacao!=='conciliado'||!oficial||oficial.hashIntencao!==c.hashIntencao||oficial.criadoPorUid!==uidResponsavel||oficial.origemRegistro!=='contingencia'||oficial.numeroPedido!==provisorio.numeroPedido||oficial.caixaSessaoId!==provisorio.caixaSessaoId||!Object.hasOwn(estados,oficial.situacao)||!estados[oficial.situacao].includes(oficial.versao)||validarEstruturaPedido(oficial).length)conflito();
  if(original.atendimento.tipo==='entrega'){
   const [stage,entrega]=await tx.ler([path(COLECAO_DELIVERY_CF),path('deliveryEntregas')]);
   if(stage!==null||((oficial.situacao==='finalizado'||oficial.situacao==='cancelado'&&oficial.versao===4)&&(!entrega||entrega.id!==pedidoId||entrega.caixaId!==oficial.caixaSessaoId||oficial.situacao==='cancelado'&&entrega.status!=='cancelado')))conflito();
  }
  const p=projetarPedido3B(tenant,pedidoId,oficial);
  if(!igual(operacional,p.operacional)||!igual(financeira,p.valores))conflito();
  return {pedidoId,situacao:'conciliado',codigo:'ok',repetido:true};
 }
 if(oficial!==null||provisorio.estadoConciliacao!=='pendente'||!operacional||!Object.hasOwn(estados,operacional.situacao)||!estados[operacional.situacao].includes(operacional.versao)||!idPedidosValido(provisorio.caixaSessaoId)||!FUSOS_CARDAPIO.includes(plano?.fusoHorario)||plano.estabelecimentoId!==tenant)conflito();
 const [sessao,vinculo]=await tx.ler([path('caixas',provisorio.caixaSessaoId),`acessosWeb/${uidResponsavel}`]);
 const fechamentoCF=sessao?.situacao==='fechado'?(await tx.ler([path('caixaFechamentos',provisorio.caixaSessaoId)]))[0]:null;
 if(vinculo?.uid!==uidResponsavel||vinculo.revogado===true||vinculo.gestaoWeb===true||!avaliarPermissaoPedido({autenticacao:{uid:uidResponsavel,email:vinculo?.email},vinculo,estabelecimento:e,plano},tenant,'criar').permitido)conflito();
 let pedido;try{pedido=validarSolicitacaoCriacaoV2(provisorio.solicitacao);}catch{conflito();}
 const ids=[...new Set(pedido.itens.map(i=>i.itemId))];
 const catalogo=new Map(ids.map((id,i)=>[id,null]));
 const itens=await tx.ler(ids.map(id=>path('cardapioItens',id)));
 for(const [i,id] of ids.entries()){
  // Piloto real: a revisão da data do pedido é obrigatória. Dados legados
  // sem prova temporal geram divergência, não um preço presumido.
  if(tenant==='0MDFf7OZb2iDZSBPABP5'&&typeof tx.buscarItemHistorico==='function'){try{catalogo.set(id,await itemNaData(tx,tenant,id,itens[i],provisorio.criadoEm));}catch{catalogo.set(id,null);}}
  else catalogo.set(id,itens[i]);
 }
 const versoes=Array.from({length:operacional.versao-1},(_,i)=>i+2);
 const eventos=versoes.length?await tx.ler(versoes.map(v=>`${prov}/eventos/operacao-${v}`)):[];
 const caminhosAvisos=[path(COLECAO_NOVOS,`${pedidoId}-1`),...versoes.map(v=>path(COLECAO_NOVOS,`${pedidoId}-${v}`)),...eventos.filter(e=>['finalizado','cancelado'].includes(e?.proxima)).map(e=>path(COLECAO_AVISOS,`${pedidoId}-${e.versao}`))];
 const avisosLidos=await tx.ler(caminhosAvisos),avisos=new Map(caminhosAvisos.map((p,i)=>[p,avisosLidos[i]]));
 let freteAutorizado,deliveryCF=null,eventosDelivery=[];
 if(pedido.atendimento.tipo==='entrega'){
  const [provisoria,anteriorEntrega]=await tx.ler([path(COLECAO_DELIVERY_CF),path('deliveryEntregas')]);
  if(!provisoria||anteriorEntrega!==null)conflito();
  deliveryCF=provisoria;
  if(!Number.isSafeInteger(deliveryCF.revisao)||deliveryCF.revisao<0||deliveryCF.revisao>100)conflito();
  const caminhos=Array.from({length:deliveryCF.revisao},(_,i)=>path(COLECAO_DELIVERY_CF)+'/eventos/'+(i+1));
  for(let i=0;i<caminhos.length;i+=44)eventosDelivery.push(...await tx.ler(caminhos.slice(i,i+44)));if(eventosDelivery.some(e=>!e))conflito();
  try{const linhas=pedido.itens.map(i=>calcularLinhaAutorizada(catalogo.get(i.itemId),i,new Date(dataPedidoMs(provisorio.criadoEm))));const f=pedido.conferencia.frete;
   const avulso=f?.tipo==='avulso'?{valorCentavos:f.valorCentavos,tempoMin:f.tempoMin,tempoMax:f.tempoMax}:undefined;
   // O histórico imutável registra a fonte anterior à alteração.
   // Não permita usar uma tarifa que já havia expirado quando o pedido nasceu.
   const [hist]=await tx.ler([path('deliveryFretesHistorico',String(f?.revisao))]);
   let fonte;
   if(hist){
    if(!Number.isFinite(dataPedidoMs(hist.encerradoEm))||dataPedidoMs(hist.encerradoEm)<dataPedidoMs(provisorio.criadoEm)||(hist.tabela?.revisao??0)!==f.revisao)conflito();
    fonte=hist;
   }
   freteAutorizado=await cotarFretePedido(tx,tenant,pedido.atendimento,linhas.reduce((s,i)=>s+i.subtotalCentavos,0),{fonte,avulso,autorUid:provisorio.criadoPorUid});}catch{conflito();}
 }
 const marcaCancelamento=operacional.versao===4?(await tx.ler([path('cancelamentosEntrega')]))[0]:null;
 const l=await planejarPromocaoIntegrada({tenant,pedidoId,admin,adminDoc,politica,controle,sessao,resumo,fechamentoCF,provisorio,reserva,oficial,operacional,financeira,eventos,avisos,catalogo,agora,freteAutorizado,deliveryCF,eventosDelivery,marcaCancelamento});
 if(l.tipo!=='promocao_integrada'){
  if(registrarDivergencia){
   // Somente conteúdo comercial divergente é terminal na análise atual.
   // Inconsistências de caixa, tempo, projeção, histórico ou aviso continuam
   // pendentes e retornam conflito; não tirar da fila de conferência.
   if(l.codigo!=='conteudo_divergente'||provisorio.conciliacao!==undefined)conflito();
   await tx.reconciliarAtomico(prov,{situacao:'divergente',codigo:l.codigo,atorUid:admin.uid},undefined,true);
   return {pedidoId,situacao:'divergente',codigo:l.codigo,repetido:false};
  }
  return {pedidoId,situacao:'divergente',codigo:l.codigo,repetido:false,pendenciaPreservada:true};
 }
 // Confere ausência de todos os eventos canônicos antes de escrever.
 const anteriores=await tx.ler(l.escritas.filter(w=>w.caminho.startsWith(`${of}/eventos/`)).map(w=>w.caminho));
 if(anteriores.some(x=>x!==null))conflito();
 await tx.promoverIntegradoAtomico(tenant,pedidoId,l.escritas);
 return {pedidoId,situacao:'conciliado',codigo:'ok',repetido:false};
}
