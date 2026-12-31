/** V128 — conciliação comercial manual de UMA tentativa provisória. Nunca liquida pagamento. */
import {FalhaPedido,calcularLinhaAutorizada} from './operacao.mjs';
import {validarSolicitacaoCriacaoV2,intencaoCanonicaV2,conferirPrecosCriacaoV2,projetarIntencaoPagamentoV2} from './contrato-criacao-v2.mjs';
import {avaliarPermissaoPedido,validarEstruturaPedido,idPedidosValido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {FUSOS_CARDAPIO} from '../../../../apps/web/src/modules/cardapio/cardapio.model.mjs';
import {vinculoNumeracao} from '../../../../apps/web/src/modules/caixa/caixa-numeracao.model.mjs';
import {projetarPedido3B,COLECOES_3B} from '../../../../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
import {CAMINHO_CONTADORES_3F,normalizarContadores3F} from '../../../../apps/web/src/modules/pedidos/contadoresFila.model.mjs';
export const ROTA_RECONCILIAR_CONTINGENCIA='/v2/contingencia/reconciliar';
export function validarReconciliacaoContingencia(v){
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join(',')!=='estabelecimentoId,pedidoId'||!idPedidosValido(v.estabelecimentoId)||typeof v.pedidoId!=='string'||!/^p_[a-f0-9]{48}$/.test(v.pedidoId))throw new FalhaPedido(400,'Identificação inválida.','pedido_invalido');
  return v;
}
const falhar=(status,msg,codigo)=>{throw new FalhaPedido(status,msg,codigo);};
const canon=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?`[${v.map(canon).join(',')}]`:`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
const inconsistente=()=>falhar(409,'Fila ou resumo inconsistente. Preserve a pendência para conferência.','registro_indeterminado');
export function incrementarResumoConciliado3G(tenant,doc){
  const r=normalizarContadores3F(tenant,doc);
  if(!r||r.revisao===Number.MAX_SAFE_INTEGER||r.totais.novo===Number.MAX_SAFE_INTEGER)inconsistente();
  return {...r,revisao:r.revisao+1,totais:{...r.totais,novo:r.totais.novo+1}};
}
export async function reconciliarContingencia(tx,admin,entrada,{agora=new Date(),hash,gerarId,integracao3G=false,bloquearPromocaoPiloto=false,contadoresAtivos=false,numeracaoAtiva=false}={}){
  const {estabelecimentoId:id,pedidoId}=validarReconciliacaoContingencia(entrada);
  if(!idPedidosValido(admin?.uid))falhar(401,'Sessão inválida.','sem_sessao');
  const base=`estabelecimentos/${id}`,prov=`${base}/pedidosContingencia/${pedidoId}`,oficial=`${base}/pedidos/${pedidoId}`;
  const [a,controle,d,reserva,existente,e,plano]=await tx.ler([`coreAdmins/${admin.uid}`,'infraestrutura/pedidosContingencia',prov,`${base}/reservasPedidos/${pedidoId}`,oficial,base,`planosWeb/${id}`]);
  if(a?.role!=='admin'||a.ativo!==true)falhar(403,'Administrador não autorizado.','nao_autorizado');
  if(controle?.ativa!==false||!Number.isSafeInteger(controle.versao)||controle.versao<1)falhar(409,'Encerre a contingência antes de conciliar.','contingencia_ativa');
  if(!d)falhar(404,'Pedido provisório não encontrado.','pedido_ausente');
  // Estados terminais: nenhuma nova escrita, inclusive após resposta perdida.
  if(d.conciliacao){
    const c=d.conciliacao;
    if(c.situacao==='conciliado'&&existente?.hashIntencao===c.hashIntencao&&existente?.criadoPorUid===d.criadoPorUid&&existente?.estabelecimentoId===id){
      if(integracao3G){
        const [op,fin]=await tx.ler(COLECOES_3B.map(col=>`${base}/${col}/${pedidoId}`));
        let esperado;try{esperado=projetarPedido3B(id,pedidoId,existente);}catch{inconsistente();}
        if(reserva?.rota!=='contingencia'||reserva.atorUid!==d.criadoPorUid||existente.origemRegistro!=='contingencia'||canon(op)!==canon(esperado.operacional)||canon(fin)!==canon(esperado.valores))inconsistente();
      }
      return {pedidoId,situacao:'conciliado',codigo:'ok',repetido:true};
    }
    if(c.situacao==='divergente')return {pedidoId,situacao:'divergente',codigo:c.codigo,repetido:true};
    falhar(409,'Resultado anterior exige conferência.','registro_indeterminado');
  }
  if(bloquearPromocaoPiloto)falhar(503,'Integração da fila piloto ainda não habilitada. Preserve a pendência.','integracao_3g_inativa');
  const divergencia=async codigo=>{await tx.reconciliarAtomico(prov,{situacao:'divergente',codigo,atorUid:admin.uid},undefined,d.estadoConciliacao==='pendente');return {pedidoId,situacao:'divergente',codigo,repetido:false};};
  if(existente)return divergencia('oficial_existente');
  let resumo;
  if(integracao3G){
    const [op,fin,r]=await tx.ler([...COLECOES_3B.map(col=>`${base}/${col}/${pedidoId}`),`${base}/${CAMINHO_CONTADORES_3F}`]);
    if(op!==null||fin!==null||(contadoresAtivos&&r===null))inconsistente();
    if(r!==null)resumo=incrementarResumoConciliado3G(id,r);
  }
  if(d.tipoRegistro!=='contingencia_provisoria'||d.estabelecimentoId!==id||!idPedidosValido(d.criadoPorUid)||reserva?.rota!=='contingencia'||reserva.atorUid!==d.criadoPorUid||!Number.isSafeInteger(d.versaoPolitica)||d.versaoPolitica<2||d.versaoPolitica>=controle.versao||typeof d.criadoEm!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(d.criadoEm)||!Number.isFinite(Date.parse(d.criadoEm))||Date.parse(d.criadoEm)>agora.getTime())return divergencia('envelope_invalido');
  let p;try{p=validarSolicitacaoCriacaoV2(d.solicitacao);}catch(err){if(err instanceof FalhaPedido&&err.status===400)return divergencia('pedido_invalido');throw err;}
  if(p.estabelecimentoId!==id||await gerarId(`${d.criadoPorUid}|${p.chaveIdempotencia}`)!==pedidoId)return divergencia('identidade_divergente');
  const [vinculo]=await tx.ler([`acessosWeb/${d.criadoPorUid}`]);
  if(!avaliarPermissaoPedido({autenticacao:{uid:d.criadoPorUid,email:vinculo?.email},vinculo,estabelecimento:e,plano},id,'criar').permitido||(integracao3G&&(vinculo.revogado===true||vinculo.gestaoWeb===true))||!FUSOS_CARDAPIO.includes(plano?.fusoHorario))return divergencia('autorizacao_ou_fuso');
  const ids=[...new Set(p.itens.map(i=>i.itemId))];
  const docs=await tx.ler(ids.map(i=>`${base}/cardapioItens/${i}`));
  if(!Array.isArray(docs)||docs.length!==ids.length)falhar(503,'Consulta do Cardápio incompleta.','leitura_incompleta');
  const catalogo=new Map(ids.map((i,n)=>[i,docs[n]]));
  let itens,totalCentavos,pagamento;
  try{
    itens=p.itens.map(l=>{const item=catalogo.get(l.itemId);if(!item)falhar(409,'Item não encontrado.','item_ausente');return calcularLinhaAutorizada(item,l,new Date(d.criadoEm));});
    totalCentavos=conferirPrecosCriacaoV2(p,itens);pagamento=projetarIntencaoPagamentoV2(p,totalCentavos);
  }catch(err){if(err instanceof FalhaPedido&&[400,409].includes(err.status))return divergencia(err.codigo||'pedido_invalido');throw err;}
  let numeracao;try{numeracao=vinculoNumeracao(d);}catch{return divergencia('caixa_inconsistente');}
  if(integracao3G&&numeracaoAtiva&&!numeracao.caixaSessaoId)falhar(409,'Pedido sem vínculo de caixa. Preserve a pendência para regularização.','caixa_inconsistente');
  if(numeracao.caixaSessaoId){
    const [sessao]=await tx.ler([`${base}/caixas/${numeracao.caixaSessaoId}`]);
    if(integracao3G){
      const [atual]=await tx.ler([`${base}/caixaControle/atual`]);
      if(sessao?.situacao!=='aberto'||atual?.situacao!=='aberto'||atual.sessaoId!==numeracao.caixaSessaoId||atual.versao!==sessao.versaoAbertura||sessao.fechadoEm!==null||sessao.fechadoPorUid!==null)falhar(409,'Caixa do pedido não está aberto. Preserve a pendência.','caixa_inconsistente');
    }
    if(!sessao||sessao.estabelecimentoId!==id||sessao.sessaoId!==numeracao.caixaSessaoId||!Number.isInteger(sessao.ultimoNumeroPedido)||sessao.ultimoNumeroPedido<numeracao.numeroPedido)return divergencia('caixa_inconsistente');
  }
  const hashIntencao=await hash(intencaoCanonicaV2(p));
  if(!/^[a-f0-9]{64}$/.test(hashIntencao))throw Error('Integridade indisponível.');
  const registro={esquema:1,versaoContrato:2,estabelecimentoId:id,situacao:'novo',origem:'atendimento',moeda:'BRL',criadoPorUid:d.criadoPorUid,chaveIdempotencia:p.chaveIdempotencia,hashIntencao,versao:1,totalCentavos,atendimento:p.atendimento,pagamento,itens,origemRegistro:'contingencia',conciliadoPorUid:admin.uid,...numeracao};
  if(validarEstruturaPedido(registro).length)return divergencia('snapshot_invalido');
  const evento={tipo:'criacao',acao:'criar',atorUid:d.criadoPorUid,versao:1,anterior:null,proxima:'novo',totalCentavos,origemRegistro:'contingencia',conciliadoPorUid:admin.uid,...numeracao};
  // As projeções derivam apenas do snapshot validado pelo servidor. O adapter
  // materializa os mesmos timestamps do original dentro do único commit.
  if(integracao3G){try{projetarPedido3B(id,pedidoId,{...registro,criadoEm:d.criadoEm,atualizadoEm:d.criadoEm});}catch{inconsistente();}}
  await tx.reconciliarAtomico(prov,{situacao:'conciliado',codigo:'ok',atorUid:admin.uid,hashIntencao},{path:oficial,registro,evento,criadoEm:d.criadoEm,...(integracao3G?{integracao3G:true,...(resumo===undefined?{}:{resumo})}:{})},d.estadoConciliacao==='pendente');
  return {pedidoId,situacao:'conciliado',codigo:'ok',repetido:false};
}
