/** V127 — SDK real. Nenhum listener, cron, fila offline ou fallback por falha. */
import {doc,getDocFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
import {CAMINHO_PROJECAO,validarProjecao,identidadePedido,montarProvisorio,hashSolicitacao,comprovanteProvisorio,comprovanteOficial} from './contingencia-web.model.mjs';
import {FalhaRegistro} from '../comanda/registroPedido.model.mjs';
import {sessaoParaNumeracao,planejarNumeroPedido,FalhaNumeracao} from '../caixa/caixa-numeracao.model.mjs';
const ref=(db,tenant,colecao,pid)=>doc(db,'estabelecimentos',tenant,colecao,pid);
export async function lerProjecaoWeb(db){return validarProjecao((await getDocFromServer(doc(db,CAMINHO_PROJECAO))).data());}
export async function registrarProvisorio(db,corpo,uid,politica,conferirSessao=()=>{},indexarPendencia=false,numeracaoAtiva=false){
  const tenant=corpo.estabelecimentoId,chave=corpo.chaveIdempotencia,pid=await identidadePedido(tenant,uid,chave),hash=await hashSolicitacao(corpo);
  const pedido=ref(db,tenant,'pedidosContingencia',pid),reserva=ref(db,tenant,'reservasPedidos',pid);
  const envelope=montarProvisorio(corpo,uid,politica,serverTimestamp());
  // V134: metadado do índice, no mesmo commit, sem documento adicional.
  if(indexarPendencia)envelope.estadoConciliacao='pendente';
  conferirSessao();
  // Transação online (não enfileira offline); versão revalidada antes de gravar.
  return runTransaction(db,async tx=>{
    const p=validarProjecao((await tx.get(doc(db,CAMINHO_PROJECAO))).data());
    if(!p.ativa||p.versao!==politica.versao)throw new FalhaRegistro('Contingência alterada. Confira ou tente novamente com os mesmos dados.');
    const anterior=await tx.get(pedido);
    conferirSessao();
    if(anterior.exists())return comprovanteProvisorio(anterior.data(),tenant,uid,chave,pid,hash);
    let numeracao,sessaoRef;
    if(numeracaoAtiva){
      try{
        const controle=(await tx.get(ref(db,tenant,'caixaControle','atual'))).data();
        const sid=sessaoParaNumeracao(controle);sessaoRef=ref(db,tenant,'caixas',sid);
        numeracao=planejarNumeroPedido(tenant,pid,controle,(await tx.get(sessaoRef)).data());
      }catch(e){if(e instanceof FalhaNumeracao)throw new FalhaRegistro(e.message,e.codigo==='caixa_fechado');throw e;}
    }
    conferirSessao();
    tx.set(pedido,{...envelope,...numeracao?.vinculo});tx.set(reserva,{rota:'contingencia',atorUid:uid});
    if(numeracao)tx.update(sessaoRef,numeracao.incremento);
    return {pedidoId:pid,situacao:'novo',totalCentavos:corpo.conferencia.totalEsperadoCentavos,repetido:false,provisorio:true,...numeracao?.vinculo};
  },{maxAttempts:1});
}
/** Leitura sob demanda; ausência NÃO encerra uma tentativa. */
export async function consultarProvisorio(db,tenant,uid,chave,hash){
  const pid=await identidadePedido(tenant,uid,chave),s=await getDocFromServer(ref(db,tenant,'pedidosContingencia',pid));
  if(!s.exists())return null;
  const c=await comprovanteProvisorio(s.data(),tenant,uid,chave,pid,hash);
  return {resultado:'registrada',pedidoId:pid,situacao:c.situacao,totalCentavos:c.totalCentavos,provisorio:true,...(c.caixaSessaoId?{caixaSessaoId:c.caixaSessaoId,numeroPedido:c.numeroPedido}:{})};
}
export async function consultarOficial(db,tenant,uid,chave){
  const pid=await identidadePedido(tenant,uid,chave),s=await getDocFromServer(ref(db,tenant,'pedidos',pid));
  return s.exists()?comprovanteOficial(s.data(),tenant,uid,chave,pid):null;
}
