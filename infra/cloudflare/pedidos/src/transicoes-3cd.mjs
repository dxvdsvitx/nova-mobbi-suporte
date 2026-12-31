import {materializarEntrega} from './delivery.mjs';
import {reservaPromovidaValida} from './reserva-promovida.mjs';
import {FalhaPedido} from './operacao.mjs';
import {avaliarPermissaoPedido,proximaSituacaoPedido,validarEstruturaPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {permissoesDoVinculo,permissaoConcedida,avaliarAcaoColaborador} from '../../../../apps/web/src/modules/usuarios/permissoes.model.mjs';
import {cancelamentoValido} from '../../../../apps/web/src/modules/pedidos/pedidosUx.model.mjs';
import {projetarPedido3B,REFERENCIAS_3B} from '../../../../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
import {CAMINHO_CONTADORES_3F,transicionarContadores3F} from '../../../../apps/web/src/modules/pedidos/contadoresFila.model.mjs';
import {lerCiclo3H2} from './ciclo-3h2.mjs';
export const ROTA_TRANSICAO_3CD='/v2/pedidos/transicao-3cd';
const conflito=()=>new FalhaPedido(409,'Pedido alterado ou inconsistente. Confira a fila antes de continuar.','conflito_operacional');
const negar=()=>new FalhaPedido(403,'Ação não autorizada.','nao_autorizado');
const canon=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?`[${v.map(canon).join(',')}]`:`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
export function validarTransicao3CD(d,integracao3H2=false){
 if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!['estabelecimentoId','pedidoId','versao','acao','motivo','comentario'].includes(k))||typeof d.estabelecimentoId!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(d.estabelecimentoId)||typeof d.pedidoId!=='string'||! /^p_[a-f0-9]{48}$/.test(d.pedidoId)||(!integracao3H2&&!Object.hasOwn(REFERENCIAS_3B,d.pedidoId.slice(-8).toUpperCase()))||!Number.isSafeInteger(d.versao)||d.versao<1||d.versao>1000||!['aceitar','finalizar','cancelar'].includes(d.acao)||(d.acao==='cancelar'?!cancelamentoValido({motivo:d.motivo,comentario:d.comentario,perfil:'atendimento'}):Object.hasOwn(d,'motivo')||Object.hasOwn(d,'comentario')))throw new FalhaPedido(400,'Ação inválida.','entrada_operacional');
 return {...d,...(d.acao==='cancelar'?{comentario:d.comentario.trim()}: {})};
}
export async function transicionarPedido3CD(tx,identidade,entrada,{uidResponsavel,contadoresAtivos=false,integracao3H2=false,contingenciaIntegrada=false,pixDemo=false,deliveryAtivo=false,recibo=null}){
 const p=validarTransicao3CD(entrada,integracao3H2),t=p.estabelecimentoId,id=p.pedidoId,b=`estabelecimentos/${t}`,path=`${b}/pedidos/${id}`,eventoPath=`${path}/eventos/operacao-${p.versao+1}`;
 if(typeof identidade?.email!=='string'||! /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(identidade.email)||identidade.email.length>254||identidade.email!==identidade.email.toLowerCase()||! /^[A-Za-z0-9_-]{1,128}$/.test(identidade.uid))throw negar();
 const [v,e,plano,c,controle,d,reserva,provisorio,op,fin,event,contadores]=await tx.ler([`acessosWeb/${identidade.uid}`,b,`planosWeb/${t}`,`convitesWeb/${identidade.email}`,'infraestrutura/pedidosContingencia',path,`${b}/reservasPedidos/${id}`,`${b}/pedidosContingencia/${id}`,`${b}/pedidosOperacionais/${id}`,`${b}/pedidosOperacionaisValores/${id}`,eventoPath,...(contadoresAtivos&&!integracao3H2?[`${b}/${CAMINHO_CONTADORES_3F}`]:[])]);
 const contexto={autenticacao:identidade,vinculo:v,estabelecimento:e,plano};
 const dono=identidade.uid===uidResponsavel&&v?.gestaoWeb!==true&&v?.revogado!==true&&avaliarPermissaoPedido(contexto,t,'consultar').permitido;
 const permissoes=permissoesDoVinculo(v,c);
 const colaborador=v?.uid===identidade.uid&&v?.email===identidade.email&&v?.estabelecimentoId===t&&v?.revogado!==true&&e?.situacao==='ativo'&&['essencial','plus','pro'].includes(e.plano)&&plano?.estabelecimentoId===t&&plano?.plano===e.plano&&avaliarAcaoColaborador(v,c,`pedidos.${p.acao}`,true).permitido;
 if(!dono&&!colaborador)throw negar();
 const perfil=dono||permissaoConcedida(permissoes,'pedidos.valores')?'atendimento':'cozinha';
 if(p.acao==='cancelar'&&!cancelamentoValido({...p,perfil}))throw negar();
 if(controle?.ativa!==false||!d||!(d.pagamento?.situacao==='a_confirmar'||(integracao3H2&&d.pagamento?.situacao==='confirmado'&&d.pagamento.revisaoFinanceira===1))||(!integracao3H2&&(d.totalCentavos!==REFERENCIAS_3B[id.slice(-8).toUpperCase()]||Object.hasOwn(d,'numeroPedido')||Object.hasOwn(d,'caixaSessaoId')))||!reserva||reserva.atorUid!==d.criadoPorUid||(d.origemRegistro==='contingencia'?(reserva.rota!=='contingencia'||provisorio?.conciliacao?.situacao!=='conciliado'||provisorio.estabelecimentoId!==t||provisorio.criadoPorUid!==d.criadoPorUid||provisorio.conciliacao.hashIntencao!==d.hashIntencao):(reserva.rota!=='normal'||provisorio!==null)))throw conflito();
 let ciclo;
 if(integracao3H2){
  // Retomada somente após promoção comprovada e flag explícita.
  const promovido=d.origemRegistro==='contingencia';
  if(d.versaoContrato!==2||validarEstruturaPedido(d).length||(promovido?(!contingenciaIntegrada||!await reservaPromovidaValida(t,id,d,reserva,provisorio)):reserva.rota!=='normal'||provisorio!==null))throw conflito();
  ciclo=await lerCiclo3H2(tx,t,id);
  if(d.caixaSessaoId!==ciclo.sessao.sessaoId||!Number.isInteger(d.numeroPedido)||d.numeroPedido<1||d.numeroPedido>ciclo.sessao.ultimoNumeroPedido)throw conflito();
 }
 let proj;try{proj=projetarPedido3B(t,id,d);}catch{throw conflito();}
 if(canon(op)!==canon(proj.operacional)||canon(fin)!==canon(proj.valores))throw conflito();
 const motivo=p.acao==='cancelar'?p.motivo:'',comentario=p.acao==='cancelar'?p.comentario:'';
 if(event){if(event.atorUid===identidade.uid&&event.acao===p.acao&&event.versao===p.versao+1&&event.motivo===motivo&&event.comentario===comentario&&d.versao>=event.versao&&proximaSituacaoPedido(event.anterior,p.acao==='aceitar'?'confirmar':p.acao)===event.proxima)return {id,situacao:d.situacao,versao:d.versao,repetida:true};throw conflito();}
 if(pixDemo&&p.acao==='aceitar'&&d.pagamento?.situacao!=='confirmado'&&d.pagamento?.momento==='antes'&&d.pagamento?.parcelas?.some(x=>x.metodo==='pix_online'))throw new FalhaPedido(409,'Pedido aguardando liberação para preparo.','pix_demo_pendente');
 const proxima=proximaSituacaoPedido(d.situacao,p.acao==='aceitar'?'confirmar':p.acao);
 if(d.versao!==p.versao||!proxima)throw conflito();
 const patch={situacao:proxima,versao:p.versao+1,...(proxima==='cancelado'?{motivoCancelamento:motivo,comentarioCancelamento:comentario}: {})};
 const novas=projetarPedido3B(t,id,{...d,...patch});
 const evento={tipo:'operacao',acao:p.acao,atorUid:identidade.uid,perfil,versao:patch.versao,anterior:d.situacao,proxima,motivo,comentario};
 let resumo;
 if(contadoresAtivos||integracao3H2){try{resumo=transicionarContadores3F(t,integracao3H2?ciclo.resumo:contadores,d.situacao,proxima);}catch{throw conflito();}}
 let entrega=null;
 if((deliveryAtivo||d.frete!==undefined)&&integracao3H2&&proxima==='finalizado'&&d.atendimento?.tipo==='entrega'){
  const [anterior,fretes]=await tx.ler([`${b}/deliveryEntregas/${id}`,`${b}/deliveryFretes/atual`]);
  if(anterior!==null&&anterior.status!=='preparo')throw conflito();
  entrega=materializarEntrega(t,id,d,anterior?null:fretes);
  if(!entrega)throw conflito();
  if(anterior&&canon(anterior)!==canon({...entrega,status:'preparo',prontoEm:null,prazoEm:null}))throw conflito();
 }
 const reciboDoc=typeof recibo==='function'?recibo({id,situacao:proxima,versao:patch.versao,repetida:false}):recibo;
 await tx.transicionar3CDAtomico(t,id,patch,novas,evento,resumo,entrega,reciboDoc);
 return {id,situacao:proxima,versao:patch.versao,repetida:false};
}

/** Reabre e revalida a transação inteira somente após ABORTED confirmado.
 * Até 3 tentativas por ação explícita; nunca repete um commit indeterminado.
 * Jitter separa concorrentes que foram abortados simultaneamente.
 */
export async function executarTransicao3CDComRetry(abrir,identidade,entrada,opcoes,{esperar=ms=>new Promise(resolve=>setTimeout(resolve,ms)),sortear=Math.random}={}){
 for(let tentativa=0;tentativa<3;tentativa++){
  let tx;
  try{
   tx=await abrir();
   return await transicionarPedido3CD(tx,identidade,entrada,opcoes);
  }catch(erro){
   if(!(erro instanceof FalhaPedido)||erro.status!==409||erro.codigo!=='transacao_abortada'||tentativa===2)throw erro;
  }finally{await tx?.fechar();}
  const base=tentativa===0?100:350;
  await esperar(base+Math.floor(sortear()*600));
 }
}
