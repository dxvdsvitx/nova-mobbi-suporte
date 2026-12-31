/** Integração 3H.2C: domínio compartilhado. A autorização de I/O pertence às Rules.
 * Nunca autoriza pagamentos nem substitui a conciliação comercial do Core. */
import {criarDeliveryCF,COLECAO_DELIVERY_CF} from '../delivery/delivery-contingencia.model.mjs';
import {materializarAvisoDelivery,COLECAO_EVENTOS_DELIVERY} from '../delivery/deliveryEventos.model.mjs';
import {prepararLoteContingenciaCiclo} from '../../../../../infra/cloudflare/pedidos/src/contingencia-ciclo-plano.mjs';
import {validarTransicao3CD} from '../../../../../infra/cloudflare/pedidos/src/transicoes-3cd.mjs';
import {compactarProjecaoLab,lerProjecaoCompactaLab} from './contingencia-projecao-compacta.model.mjs';
import {normalizarResumoPedido,dataPedidoMs} from './pedidosFila.model.mjs';
import {proximaSituacaoPedido} from './pedidos.model.mjs';
import {cancelamentoValido,motivosCancelamento} from './pedidosUx.model.mjs';
import {avaliarAcaoColaborador,permissoesDoVinculo,permissaoConcedida} from '../usuarios/permissoes.model.mjs';
import {normalizarContadores3F,transicionarContadores3F,CAMINHO_CONTADORES_3F} from './contadoresFila.model.mjs';
import {materializarAvisoOperacionalRefinado,COLECAO_NOVOS,COLECAO_AVISOS} from '../notificacoes/persistencia.model.mjs';
import {validarProjecao} from './contingencia-web.model.mjs';
const conflito=()=>Error('Operação não confirmada. Confira a fila e preserve a tentativa.');
export const ANCORA_CONTINGENCIA='contingenciaTransicoes/atual';
export async function prepararCriacaoIntegrada(tx,args){
 const l=await prepararLoteContingenciaCiclo(tx,args);if(l.tipo!=='lote_simulado')return l;
 const scope={tenant:args.piloto,sessao:l.caixaSessaoId};
 return {...l,escritas:[...l.escritas.map(w=>{
  const c=w.caminho.split('/').at(-2);
  if(c==='pedidosOperacionais'||c==='pedidosOperacionaisValores')return {...w,dados:compactarProjecaoLab(l.pedidoId,w.dados,{...scope,particao:c==='pedidosOperacionais'?'operacional':'financeira'})};
  if(c==='notificacoesNovosPedidos')return {...w,dados:{...w.dados,descricao:'Pedido registrado em contingência'}};
  return w;
 }),...(args.corpo.atendimento.tipo==='entrega'?[{caminho:`estabelecimentos/${args.piloto}/${COLECAO_DELIVERY_CF}/${l.pedidoId}`,dados:criarDeliveryCF(l.pedidoId,args.corpo,l.caixaSessaoId,l.numeroPedido,args.politicaEsperada.versao),operacao:'criar',temposServidor:[]}]:[])]};
}
const estados={novo:[1],confirmado:[2],finalizado:[3],cancelado:[2,3,4]};
export function lerProjecaoIntegrada(id,d,tenant,particao){
 if(!d||d.estabelecimentoId!==tenant||d.origem!=='local'||!['operacional','financeira'].includes(particao))return null;
 if(d.esquemaProjecao===1)return normalizarResumoPedido(id,d,particao==='operacional');
 if(d.esquemaProjecao!==2||d.estadoConciliacao!=='pendente'||!estados[d.situacao]?.includes(d.versao))return null;
 const criado=dataPedidoMs(d.criadoEm),atual=dataPedidoMs(d.atualizadoEm);
 if(!Number.isFinite(criado)||!Number.isFinite(atual)||atual<criado||(d.versao===1&&atual!==criado))return null;
 const r=lerProjecaoCompactaLab(id,{...d,situacao:'novo',versao:1,atualizadoEm:d.criadoEm},{tenant,sessao:d.caixaSessaoId,particao});
 return r?{...r,situacao:d.situacao,versao:d.versao,atualizadoEmMs:atual}:null;
}
/** Uma previsão inválida não derruba a fila inteira. Exibir ticket isolado,
 * sem conteúdo não verificado e sem autorizar operação. */
export function lerProjecaoFilaIntegrada(id,d,tenant,particao){
 const r=lerProjecaoIntegrada(id,d,tenant,particao);if(r)return r;
 if(!d||d.esquemaProjecao!==2||d.estadoConciliacao!=='pendente'||d.estabelecimentoId!==tenant||d.origem!=='local'||!/^p_[a-f0-9]{48}$/.test(id)||!Object.hasOwn(estados,d.situacao)||!estados[d.situacao].includes(d.versao)||!Number.isInteger(d.numeroPedido)||d.numeroPedido<1||d.numeroPedido>2147483647||typeof d.caixaSessaoId!=='string'||! /^[a-f0-9-]{36}$/.test(d.caixaSessaoId))return null;
 return {id,caixaSessaoId:d.caixaSessaoId,numeroPedido:d.numeroPedido,situacao:d.situacao,versao:d.versao,criadoEmMs:dataPedidoMs(d.criadoEm),atualizadoEmMs:dataPedidoMs(d.atualizadoEm),estadoConciliacao:'pendente',inconsistente:true,itens:[],atendimento:null};
}
export function prepararTransicaoIntegrada({entrada,identidade,vinculo,convite,piloto,uidResponsavel,politica,resumo,operacional,preparo=null,agora}){
 const p=validarTransicao3CD(entrada,true),t=p.estabelecimentoId,id=p.pedidoId,a=identidade,v=vinculo;
 if(t!==piloto||!a||!v||a.uid!==v.uid||a.email!==v.email||v.estabelecimentoId!==t||v.ativo!==true||v.revogado===true)throw conflito();
 const dono=a.uid===uidResponsavel&&v.papel==='responsavel'&&v.gestaoWeb!==true;
 if(!dono&&!avaliarAcaoColaborador(v,convite,`pedidos.${p.acao}`,true).permitido)throw Error('Ação não autorizada.');
 const perfil=dono||permissaoConcedida(permissoesDoVinculo(v,convite),'pedidos.valores')?'atendimento':'cozinha';
 if(p.acao==='cancelar'&&!cancelamentoValido({...p,perfil}))throw Error('Cancelamento não autorizado.');
 const pol=validarProjecao(politica);if(!pol.ativa)throw conflito();
 const r=normalizarContadores3F(t,resumo),o=lerProjecaoIntegrada(id,operacional,t,'operacional');
 if(!r||!o||!o.caixaSessaoId||!o.numeroPedido||!estados[o.situacao]?.includes(o.versao)||o.versao!==p.versao||!(agora instanceof Date)||!Number.isFinite(+agora))throw conflito();
 const proxima=proximaSituacaoPedido(o.situacao,p.acao==='aceitar'?'confirmar':p.acao);if(!proxima)throw conflito();
 const patch={situacao:proxima,versao:p.versao+1,atualizadoEm:agora.toISOString()};
 const ev={tipo:'operacao',acao:p.acao,atorUid:a.uid,perfil,versao:patch.versao,anterior:o.situacao,proxima,motivo:p.motivo??'',comentario:p.comentario??'',criadoEm:patch.atualizadoEm};
 const compacta=operacional.esquemaProjecao===2;
 const entregaAntiga=o.atendimento.tipo==='entrega'&&!compacta;
 const terminal=['finalizado','cancelado'].includes(proxima),cancelou=proxima==='cancelado';
 const preparoValido=preparo?.esquema===1&&preparo.estabelecimentoId===t&&preparo.pedidoId===id&&preparo.caixaSessaoId===o.caixaSessaoId&&Number.isSafeInteger(preparo.prazoMin)&&preparo.prazoMin>=0&&preparo.prazoMin<=1440;
 if(entregaAntiga&&proxima==='finalizado'&&!preparoValido)throw Error('Dados desta entrega temporariamente indisponíveis. Atualize a fila.');
 const entregaPatch=entregaAntiga&&terminal&&preparoValido?(cancelou?{status:'anulado'}:{status:'disponivel',prontoEm:+agora,prazoEm:+agora+preparo.prazoMin*60000}):null;
 const base=`estabelecimentos/${t}`,path=(c,key=id)=>`${base}/${c}/${key}`;
 const write=(caminho,dados,operacao,temposServidor=[])=>({caminho,dados,operacao,temposServidor});
 const finPatch={...patch,...(!compacta&&cancelou?{motivoCancelamento:ev.motivo,comentarioCancelamento:ev.comentario}:{})};
 const opPatch={...patch,...(!compacta&&cancelou?{motivoCancelamento:motivosCancelamento('cozinha').includes(ev.motivo)?ev.motivo:'Cancelado pelo atendimento'}:{})};
 const aviso=materializarAvisoOperacionalRefinado(id,{...operacional,...patch},ev),avisoDados={...aviso.dados,criadoEm:patch.atualizadoEm};
 const avisoDelivery=proxima==='finalizado'&&o.atendimento?.tipo==='entrega'?materializarAvisoDelivery('nova_corrida',{id,estabelecimentoId:t,status:'disponivel',bairro:o.atendimento?.bairro,ticket:String(o.numeroPedido)},t):null;
 const {perfilAutor: _perfilAutor,...avisoFinanceiro}=avisoDados;
 // Pedidos oficiais: apenas estado/auditoria, sem reabrir intenção financeira.
 // A cozinha não lê documento canônico nem projeção financeira.
 return {tipo:'transicao_simulada',pedidoId:id,numeroPedido:o.numeroPedido,situacao:proxima,versao:patch.versao,escritas:[
  write(path('pedidosOperacionais'),opPatch,'atualizar',['atualizadoEm']),
  write(path('pedidosOperacionaisValores'),finPatch,'atualizar',['atualizadoEm']),
  ...(compacta&&o.atendimento.tipo==='entrega'&&terminal?[write(path(COLECAO_DELIVERY_CF),{'estado.status':proxima==='finalizado'?'disponivel':'anulado',...(proxima==='finalizado'?{prontoEm:+agora}:{})},'atualizar')]:[]),
  ...(!compacta?[write(path('pedidos'),finPatch,'atualizar',['atualizadoEm'])]:[]),
  ...(entregaPatch?['deliveryEntregas','deliveryOperacional'].map(c=>write(path(c),entregaPatch,'atualizar')):[]),
  write(`${base}/${CAMINHO_CONTADORES_3F}`,transicionarContadores3F(t,r,o.situacao,proxima),'substituir_existente'),
  write(`${path(compacta?'pedidosContingencia':'pedidos')}/eventos/operacao-${patch.versao}`,ev,'criar',['criadoEm']),
  write(path(COLECAO_NOVOS,aviso.id),avisoDados,'criar',['criadoEm']),
  ...(avisoDelivery?[write(`${base}/${COLECAO_EVENTOS_DELIVERY}/${avisoDelivery.id}`,{...avisoDelivery.dados,criadoEm:patch.atualizadoEm},'criar',['criadoEm'])]:[]),
  ...(terminal?[write(path(COLECAO_AVISOS,aviso.id),{...avisoFinanceiro,perfil},'criar',['criadoEm'])]:[]),
  write(`${base}/${ANCORA_CONTINGENCIA}`,{pedidoId:id,versao:patch.versao,revisao:r.revisao+1,atorUid:a.uid,politicaVersao:pol.versao,atualizadoEm:patch.atualizadoEm},'substituir_existente',['atualizadoEm'])
 ]};
}
