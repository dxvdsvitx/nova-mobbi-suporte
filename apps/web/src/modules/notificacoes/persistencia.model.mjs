import {vinculoCicloPedido} from './cicloVida.model.mjs';
import {DISPAROS} from './catalogo.model.mjs';
import {descreverPedidoAviso} from './apresentacao.model.mjs';
export const LIMITE_HISTORICO=50;
export const LIMITE_LIDOS=200;
export const COLECAO_AVISOS='notificacoesPedidos';
export const COLECAO_LEITURAS='notificacoesLeituras';
export const COLECAO_NOVOS='notificacoesNovosPedidos';
export const COLECAO_LEITURAS_NOVOS='notificacoesLeiturasNovos';
const idValido=id=>typeof id==='string'&&/^p_[a-f0-9]{48}-(?:[1-9]|[1-9][0-9]{1,3})$/.test(id);
// O servidor grava apenas o resumo financeiro autorizado, nunca o evento bruto.
export function materializarAviso(id,projecao,evento){
 if(!['finalizado','cancelado'].includes(evento.proxima))return null;
 const chave=`${id}-${evento.versao}`;
 if(!idValido(chave)||!Number.isInteger(evento.versao)||evento.versao<2||projecao.versao!==evento.versao||projecao.situacao!==evento.proxima)throw Error('Evento de notificação inconsistente.');
 const tipo=evento.proxima;
 const cicloVida=vinculoCicloPedido(projecao.caixaSessaoId??null);
 // Legados mantêm o formato 3ED (incluindo avisos já recuperados).
 return {id:chave,dados:{pedidoId:id,...(cicloVida.caixaSessaoId?{cicloVida}:{}),tipo,codigo:DISPAROS[tipo].codigo,referencia:Number.isInteger(projecao.numeroPedido)?`Pedido nº ${String(projecao.numeroPedido).padStart(3,'0')}`:`Pedido · ${id.slice(-8).toUpperCase()}`,descricao:descreverPedidoAviso(projecao,true).slice(0,1000),versao:evento.versao,perfil:evento.perfil==='cozinha'?'cozinha':'atendimento'}};
}
// 3H.2A: criação atômica do aviso de chegada. Sem valores ou dados privados.
// 3H.2B: coleção exclusiva de chegada para destinatários com aceite.
export function materializarAvisoNovo3H2(id,projecao,evento){
 if(!/^p_[a-f0-9]{48}$/.test(id)||evento?.tipo!=='criacao'||evento.proxima!=='novo'||evento.versao!==1||projecao?.situacao!=='novo'||projecao.versao!==1||!Number.isSafeInteger(projecao.numeroPedido)||projecao.numeroPedido<1||!projecao.caixaSessaoId)throw Error('Aviso de criação inconsistente.');
 const cicloVida=vinculoCicloPedido(projecao.caixaSessaoId);
 return {id:`${id}-1`,dados:{pedidoId:id,cicloVida,tipo:'novo',codigo:DISPAROS.novo.codigo,referencia:`Pedido nº ${String(projecao.numeroPedido).padStart(3,'0')}`,descricao:descreverPedidoAviso(projecao,false).slice(0,1000),versao:1,perfil:'atendimento'}};
}
export function normalizarAvisoPersistido(id,d){
 if(!idValido(id)||!d||!['finalizado','cancelado'].includes(d.tipo)||!Number.isInteger(d.versao)||d.versao<2||d.codigo!==DISPAROS[d.tipo].codigo||id!==`${d.pedidoId}-${d.versao}`||typeof d.referencia!=='string'||d.referencia.length>80||typeof d.descricao!=='string'||d.descricao.length>1000||!Number.isFinite(d.data))throw Error('Aviso inválido.');
 if(d.cicloVida!==undefined&&(d.cicloVida?.natureza!=='por-ciclo'||typeof d.cicloVida.caixaSessaoId!=='string'))throw Error('Vínculo de ciclo inválido.');
 const cicloVida=vinculoCicloPedido(d.cicloVida?.caixaSessaoId??null);
 return {id,pedidoId:d.pedidoId,cicloVida,tipo:d.tipo,codigo:d.codigo,data:d.data,referencia:d.referencia,descricao:d.descricao==='Pedido registrado em contingência'?'Novo pedido':d.descricao,...(d.tipo==='cancelado'&&['cozinha','atendimento'].includes(d.perfil)?{perfilAutor:d.perfil}:{})};
}
export function normalizarAvisoNovo3H2(id,d){
 if(!idValido(id)||!d||d.tipo!=='novo'||d.versao!==1||id!==`${d.pedidoId}-1`||d.codigo!==DISPAROS.novo.codigo||typeof d.referencia!=='string'||d.referencia.length>80||typeof d.descricao!=='string'||d.descricao.length>1000||!Number.isFinite(d.data)||d.cicloVida?.natureza!=='por-ciclo'||typeof d.cicloVida.caixaSessaoId!=='string'||!d.cicloVida.caixaSessaoId)throw Error('Aviso de chegada inválido.');
 const numero=Number(d.referencia.match(/^Pedido nº (\d+)$/)?.[1]);
 if(!Number.isSafeInteger(numero)||numero<1||numero>2147483647||d.referencia!==`Pedido nº ${String(numero).padStart(3,'0')}`)throw Error('Ticket do aviso inválido.');
 return {id,pedidoId:d.pedidoId,numeroPedido:numero,cicloVida:vinculoCicloPedido(d.cicloVida.caixaSessaoId),tipo:'novo',codigo:d.codigo,data:d.data,referencia:d.referencia,descricao:d.descricao==='Pedido registrado em contingência'?'Novo pedido':d.descricao};
}
export function mesclarLeituras(anteriores,novas,visiveis){
 const a=Array.isArray(anteriores)?anteriores.filter(idValido):[];
 const permitidas=new Set(visiveis.filter(idValido));
 // Prioriza IDs na janela visível, mantendo marcadores recentes fora dela.
 const ids=[...new Set([...a,...novas.filter(id=>permitidas.has(id))])];
 return [...ids.filter(id=>!permitidas.has(id)),...ids.filter(id=>permitidas.has(id))].slice(-LIMITE_LIDOS);
}
export function aplicarLeituras(eventos,lidos){const s=new Set(lidos);return eventos.map(a=>({...a,lida:s.has(a.id)}));}
// A primeira imagem confirmada e a primeira após perda de conexão são silenciosas.
export function criarDetectorPersistido(tipoSom='finalizado'){let conhecidos=null,maior=0;return {limpar(){conhecidos=null;maior=0;},receber(eventos){const novos=conhecidos?eventos.filter(e=>!conhecidos.has(e.id)&&e.data>=maior):[];conhecidos=new Set(eventos.map(e=>e.id));maior=Math.max(maior,...eventos.map(e=>e.data));return novos.filter(e=>e.tipo===tipoSom).sort((a,b)=>a.data-b.data).at(-1)??null;}};}

// 3H.2B.1: projeção operacional compartilhada, sem dados livres, pagamento ou PII.
export function materializarAvisoOperacional3H2B1(id,projecao,evento){
 const tipo=evento?.proxima;
 if(!['confirmado','finalizado','cancelado'].includes(tipo)||!/^p_[a-f0-9]{48}$/.test(id)||!Number.isSafeInteger(evento.versao)||evento.versao<2||projecao?.versao!==evento.versao||projecao.situacao!==tipo||!Number.isSafeInteger(projecao.numeroPedido)||projecao.numeroPedido<1||!projecao.caixaSessaoId)throw Error('Aviso operacional inconsistente.');
 const chave=`${id}-${evento.versao}`;
 if(!idValido(chave))throw Error('Versão de aviso inválida.');
 return {id:chave,dados:{pedidoId:id,cicloVida:vinculoCicloPedido(projecao.caixaSessaoId),tipo,codigo:DISPAROS[tipo].codigo,referencia:`Pedido nº ${String(projecao.numeroPedido).padStart(3,'0')}`,descricao:DISPAROS[tipo].titulo,versao:evento.versao,perfil:'atendimento'}};
}
// Refinamento: identifica apenas o perfil autorizado que cancelou, sem UID/PII/valores.
// Materializador anterior permanece para fixtures e conciliação de pedidos históricos.
export function materializarAvisoOperacionalRefinado(id,projecao,evento){
 const a=materializarAvisoOperacional3H2B1(id,projecao,evento);
 if(evento.proxima!=='cancelado')return a;
 if(!['cozinha','atendimento'].includes(evento.perfil))throw Error('Perfil de cancelamento inválido.');
 return {...a,dados:{...a.dados,perfilAutor:evento.perfil}};
}
export function normalizarAvisoOperacional3H2B1(id,d){
 if(d?.tipo==='novo')return normalizarAvisoNovo3H2(id,d);
 if(d&&Object.hasOwn(d,'perfilAutor')&&(d.tipo!=='cancelado'||!['cozinha','atendimento'].includes(d.perfilAutor)))throw Error('Perfil de cancelamento inválido.');
 if(!d||!['confirmado','finalizado','cancelado'].includes(d.tipo)||!idValido(id)||!Number.isSafeInteger(d.versao)||d.versao<2||id!==`${d.pedidoId}-${d.versao}`||d.codigo!==DISPAROS[d.tipo].codigo||d.descricao!==DISPAROS[d.tipo].titulo||d.cicloVida?.natureza!=='por-ciclo'||typeof d.cicloVida.caixaSessaoId!=='string'||!d.cicloVida.caixaSessaoId||!Number.isFinite(d.data)||typeof d.referencia!=='string')throw Error('Aviso operacional inválido.');
 const numero=Number(d.referencia.match(/^Pedido nº (\d+)$/)?.[1]);
 if(!Number.isSafeInteger(numero)||numero<1||d.referencia!==`Pedido nº ${String(numero).padStart(3,'0')}`)throw Error('Ticket inválido.');
 return {id,pedidoId:d.pedidoId,numeroPedido:numero,cicloVida:vinculoCicloPedido(d.cicloVida.caixaSessaoId),tipo:d.tipo,codigo:d.codigo,data:d.data,referencia:d.referencia,descricao:d.descricao==='Pedido registrado em contingência'?'Novo pedido':d.descricao,...(d.tipo==='cancelado'&&d.perfilAutor?{perfilAutor:d.perfilAutor}:{})};
}
