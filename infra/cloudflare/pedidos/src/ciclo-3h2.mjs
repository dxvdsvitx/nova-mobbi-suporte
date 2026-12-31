/** 3H.2A: contrato interno do expediente integrado, ainda sem rota HTTP habilitada.
 * A abertura 3H.1 criou o resumo e numerou os legados. Nesta fase, sem
 * fechamento/arquivo, o total das quatro situações deve igualar o último ticket.
 */
import {FalhaPedido} from './operacao.mjs';
import {sessaoParaNumeracao,planejarNumeroPedido,FalhaNumeracao} from '../../../../apps/web/src/modules/caixa/caixa-numeracao.model.mjs';
import {CAMINHO_CONTADORES_3F,normalizarContadores3F} from '../../../../apps/web/src/modules/pedidos/contadoresFila.model.mjs';
const conflito=()=>new FalhaPedido(409,'Caixa ou contadores inconsistentes. Consulte antes de continuar.','ciclo_3h2_inconsistente');
export async function lerCiclo3H2(tx,tenant,pedidoId){
 const b=`estabelecimentos/${tenant}`;
 const [controle,resumoDoc]=await tx.ler([`${b}/caixaControle/atual`,`${b}/${CAMINHO_CONTADORES_3F}`]);
 let sid,path,sessao,numero;
 try{
  sid=sessaoParaNumeracao(controle);path=`${b}/caixas/${sid}`;
  [sessao]=await tx.ler([path]);
  numero=planejarNumeroPedido(tenant,pedidoId,controle,sessao);
 }catch(e){if(e instanceof FalhaNumeracao)throw new FalhaPedido(409,e.message,e.codigo);throw e;}
 const resumo=normalizarContadores3F(tenant,resumoDoc);
 if(!resumo||sessao.ultimoNumeroPedido<0||Object.values(resumo.totais).reduce((a,n)=>a+n,0)!==sessao.ultimoNumeroPedido)throw conflito();
 return {sessao,resumo,numeracao:{...numero,path}};
}
export function incrementarNovo3H2(resumo){
 if(resumo.revisao>=Number.MAX_SAFE_INTEGER||resumo.totais.novo>=Number.MAX_SAFE_INTEGER)throw conflito();
 return {...resumo,revisao:resumo.revisao+1,totais:{...resumo.totais,novo:resumo.totais.novo+1}};
}
