import {acumularMovimentoCaixa, pagamentoPresencialNaCriacao} from '../../../../apps/web/src/modules/financeiro/recebimentos.model.mjs';
import {reservaPromovidaValida} from './reserva-promovida.mjs';
/** 4.4B / V117 — criação V2, exclusivamente no backend.
 * Sem cron, contador global, cobrança, consulta ampla ou retry automático.
 */
import {FalhaPedido,calcularLinhaAutorizada} from './operacao.mjs';
import {validarSolicitacaoCriacaoV2,intencaoCanonicaV2,conferirPrecosCriacaoV2,projetarIntencaoPagamentoV2} from './contrato-criacao-v2.mjs';
import {FUSOS_CARDAPIO} from '../../../../apps/web/src/modules/cardapio/cardapio.model.mjs';
import {avaliarPermissaoPedido,idPedidosValido,validarEstruturaPedido,PEDIDOS_SITUACOES} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';

import {sessaoParaNumeracao,planejarNumeroPedido,vinculoNumeracao,FalhaNumeracao} from '../../../../apps/web/src/modules/caixa/caixa-numeracao.model.mjs';

import {freteAvulso} from '../../../../apps/web/src/modules/delivery/frete-pedido.model.mjs';
import {cotarFretePedido} from './delivery.mjs';
import {lerCiclo3H2,incrementarNovo3H2} from './ciclo-3h2.mjs';
import {projetarPedido3B} from '../../../../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';

export async function criarPedidoAutorizadoV2(tx,identidade,entrada,{agora=new Date(),hash,gerarId,numeracaoAtiva=false,integracao3H2=false,contingenciaIntegrada=false,financeiroAtivo=false,pixDemo=false,fretePedidoAtivo=false,uidResponsavel}={}){
  if(integracao3H2&&!numeracaoAtiva)throw Error('Integração exige numeração.');
  const p=validarSolicitacaoCriacaoV2(entrada);
  if(!idPedidosValido(identidade?.uid)||typeof identidade.email!=='string'||!identidade.email.includes('@'))throw new FalhaPedido(401,'Sessão inválida.','sem_sessao');
  if(typeof hash!=='function'||typeof gerarId!=='function')throw new Error('Adaptador de integridade indisponível.');
  const id=p.estabelecimentoId,base=`estabelecimentos/${id}`;
  const hashIntencao=await hash(intencaoCanonicaV2(p));
  // Mesmo identificador da V1 no mesmo tenant: não criar outro pedido ao migrar contrato.
  const pedidoId=await gerarId(`${identidade.uid}|${p.chaveIdempotencia}`);
  if(!/^p_[a-f0-9]{48}$/.test(pedidoId)||! /^[a-f0-9]{64}$/.test(hashIntencao))throw new Error('Integridade indisponível.');
  const local=`${base}/pedidos/${pedidoId}`;
  const autorizacao=await tx.ler([`acessosWeb/${identidade.uid}`,base,`planosWeb/${id}`,local,`${base}/reservasPedidos/${pedidoId}`]);
  if(!Array.isArray(autorizacao)||autorizacao.length!==5)throw new FalhaPedido(503,'Consulta de autorização incompleta.','leitura_incompleta');
  const [vinculo,estabelecimento,plano,existente,reserva]=autorizacao;
  if(!avaliarPermissaoPedido({autenticacao:identidade,vinculo,estabelecimento,plano},id,'criar').permitido)
    throw new FalhaPedido(403,'Sem autorização para criar pedidos neste estabelecimento.','nao_autorizado');
  if(integracao3H2&&(vinculo?.revogado===true||vinculo?.gestaoWeb===true))throw new FalhaPedido(403,'Sem autorização.','nao_autorizado');
  if(existente){
    if(existente.versaoContrato!==2||existente.estabelecimentoId!==id||existente.chaveIdempotencia!==p.chaveIdempotencia||existente.criadoPorUid!==identidade.uid||existente.hashIntencao!==hashIntencao)
      throw new FalhaPedido(409,'Esta chave de operação já foi utilizada para outro pedido.','chave_reutilizada');
    if(!PEDIDOS_SITUACOES.includes(existente.situacao)||existente.totalCentavos!==p.conferencia.totalEsperadoCentavos)
      throw new FalhaPedido(503,'Registro anterior precisa de conferência.','registro_indeterminado');
    if(integracao3H2){
      const promovido=existente.origemRegistro==='contingencia';
      const okReserva=promovido?(contingenciaIntegrada&&await reservaPromovidaValida(id,pedidoId,existente,reserva,(await tx.ler([`${base}/pedidosContingencia/${pedidoId}`]))[0])):reserva?.rota==='normal'&&reserva.atorUid===identidade.uid;
      if(!existente.caixaSessaoId||!Number.isInteger(existente.numeroPedido)||!okReserva)throw new FalhaPedido(409,'Registro anterior precisa de conferência.','registro_indeterminado');
      const [op,fin]=await tx.ler([`${base}/pedidosOperacionais/${pedidoId}`,`${base}/pedidosOperacionaisValores/${pedidoId}`]);
      let proj;try{proj=projetarPedido3B(id,pedidoId,existente);}catch{throw new FalhaPedido(409,'Registro anterior precisa de conferência.','registro_indeterminado');}
      const canon=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?`[${v.map(canon).join(',')}]`:`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
      if(canon(op)!==canon(proj.operacional)||canon(fin)!==canon(proj.valores))throw new FalhaPedido(409,'Registro anterior precisa de conferência.','registro_indeterminado');
    }
    return {pedidoId,situacao:existente.situacao,totalCentavos:existente.totalCentavos,repetido:true,...vinculoNumeracao(existente)};
  }
  if(reserva)throw new FalhaPedido(409,'Esta tentativa já está reservada. Confira o registro antes de continuar.','reserva_pedido_existente');
  if(!FUSOS_CARDAPIO.includes(plano.fusoHorario))throw new FalhaPedido(409,'O estabelecimento precisa concluir a configuração de horário antes de registrar pedidos. Contate o suporte.','fuso_pendente');
  let numeracao,ciclo;
  if(integracao3H2){
    const [politica]=await tx.ler(['infraestrutura/pedidosContingencia']);
    if(politica?.ativa!==false)throw new FalhaPedido(409,'Operação temporariamente indisponível. Atualize antes de repetir.','contingencia_ativa');
    ciclo=await lerCiclo3H2(tx,id,pedidoId);numeracao=ciclo.numeracao;
  }else if(numeracaoAtiva){
    try{
      const [controle]=await tx.ler([`${base}/caixaControle/atual`]);
      const sid=sessaoParaNumeracao(controle),path=`${base}/caixas/${sid}`;
      const [sessao]=await tx.ler([path]);
      numeracao={...planejarNumeroPedido(id,pedidoId,controle,sessao),path};
    }catch(e){if(e instanceof FalhaNumeracao)throw new FalhaPedido(409,e.message,e.codigo);throw e;}
  }
  const ids=[...new Set(p.itens.map(i=>i.itemId))];
  const documentos=await tx.ler(ids.map(itemId=>`${base}/cardapioItens/${itemId}`));
  if(!Array.isArray(documentos)||documentos.length!==ids.length)throw new FalhaPedido(503,'Consulta do Cardápio incompleta.','leitura_incompleta');
  const catalogo=new Map(ids.map((itemId,i)=>[itemId,documentos[i]]));
  const itens=p.itens.map(l=>{
    const item=catalogo.get(l.itemId);
    if(!item)throw new FalhaPedido(409,'O item não está mais no Cardápio. Atualize antes de confirmar.','item_ausente');
    return calcularLinhaAutorizada(item,l,agora);
  });
  let frete;
  if(p.atendimento.tipo==='entrega'&&fretePedidoAtivo){
    if(!integracao3H2||!p.conferencia.frete)throw new FalhaPedido(409,'Calcule o frete antes de registrar a entrega.','frete_alterado');
    const f=p.conferencia.frete,avulso=freteAvulso(f);
    if(avulso&&(identidade.uid!==uidResponsavel||f.autorUid!==identidade.uid))throw new FalhaPedido(403,'Frete avulso não autorizado.','nao_autorizado');
    frete=await cotarFretePedido(tx,id,p.atendimento,itens.reduce((s,l)=>s+l.subtotalCentavos,0),avulso?{avulso:{valorCentavos:f.valorCentavos,tempoMin:f.tempoMin,tempoMax:f.tempoMax},autorUid:identidade.uid}:undefined);
  }
  const totalCentavos=conferirPrecosCriacaoV2(p,itens,frete);
  const previsto=projetarIntencaoPagamentoV2(p,totalCentavos);
  const pagamento=financeiroAtivo&&integracao3H2?pagamentoPresencialNaCriacao(previsto,totalCentavos):previsto;
  if(pixDemo&&pagamento.situacao==='a_confirmar'&&pagamento.momento==='antes'&&pagamento.parcelas?.some(x=>x.metodo==='pix_online')&&pagamento.parcelas.length!==1)throw new FalhaPedido(400,'No DEMO, use Pix integral, sem divisão.','pix_demo_dividido');
  const registro={esquema:1,versaoContrato:2,estabelecimentoId:id,situacao:'novo',origem:'atendimento',moeda:'BRL',criadoPorUid:identidade.uid,
    chaveIdempotencia:p.chaveIdempotencia,hashIntencao,versao:1,totalCentavos,atendimento:p.atendimento,pagamento,itens,...(frete?{frete}:{}),...numeracao?.vinculo};
  if(validarEstruturaPedido(registro).length)throw new FalhaPedido(409,'Não foi possível validar o pedido calculado.','snapshot_invalido');
  // Evento mínimo: não duplicar PII, detalhes de pagamento ou payload no histórico.
  const evento={tipo:'criacao',acao:'criar',atorUid:identidade.uid,versao:1,anterior:null,proxima:'novo',totalCentavos,...numeracao?.vinculo};
  if(integracao3H2){
    // O relógio só permite construir a projeção; todos os timestamps escritos são REQUEST_TIME.
    const instante=agora.toISOString();
    const projecoes=projetarPedido3B(id,pedidoId,{...registro,criadoEm:instante,atualizadoEm:instante});
    let financeiro;
    if(pagamento.situacao==='confirmado'){
      const sid=registro.caixaSessaoId,mp=`${base}/financeiroCaixas/${sid}`;
      const [m]=await tx.ler([mp]);
      const ev={tipo:'financeiro',acao:'receber',atorUid:identidade.uid,versaoPedido:1,revisaoFinanceira:1,origemConfirmacao:'declarado_presencial',intencao:{parcelas:pagamento.parcelas.map(({metodo,valorCentavos})=>({metodo,valorCentavos}))},estabelecimentoId:id,pedidoId,numeroPedido:registro.numeroPedido,caixaOrigemId:sid,caixaMovimentoId:sid,totalCentavos,parcelas:pagamento.parcelas,anterior:'a_confirmar',proxima:'confirmado',pagamentoAnterior:previsto};
      financeiro={evento:ev,movimento:acumularMovimentoCaixa(id,sid,m,ev),existe:m!==null};
    }
    await tx.criarAtomico(local,registro,`${local}/eventos/criacao`,evento,'normal',numeracao,{projecoes,resumo:incrementarNovo3H2(ciclo.resumo),...(financeiro?{financeiro}:{})});
  }else await tx.criarAtomico(local,registro,`${local}/eventos/criacao`,evento,'normal',numeracao);
  return {pedidoId,situacao:'novo',totalCentavos,repetido:false,...numeracao?.vinculo};
}
