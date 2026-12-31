/**
 * Mobbi — Etapa 4.1B. Contrato de DOMÍNIO puro de Pedidos (não faz I/O).
 * IMPORTANTÍSSIMO: validação de formato NÃO valida preço do Cardápio, vínculo,
 * disponibilidade ou identidade do usuário. Só o backend da 4.1C poderá
 * recalcular e gravar pedidos; os clientes permanecem sem escrita nas Rules.
 */
import {fretePedidoValido} from '../delivery/frete-pedido.model.mjs';
export const PEDIDOS_ESQUEMA = 1;
export const PEDIDOS_SITUACOES = Object.freeze(['novo','confirmado','finalizado','cancelado']);
export const PEDIDOS_PAGAMENTOS = Object.freeze(['nao_informado','a_confirmar','confirmado','estornado']);
export const PEDIDOS_ACOES = Object.freeze(['consultar','criar','confirmar','finalizar','cancelar']);
export const PEDIDOS_MAX_LINHAS = 40;
export const PEDIDOS_MAX_QTD_LINHA = 99;
export const PEDIDOS_MAX_TOTAL_CENTAVOS = 99_999_999;
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const EMAIL = /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/;
const transicoes = Object.freeze({
  novo:Object.freeze({confirmar:'confirmado',cancelar:'cancelado'}),
  confirmado:Object.freeze({finalizar:'finalizado',cancelar:'cancelado'}),
  finalizado:Object.freeze({}),
  cancelado:Object.freeze({}),
});

export function idPedidosValido(valor) {return typeof valor==='string' && ID.test(valor);}
export function caminhoColecaoPedidos(estabelecimentoId) {
  if(!idPedidosValido(estabelecimentoId))throw new Error('Identificador de estabelecimento inválido.');
  return `estabelecimentos/${estabelecimentoId}/pedidos`;
}
export function caminhoDocumentoPedido(estabelecimentoId,pedidoId) {
  if(!idPedidosValido(pedidoId))throw new Error('Identificador de pedido inválido.');
  return `${caminhoColecaoPedidos(estabelecimentoId)}/${pedidoId}`;
}
export function caminhoEventoPedido(estabelecimentoId,pedidoId,eventoId) {
  if(!idPedidosValido(eventoId))throw new Error('Identificador de evento inválido.');
  return `${caminhoDocumentoPedido(estabelecimentoId,pedidoId)}/eventos/${eventoId}`;
}

/** Contexto excepcional: cancelamento definitivo da entrega pela Gestão de entregas.
 * Libera finalizado -> cancelado apenas nesse comando; não é transição genérica. */
export const CONTEXTO_CANCELAMENTO_ENTREGA='cancelamento-entrega';
/** Transição pura de estado da COMANDA; não modifica pagamento, entrega ou itens. */
export function proximaSituacaoPedido(situacao,acao,contexto=null) {
  if(typeof situacao!=='string' || typeof acao!=='string')return null;
  if(contexto===CONTEXTO_CANCELAMENTO_ENTREGA&&situacao==='finalizado'&&acao==='cancelar')return 'cancelado';
  return transicoes[situacao]?.[acao] ?? null;
}
export function situacaoPedidoTerminal(situacao) {
  return situacao==='finalizado' || situacao==='cancelado';
}

/**
 * Controle de acesso defensivo para reutilizar no backend FUTURO.
 * O parâmetro `contexto` só é confiável se o backend construir os campos
 * após verificar Firebase Auth e ler vínculo, estabelecimento e plano do Firestore.
 * NÃO aplicar esta função a objetos fornecidos pelo navegador como autorização.
 * A 4.1B NÃO autoriza colaboradores: `funcao` é texto livre, não permissão.
 */
export function avaliarPermissaoPedido(contexto,estabelecimentoId,acao) {
  const negar=motivo=>({permitido:false,motivo});
  if(!idPedidosValido(estabelecimentoId) || !PEDIDOS_ACOES.includes(acao))return negar('solicitacao_invalida');
  if(!contexto || typeof contexto!=='object')return negar('sem_sessao');
  const {autenticacao,vinculo,estabelecimento,plano}=contexto;
  if(!autenticacao || !vinculo || !estabelecimento || !plano)return negar('sem_validacao_remota');
  if(!idPedidosValido(autenticacao.uid) || typeof autenticacao.email!=='string' || !EMAIL.test(autenticacao.email) || autenticacao.email!==autenticacao.email.toLowerCase())return negar('sem_sessao');
  if(vinculo.uid!==autenticacao.uid || vinculo.email!==autenticacao.email || vinculo.ativo!==true || vinculo.estabelecimentoId!==estabelecimentoId)return negar('vinculo_invalido');
  if(estabelecimento.situacao!=='ativo' || !['essencial','plus','pro'].includes(estabelecimento.plano))return negar('estabelecimento_inativo');
  if(plano.estabelecimentoId!==estabelecimentoId || plano.plano!==estabelecimento.plano)return negar('plano_invalido');
  if(vinculo.papel!=='responsavel')return negar('papel_sem_permissao');
  return {permitido:true,motivo:null};
}

/**
 * Verificação ESTRUTURAL de um documento de pedido JÁ calculado pelo backend.
 * Não substitui conferência de preços e opções contra o Cardápio persistido.
 * Datas Firestore, auditoria e imutabilidade serão verificadas transacionalmente
 * pelo motor da 4.1C; aqui não há acesso ao banco nem dependências externas.
 */
export function validarEstruturaPedido(registro) {
  const erros=[];
  const falha=(campo)=>erros.push(campo);
  if(!registro || typeof registro!=='object' || Array.isArray(registro))return ['pedido'];
  if(registro.esquema!==PEDIDOS_ESQUEMA)falha('esquema');
  if(!idPedidosValido(registro.estabelecimentoId))falha('estabelecimentoId');
  if(!PEDIDOS_SITUACOES.includes(registro.situacao))falha('situacao');
  if(registro.origem!=='atendimento')falha('origem');
  if(registro.moeda!=='BRL')falha('moeda');
  if(!idPedidosValido(registro.criadoPorUid))falha('criadoPorUid');
  if(typeof registro.chaveIdempotencia!=='string' || !/^[A-Za-z0-9_-]{16,128}$/.test(registro.chaveIdempotencia))falha('chaveIdempotencia');
  if(!Number.isSafeInteger(registro.versao) || registro.versao<1)falha('versao');
  if(!Number.isSafeInteger(registro.totalCentavos) || registro.totalCentavos<0 || registro.totalCentavos>PEDIDOS_MAX_TOTAL_CENTAVOS)falha('totalCentavos');
  if(!registro.pagamento || typeof registro.pagamento!=='object' || Array.isArray(registro.pagamento) || !PEDIDOS_PAGAMENTOS.includes(registro.pagamento.situacao))falha('pagamento.situacao');
  if(!Array.isArray(registro.itens) || registro.itens.length<1 || registro.itens.length>PEDIDOS_MAX_LINHAS){falha('itens');return erros;}
  let total=0;
  for(let i=0;i<registro.itens.length;i++){
    const linha=registro.itens[i],p=`itens[${i}]`;
    if(!linha || typeof linha!=='object' || Array.isArray(linha)){falha(p);continue;}
    if(!idPedidosValido(linha.itemId))falha(`${p}.itemId`);
    if(typeof linha.nome!=='string' || linha.nome.trim().length<2 || linha.nome.length>120)falha(`${p}.nome`);
    if(!Number.isSafeInteger(linha.quantidade) || linha.quantidade<1 || linha.quantidade>PEDIDOS_MAX_QTD_LINHA)falha(`${p}.quantidade`);
    if(!Number.isSafeInteger(linha.unitarioCentavos) || linha.unitarioCentavos<0 || linha.unitarioCentavos>PEDIDOS_MAX_TOTAL_CENTAVOS)falha(`${p}.unitarioCentavos`);
    if(!Number.isSafeInteger(linha.subtotalCentavos) || linha.subtotalCentavos<0 || linha.subtotalCentavos>PEDIDOS_MAX_TOTAL_CENTAVOS)falha(`${p}.subtotalCentavos`);
    if(!Array.isArray(linha.escolhas) || linha.escolhas.length>24)falha(`${p}.escolhas`);
    else for(let j=0;j<linha.escolhas.length;j++){
      const escolha=linha.escolhas[j];
      if(!escolha || typeof escolha!=='object' || Array.isArray(escolha) || !idPedidosValido(escolha.id) || typeof escolha.nome!=='string' || escolha.nome.length<1 || escolha.nome.length>120)falha(`${p}.escolhas[${j}]`);
    }
    if(Number.isSafeInteger(linha.quantidade) && Number.isSafeInteger(linha.unitarioCentavos) && Number.isSafeInteger(linha.subtotalCentavos)){
      const calculado=linha.quantidade*linha.unitarioCentavos;
      if(!Number.isSafeInteger(calculado) || calculado!==linha.subtotalCentavos)falha(`${p}.subtotalDivergente`);
      total+=linha.subtotalCentavos;
    }
  }
  if(registro.frete!==undefined){if(registro.atendimento?.tipo!=='entrega'||!fretePedidoValido(registro.frete))falha('frete');else total+=registro.frete.valorCentavos;}
  if(!Number.isSafeInteger(total) || total!==registro.totalCentavos)falha('somaDivergente');
  return erros;
}

/** Registro de transição imutável: a gravação atômica será função do backend. */
export function validarEventoPedido(evento) {
  const erros=[];
  if(!evento || typeof evento!=='object' || Array.isArray(evento))return ['evento'];
  if(!idPedidosValido(evento.atorUid))erros.push('atorUid');
  if(!Number.isSafeInteger(evento.versao) || evento.versao<2)erros.push('versao');
  if(!PEDIDOS_SITUACOES.includes(evento.anterior))erros.push('anterior');
  if(proximaSituacaoPedido(evento.anterior,evento.acao)!==evento.proxima)erros.push('transicao');
  if(evento.acao==='cancelar'){
    if(typeof evento.motivo!=='string' || evento.motivo.trim().length<3 || evento.motivo.length>240)erros.push('motivo');
  }else if(evento.motivo!==undefined){erros.push('motivo');}
  return erros;
}
