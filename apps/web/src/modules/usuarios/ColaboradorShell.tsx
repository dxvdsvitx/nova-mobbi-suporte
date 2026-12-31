import {DadosLojaPage} from '../configuracoes/DadosLojaPage';
import {configuracoesAtivas} from '../configuracoes/configuracoes.service';
import {CONFIGURACOES_HOME,resolverRotaConfiguracoes,menuConfiguracoes} from '../configuracoes/configuracoes.model.mjs';
import {DeliveryPage} from '../delivery/DeliveryPage';
import {DELIVERY_HOME,menuDelivery,resolverRotaDelivery} from '../delivery/delivery.model.mjs';
import {deliveryAtivo} from '../delivery/delivery.service';
import {visaoGeralLocal} from '../financeiro/visao-geral.local';
import {conciliacaoAtiva} from '../financeiro/conciliacao-financeira.service';
import {carPersistidoAtivo} from '../financeiro/car-local.service';
import {cemAtivo} from '../financeiro/contas-movimentacoes.service';
import {definirCacheWeb,definirModoCacheWeb} from '../../services/cache-sessao';
import {contasPagarLocal} from '../financeiro/contas-pagar.service';
import {cadastrosAtivos} from '../financeiro/cadastros.service';
import {FinanceiroPage} from '../financeiro/FinanceiroPage';
import {FINANCEIRO_HOME} from '../financeiro/recebimentos.model.mjs';
import {resolverRotaFinanceiroWeb,rotaFinanceiroPermitida,menuFinanceiro,FINANCEIRO_CONTAS_RECEBER} from '../financeiro/financeiro.routes.mjs';
import {financeiroAtivo,financeiroVisivel,financeiroPagarPermissoesAtivas} from '../financeiro/recebimentos.service';
import {useEffect,useState,type ComponentProps} from 'react';
import {HomeShell,InlineNotice} from '@mobbi/ui';
import {doc,onSnapshot} from 'firebase/firestore';
import {getWebFirestore} from '../../services/firebase-firestore';
import type {VinculoWeb} from '../../services/acesso-estabelecimento';
import {permissoesDoVinculo,modulosAutorizados,permissaoConcedida} from './permissoes.model.mjs';
import {irParaWeb} from '../cardapio/web-routes.mjs';
import {resolverRotaPedidosWeb,PEDIDOS_HOME} from '../pedidos/pedidos.routes.mjs';
import {PedidosPage} from '../pedidos/PedidosPage';
import {NotificacoesHomeShell,NOTIFICACOES_HOME} from '../notificacoes/NotificacoesPedidos';
import {destinatariosPedidos} from '../notificacoes/catalogo.model.mjs';
import {FilaPedidosProvider} from '../pedidos/useFilasPedidos';
import {AlarmeNovoPedidoGlobal} from '../pedidos/AlarmeNovoPedidoGlobal';
import {permissoesPedidosConcedidas} from '../pedidos/pedidosAcesso.model.mjs';
import {contingenciaIntegradaHabilitada} from '../pedidos/contingencia-integrada.service';
import {origemFilaColaborador} from '../pedidos/pedidosProjecao.model.mjs';

type Props=Pick<ComponentProps<typeof HomeShell>,'displayName'|'email'|'onSaveProfile'|'onChangePassword'|'onSignOut'|'accountPlan'>&{vinculo:VinculoWeb;path:string};
/** Sessão restrita: repositório lazy, somente projeção autorizada; sem fila oficial ou provedor de caixa. */
export function ColaboradorShell({vinculo,path,...props}:Props){
  const [estado,setEstado]=useState<{permissoes:string[];validado:boolean}>({permissoes:[],validado:false});
  useEffect(()=>{
    let vigente=true;
    const negar=()=>{if(vigente){definirCacheWeb(null);setEstado({permissoes:[],validado:false});}};
    negar();
    const stop=onSnapshot(doc(getWebFirestore(),'convitesWeb',vinculo.email),{includeMetadataChanges:true},snap=>{
      if(!vigente)return;
      if(snap.metadata.fromCache||snap.metadata.hasPendingWrites||!snap.exists()){negar();return;}
      const p=permissoesDoVinculo(vinculo,snap.data());
      if(!p){negar();return;}
      definirCacheWeb({uid:vinculo.uid,tenant:vinculo.estabelecimentoId,papel:vinculo.papel,autorizacao:JSON.stringify([vinculo.email,props.accountPlan,[...p].sort()])});
      setEstado({permissoes:p,validado:true});
    },negar);
    return ()=>{vigente=false;stop();definirCacheWeb(null);};
  },[vinculo.uid,vinculo.email,vinculo.estabelecimentoId,props.accountPlan]);
  const cadPermitido=cadastrosAtivos(vinculo.estabelecimentoId)&&permissaoConcedida(estado.permissoes,'financeiro.cadastros.consultar');
  const pagarPermitido=contasPagarLocal(vinculo.estabelecimentoId)&&financeiroPagarPermissoesAtivas()&&permissaoConcedida(estado.permissoes,'financeiro.pagar.consultar');
  const cemPermitido=cemAtivo(vinculo.estabelecimentoId)&&permissaoConcedida(estado.permissoes,'financeiro.movimentacoes.consultar');
  const conciliacaoPermitida=conciliacaoAtiva(vinculo.estabelecimentoId)&&permissaoConcedida(estado.permissoes,'financeiro.conciliacao.consultar');
  const visaoPermitida=visaoGeralLocal(vinculo.estabelecimentoId,false,permissaoConcedida(estado.permissoes,'financeiro.visao-geral.consultar'));
  const receberPermitido=permissaoConcedida(estado.permissoes,'financeiro.consultar');
  const deliveryPermitida=(href:string)=>{const rota=resolverRotaDelivery(href);return Boolean(deliveryAtivo(vinculo.estabelecimentoId)&&rota&&(rota==='central'?['entregas','corridas','fretes'].some(x=>permissaoConcedida(estado.permissoes,'delivery.'+x+'.consultar')):permissaoConcedida(estado.permissoes,'delivery.'+rota+'.consultar')));};
  const rotaConfig=resolverRotaConfiguracoes(path),configPermitida=configuracoesAtivas(vinculo.estabelecimentoId)&&permissaoConcedida(estado.permissoes,'configuracoes.dados.consultar'),menuConfig=menuConfiguracoes(rotaConfig,configPermitida);
  const rotaDelivery=resolverRotaDelivery(path);
  const acompanhaModo=estado.validado&&contingenciaIntegradaHabilitada(vinculo.estabelecimentoId)&&(configPermitida||deliveryPermitida(DELIVERY_HOME)||permissaoConcedida(estado.permissoes,'pedidos.consultar'));
  useEffect(()=>{
    if(!acompanhaModo)return;
    const stop=onSnapshot(doc(getWebFirestore(),'infraestruturaWeb','pedidosContingencia'),{includeMetadataChanges:true},snap=>{
      if(snap.metadata.hasPendingWrites)return;
      const d=snap.data();definirModoCacheWeb(!snap.metadata.fromCache&&d&&typeof d.ativa==='boolean'&&Number.isSafeInteger(d.versao)?{ativa:d.ativa,versao:d.versao}:null,vinculo.uid,vinculo.estabelecimentoId);
    },()=>definirModoCacheWeb(null));
    return()=>{stop();definirModoCacheWeb(null);};
  },[acompanhaModo,vinculo.uid,vinculo.estabelecimentoId]);
  const menuD=menuDelivery(rotaDelivery,deliveryPermitida(path));
  const menuDeliveryItens=menuD?.items.filter(x=>deliveryPermitida(x.href))??[];
  const menuDeliveryAtual=menuD?{...menuD,activeHref:rotaDelivery==='central'?menuDeliveryItens[0]?.href:menuD.activeHref,items:menuDeliveryItens}:undefined;
  const nav=modulosAutorizados(estado.permissoes).filter(n=>n.href!==CONFIGURACOES_HOME||configPermitida).filter(n=>n.href!==DELIVERY_HOME||deliveryPermitida(DELIVERY_HOME)).filter(n=>n.href!==FINANCEIRO_HOME||(financeiroVisivel(vinculo.estabelecimentoId)&&receberPermitido||cadPermitido||pagarPermitido||cemPermitido||conciliacaoPermitida||visaoPermitida));
  const aba=resolverRotaPedidosWeb(path);
  const rotaFinanceiro=resolverRotaFinanceiroWeb(path);
  const rotaFinanceiroAutorizada=(href:string)=>rotaFinanceiroPermitida(resolverRotaFinanceiroWeb(href),{consultar:estado.validado&&nav.some(n=>n.href===FINANCEIRO_HOME),compras:pagarPermitido,cadastros:cadPermitido,movimentacoes:cemPermitido,conciliacao:conciliacaoPermitida,visaoGeral:visaoPermitida,recebimentos:receberPermitido,clientesCar:carPersistidoAtivo(vinculo.estabelecimentoId)&&receberPermitido,lancarCompra:permissaoConcedida(estado.permissoes,'financeiro.pagar.compras'),lancarDespesa:permissaoConcedida(estado.permissoes,'financeiro.pagar.despesas')});
  const atual=nav.find(n=>(n.href===CONFIGURACOES_HOME&&!!rotaConfig&&configPermitida)||(n.href===path&&n.href!==DELIVERY_HOME)||(n.href===DELIVERY_HOME&&deliveryPermitida(path))||(n.href===PEDIDOS_HOME&&aba)||(n.href===FINANCEIRO_HOME&&rotaFinanceiroAutorizada(path)));
  const inicial=nav[0];
  const paginaNotificacoes=estado.validado&&path===NOTIFICACOES_HOME&&nav.some(n=>n.href===PEDIDOS_HOME||n.href===FINANCEIRO_HOME);
  useEffect(()=>{if(estado.validado&&!atual&&!paginaNotificacoes&&inicial)irParaWeb(inicial.href,true);},[estado.validado,atual?.href,inicial?.href,path,paginaNotificacoes]);
  const permitido=estado.validado&&!!atual;
  const menuFinanceiroAtual=menuFinanceiro(rotaFinanceiro,{consultar:permitido&&atual?.href===FINANCEIRO_HOME,recebimentos:financeiroVisivel(vinculo.estabelecimentoId)&&rotaFinanceiroAutorizada(FINANCEIRO_CONTAS_RECEBER),compras:pagarPermitido,cadastros:cadPermitido,movimentacoes:cemPermitido,conciliacao:conciliacaoPermitida,visaoGeral:visaoPermitida});
  const concessoes=permissoesPedidosConcedidas(estado.validado?estado.permissoes:null);
  const origemFila=origemFilaColaborador({ativo:estado.validado&&import.meta.env.DEV&&import.meta.env.VITE_MOBBI_PEDIDOS_PROJECAO_3B_ATIVA==='1',tenant:vinculo.estabelecimentoId,piloto:import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT,consultar:concessoes.consultar,valores:concessoes.valores});
  return <FilaPedidosProvider estabelecimentoId={vinculo.estabelecimentoId} usuarioId={vinculo.uid} origem={origemFila} autorizacao={JSON.stringify([estado.validado,vinculo.email,props.accountPlan,[...estado.permissoes].sort()])} avisosFinanceiros={estado.validado&&financeiroAtivo(vinculo.estabelecimentoId)&&receberPermitido} responsavel={false} permissoes={estado.permissoes} destinos={{...destinatariosPedidos('colaborador',concessoes),delivery:estado.validado&&deliveryAtivo(vinculo.estabelecimentoId)&&estado.permissoes.includes('delivery.acessar')}}><AlarmeNovoPedidoGlobal estabelecimentoId={vinculo.estabelecimentoId} usuarioId={vinculo.uid} aceite={concessoes.aceitar} /><NotificacoesHomeShell {...props} environment="web" navigation={nav.map(n=>({...n,opensContext:n.href===FINANCEIRO_HOME||n.href===DELIVERY_HOME||n.href===CONFIGURACOES_HOME}))} navigationContext={menuConfig??menuDeliveryAtual??menuFinanceiroAtual} activeHref={paginaNotificacoes?NOTIFICACOES_HOME:atual?.href} onNavigate={href=>{if((href===NOTIFICACOES_HOME&&estado.validado&&nav.some(n=>n.href===PEDIDOS_HOME||n.href===FINANCEIRO_HOME))||configPermitida&&!!resolverRotaConfiguracoes(href)||deliveryPermitida(href)||rotaFinanceiroAutorizada(href)||nav.some(n=>n.href===href||(n.href===PEDIDOS_HOME&&resolverRotaPedidosWeb(href))))irParaWeb(href);}}>
    {!estado.validado?<InlineNotice>Não foi possível confirmar suas permissões no servidor. Aguarde a conexão ou entre novamente.</InlineNotice>:!permitido?<InlineNotice>{inicial?'Abrindo seu módulo autorizado...':'Nenhum módulo liberado. Solicite acesso ao administrador da loja.'}</InlineNotice>:atual.href===CONFIGURACOES_HOME&&rotaConfig?<DadosLojaPage key={vinculo.uid+vinculo.estabelecimentoId+estado.permissoes.join(',')} tenant={vinculo.estabelecimentoId} uid={vinculo.uid} permitido={configPermitida}/>:atual.href===DELIVERY_HOME&&rotaDelivery?<DeliveryPage rota={rotaDelivery} tenant={vinculo.estabelecimentoId} responsavel={false} ator={{uid:vinculo.uid,nome:vinculo.nome||props.displayName||'Colaborador',papel:'colaborador'}} permissoes={estado.permissoes}/>:atual.href===FINANCEIRO_HOME&&rotaFinanceiro?<FinanceiroPage rota={rotaFinanceiro} key={`${vinculo.uid}:${vinculo.estabelecimentoId}`} tenant={vinculo.estabelecimentoId} uid={vinculo.uid} podeConsultarVisaoGeral={visaoPermitida} podeConsultarRecebimentos={receberPermitido} podeLancarReceita={permissaoConcedida(estado.permissoes,'financeiro.lancar')} podeCancelarSolicitacaoEstorno={permissaoConcedida(estado.permissoes,'financeiro.cancelar-solicitacao-estorno')} podeReceber={permissaoConcedida(estado.permissoes,'financeiro.receber')} podeEstornar={permissaoConcedida(estado.permissoes,'financeiro.estornar')} permissoesConciliacao={conciliacaoPermitida?estado.permissoes.filter(p=>p.startsWith('financeiro.conciliacao.')&&permissaoConcedida(estado.permissoes,p)):[]} permissoesCem={cemPermitido?estado.permissoes.filter(p=>p.startsWith('financeiro.movimentacoes.')&&permissaoConcedida(estado.permissoes,p)):[]} permissoesPagar={pagarPermitido?estado.permissoes.filter(p=>p.startsWith('financeiro.pagar.')&&permissaoConcedida(estado.permissoes,p)):[]} podeConsultarCadastros={cadPermitido} podeGerenciarCadastros={permissaoConcedida(estado.permissoes,'financeiro.cadastros.gerenciar')} podeExcluirCadastros={permissaoConcedida(estado.permissoes,'financeiro.cadastros.excluir')}/>:atual.href===PEDIDOS_HOME&&aba?<PedidosPage key={`${vinculo.uid}:${vinculo.estabelecimentoId}`} aba={aba} estabelecimentoId={vinculo.estabelecimentoId} papel="colaborador" usuarioId={vinculo.uid} nomeEstabelecimento={vinculo.nomeEstabelecimento} permissoesConfirmadas={estado.permissoes}/>:<section><h1>{atual.label}</h1><InlineNotice>Acesso ao módulo autorizado. As operações de colaboradores ainda estão em homologação.</InlineNotice></section>}
  </NotificacoesHomeShell></FilaPedidosProvider>;
}


