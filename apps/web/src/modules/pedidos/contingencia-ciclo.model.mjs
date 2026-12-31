/** 3H.2C.1A — planejamento puro da reserva do ciclo. NÃO conectado ao SDK.
 * Não é autorização de escrita nem validação comercial. Projeções, avisos,
 * Rules e adaptador transacional deverão ser homologados antes da ativação.
 * null significa ausência confirmada em leitura transacional, nunca erro.
 */
import {validarProjecao,identidadePedido,montarProvisorio,hashSolicitacao,comprovanteProvisorio} from './contingencia-web.model.mjs';
import {planejarNumeroPedido} from '../caixa/caixa-numeracao.model.mjs';
import {normalizarContadores3F} from './contadoresFila.model.mjs';
import {avaliarPermissaoPedido} from './pedidos.model.mjs';
import {FalhaRegistro} from '../comanda/registroPedido.model.mjs';
const falha=()=>new FalhaRegistro('Contingência ou ciclo inconsistente. Preserve a tentativa e confira o registro.');
const soma=r=>Object.values(r.totais).reduce((a,b)=>a+b,0);
export async function planejarReservaCicloContingencia({corpo,contexto,piloto,politicaEsperada,politicaAtual,controle,sessao,resumo,existentes,timestamp}){
 const tenant=corpo?.estabelecimentoId,uid=contexto?.autenticacao?.uid;
 if(!tenant||tenant!==piloto||!avaliarPermissaoPedido(contexto,tenant,'criar').permitido||contexto.vinculo.revogado===true||contexto.vinculo.gestaoWeb===true)throw falha();
 const p=validarProjecao(politicaAtual),esperada=validarProjecao(politicaEsperada);
 if(!p.ativa||!esperada.ativa||p.versao!==esperada.versao)throw falha();
 const pid=await identidadePedido(tenant,uid,corpo.chaveIdempotencia);
 const envelope=montarProvisorio(corpo,uid,p,timestamp);
 if(!existentes||!['oficial','provisorio','reserva','operacional','financeira','avisoNovo'].every(k=>Object.hasOwn(existentes,k)&&existentes[k]!==undefined))throw falha();
 const r=normalizarContadores3F(tenant,resumo),n=planejarNumeroPedido(tenant,pid,controle,sessao);
 if(!r||soma(r)!==sessao.ultimoNumeroPedido||r.revisao>=Number.MAX_SAFE_INTEGER)throw falha();
 // Não tratar tentativa oficial, reserva órfã ou projeções órfãs como nova.
 if(Object.values(existentes).some(v=>v!==null)){
  // A repetição precisa de conferência integral das projeções e avisos pelo
  // contrato futuro. Nunca retorna confirmação baseada somente no envelope.
  if(existentes.oficial===null&&existentes.provisorio&&existentes.reserva?.rota==='contingencia'&&existentes.reserva.atorUid===uid){
   const c=await comprovanteProvisorio(existentes.provisorio,tenant,uid,corpo.chaveIdempotencia,pid,await hashSolicitacao(corpo));
   if(c.caixaSessaoId!==sessao.sessaoId||!c.numeroPedido||c.numeroPedido>sessao.ultimoNumeroPedido)throw falha();
   return {tipo:'conferir_existente',pedidoId:pid,caixaSessaoId:c.caixaSessaoId,numeroPedido:c.numeroPedido};
  }
  throw falha();
 }
 return {tipo:'plano_incompleto',pedidoId:pid,provisorio:{...envelope,estadoConciliacao:'pendente',...n.vinculo},reserva:{rota:'contingencia',atorUid:uid},incrementoSessao:n.incremento,resumo:{...r,revisao:r.revisao+1,totais:{...r.totais,novo:r.totais.novo+1}}};
}
