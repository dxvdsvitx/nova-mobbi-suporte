/** 3H.2C.1B.1 — contrato experimental de leitura e lote. SEM commit, SDK ou rota HTTP.
 * Preços calculados no cliente continuam provisórios; Rules ainda negam o lote.
 */
import {planejarReservaCicloContingencia} from '../../../../apps/web/src/modules/pedidos/contingencia-ciclo.model.mjs';
import {identidadePedido,CAMINHO_PROJECAO} from '../../../../apps/web/src/modules/pedidos/contingencia-web.model.mjs';
import {sessaoParaNumeracao} from '../../../../apps/web/src/modules/caixa/caixa-numeracao.model.mjs';
import {CAMINHO_CONTADORES_3F} from '../../../../apps/web/src/modules/pedidos/contadoresFila.model.mjs';
import {projetarPedido3B} from '../../../../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
import {materializarAvisoNovo3H2,COLECAO_NOVOS} from '../../../../apps/web/src/modules/notificacoes/persistencia.model.mjs';
import {FUSOS_CARDAPIO} from '../../../../apps/web/src/modules/cardapio/cardapio.model.mjs';
import {cotarFretePedido,lerFonteFrete} from './delivery.mjs';
import {calcularLinhaAutorizada,FalhaPedido} from './operacao.mjs';
import {validarSolicitacaoCriacaoV2,conferirPrecosCriacaoV2,projetarIntencaoPagamentoV2} from './contrato-criacao-v2.mjs';
const falha=()=>new FalhaPedido(409,'Plano de contingência inconsistente. Preserve a tentativa.','contingencia_plano_inconsistente');
export async function prepararLoteContingenciaCiclo(tx,{corpo,identidade,piloto,politicaEsperada,agora}){
 const p=validarSolicitacaoCriacaoV2(corpo),tenant=p.estabelecimentoId,uid=identidade?.uid;
 if(tenant!==piloto||!uid||typeof identidade.email!=='string'||!(agora instanceof Date)||!Number.isFinite(agora.getTime()))throw falha();
 const pid=await identidadePedido(tenant,uid,p.chaveIdempotencia),b=`estabelecimentos/${tenant}`,path=(c,id=pid)=>`${b}/${c}/${id}`;
 const ler=async paths=>{const v=await tx.ler(paths);if(!Array.isArray(v)||v.length!==paths.length||v.some((x,i)=>!Object.hasOwn(v,i)||x===undefined)||Object.keys(v).length!==paths.length)throw falha();return v;};
 const [vinculo,estabelecimento,plano,politicaAtual,controle,resumo,oficial,provisorio,reserva,operacional,financeira,avisoNovo,avisoFin]=await ler([
  `acessosWeb/${uid}`,b,`planosWeb/${tenant}`,CAMINHO_PROJECAO,path('caixaControle','atual'),`${b}/${CAMINHO_CONTADORES_3F}`,path('pedidos'),path('pedidosContingencia'),path('reservasPedidos'),path('pedidosOperacionais'),path('pedidosOperacionaisValores'),path(COLECAO_NOVOS,`${pid}-1`),path('notificacoesPedidos',`${pid}-1`)]);
 if(avisoFin!==null||!FUSOS_CARDAPIO.includes(plano?.fusoHorario))throw falha();
 const sid=sessaoParaNumeracao(controle),[sessao]=await ler([path('caixas',sid)]);
 const a=await planejarReservaCicloContingencia({corpo,contexto:{autenticacao:identidade,vinculo,estabelecimento,plano},piloto,politicaEsperada,politicaAtual,controle,sessao,resumo,existentes:{oficial,provisorio,reserva,operacional,financeira,avisoNovo},timestamp:agora.toISOString()});
 if(a.tipo!=='plano_incompleto')return {tipo:'conferir_existente',pedidoId:pid,escritas:[]};
 const ids=[...new Set(p.itens.map(i=>i.itemId))],docs=await ler(ids.map(id=>path('cardapioItens',id))),catalogo=new Map(ids.map((id,i)=>[id,docs[i]]));
 const itens=p.itens.map(l=>calcularLinhaAutorizada(catalogo.get(l.itemId),l,agora));
 const entrega=p.atendimento.tipo==='entrega',fonte=entrega?await lerFonteFrete({ler},tenant):null;
 const declarado=p.conferencia.frete, avulso=declarado?.tipo==='avulso'?{valorCentavos:declarado.valorCentavos,tempoMin:declarado.tempoMin,tempoMax:declarado.tempoMax}:undefined;
 const frete=entrega?await cotarFretePedido({ler},tenant,p.atendimento,itens.reduce((a,i)=>a+i.subtotalCentavos,0),{fonte,avulso,autorUid:uid}):undefined;
 if(p.atendimento.tipo==='entrega'&&!p.conferencia.frete)throw falha();
 const totalCentavos=conferirPrecosCriacaoV2(p,itens,frete),pagamento=projetarIntencaoPagamentoV2(p,totalCentavos);
 const instante=agora.toISOString(),vinculoCaixa={caixaSessaoId:sid,numeroPedido:a.provisorio.numeroPedido};
 const proj=projetarPedido3B(tenant,pid,{estabelecimentoId:tenant,origem:'atendimento',situacao:'novo',versao:1,criadoEm:instante,atualizadoEm:instante,atendimento:p.atendimento,itens,totalCentavos,pagamento,...(frete?{frete}:{}),...vinculoCaixa});
 const aviso=materializarAvisoNovo3H2(pid,proj.operacional,{tipo:'criacao',versao:1,proxima:'novo'});
 const gravar=(caminho,dados,operacao='criar',temposServidor=[])=>({caminho,dados,operacao,temposServidor});
 // O marcador em ambas as projeções identifica uma previsão não validada.
 // A UI e as Rules precisarão reconhecê-lo antes de qualquer gravação real.
 return {tipo:'lote_simulado',pedidoId:pid,...vinculoCaixa,escritas:[
  gravar(path('pedidosContingencia'),a.provisorio,'criar',['criadoEm']),
  gravar(path('reservasPedidos'),a.reserva),
  gravar(path('caixas',sid),a.incrementoSessao,'atualizar'),
  gravar(`${b}/${CAMINHO_CONTADORES_3F}`,a.resumo,'substituir_existente'),
  gravar(path('pedidosOperacionais'),{...proj.operacional,estadoConciliacao:'pendente'},'criar',['criadoEm','atualizadoEm']),
  gravar(path('pedidosOperacionaisValores'),{...proj.valores,estadoConciliacao:'pendente'},'criar',['criadoEm','atualizadoEm']),
  gravar(path(COLECAO_NOVOS,aviso.id),{...aviso.dados,criadoEm:instante},'criar',['criadoEm'])
 ]};
}
