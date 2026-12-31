import {financeiroAtivo} from '../financeiro/recebimentos.service';
import {origemFilaResponsavel} from './contingencia-integrada.service';
import {useState} from 'react';
import {TabNav} from '@mobbi/ui';
import {Button, InlineNotice, SelectField, TextField} from '@mobbi/ui';
import {usePedidosPreview} from './usePedidosPreview';
import { irParaWeb } from '../cardapio/web-routes.mjs';
import { PEDIDOS_ABAS, type AbaPedidos } from './pedidos.routes.mjs';
import { PedidosFila } from './PedidosFila';
import {useFilasPedidos} from './useFilasPedidos';
import { AlertasPedidos } from './AlertasPedidos';
import {useCaixaReal} from '../caixa/CaixaRealContext';
import {CaixaIndicadorPedidos} from '../caixa/CaixaInicio';
import {filtrarPedidosFila,contadorAbaPedidos,type FiltroAtendimento} from './pedidosFiltros.model.mjs';
import {permissoesPedidosConcedidas} from './pedidosAcesso.model.mjs';
import {origemFilaColaborador} from './pedidosProjecao.model.mjs';
import {operarPedido3CD,transicoes3CDAtivas} from './pedidosTransicoes.service';
import {usePreferenciasOperacionais} from '../usuarios/usePreferenciasOperacionais';
import {mostrarAcao} from '../usuarios/preferenciasOperacionais.model.mjs';
import './pedidos.css';
import './pedidos-mobile.css';
import './pedidos-financeiro.css';

/** V093: Pedidos acompanha filas e alertas. Montagem futura será no Cardápio. */
export function PedidosPage({aba,estabelecimentoId,papel,usuarioId,nomeEstabelecimento='',permissoesConfirmadas=null}:{aba:AbaPedidos;estabelecimentoId:string;papel:'responsavel'|'colaborador';usuarioId:string;nomeEstabelecimento?:string;permissoesConfirmadas?:readonly string[]|null}) {
  const concessoes=permissoesPedidosConcedidas(permissoesConfirmadas);
  const [origem,setOrigem]=useState<'local'|'site'>('local');
  const [busca,setBusca]=useState('');
  const [tipo,setTipo]=useState<FiltroAtendimento>('todos');
  const [filtrosAbertos,setFiltrosAbertos]=useState(false);
  const {previa,selecionar,operar,encerrar,definirPerfil,limparAviso}=usePedidosPreview(`${usuarioId}:${estabelecimentoId}`,papel==='responsavel');
  const selecionada=PEDIDOS_ABAS.find(item=>item.key===aba);
  const abaPrevia=PEDIDOS_ABAS.find(item=>item.key===previa?.aba);
  const aviso=previa?.pedidos.find(p=>p.id===previa.avisoId);
  const caixa=useCaixaReal();
  const fonteColaborador=papel==='colaborador'?origemFilaColaborador({ativo:import.meta.env.DEV&&import.meta.env.VITE_MOBBI_PEDIDOS_PROJECAO_3B_ATIVA==='1',tenant:estabelecimentoId,piloto:import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT,consultar:concessoes.consultar,valores:concessoes.valores}):null;
  const {fila,carregarMais,habilitada,reconsultar,filas}=useFilasPedidos(estabelecimentoId,selecionada?.situacao||'novo',usuarioId,(caixa.habilitado&&papel==='responsavel'||Boolean(fonteColaborador))&&!previa&&origem==='local',fonteColaborador||origemFilaResponsavel(estabelecimentoId));
  const realAtiva=habilitada&&transicoes3CDAtivas(estabelecimentoId)&&(papel==='responsavel'?usuarioId===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID:Boolean(fonteColaborador));
  const preferencias=usePreferenciasOperacionais(estabelecimentoId,usuarioId,papel);
  const acoesReais={aceitar:realAtiva&&mostrarAcao(papel,concessoes.aceitar,preferencias.ocultas,'aceitar'),finalizar:realAtiva&&mostrarAcao(papel,concessoes.finalizar,preferencias.ocultas,'finalizar'),cancelar:realAtiva&&mostrarAcao(papel,concessoes.cancelar,preferencias.ocultas,'cancelar')};
  if (!selecionada) return null;
  if(papel!=='responsavel'&&!concessoes.consultar)return <InlineNotice>Você não possui autorização para acompanhar pedidos.</InlineNotice>;
  const situacaoAtual=abaPrevia?.situacao||selecionada.situacao;
  const pedidosAtuais=previa?previa.pedidos.filter(p=>p.situacao===situacaoAtual):fila.pedidos;
  const podeFiltrar=Boolean(previa||habilitada);
  const filtrando=Boolean(busca.trim()||tipo!=='todos');
  const encontrados=filtrarPedidosFila(pedidosAtuais,busca,tipo).length;
  function rotuloAba(item:{href:string;label:string}){
    const a=PEDIDOS_ABAS.find(i=>i.href===item.href);
    if(!a)return item.label;
    const total=contadorAbaPedidos(a.situacao,a.situacao,previa?.pedidos,habilitada,filas[a.situacao]);
    return <span className="web-pedidos__tab-label" data-situacao={a.situacao}><span>{item.label}</span><span className="web-pedidos__tab-count" title={total.descricao} aria-label={total.descricao}>{total.texto}</span></span>;
  }
  return <div className="web-pedidos">
    <header className="web-pedidos__header">
      <div className="web-pedidos__heading">
        <h1>Gestão de pedidos</h1>
        <p>Acompanhe os pedidos do estabelecimento em cada etapa da operação.</p>
      </div>
      {(papel==='responsavel'||Boolean(fonteColaborador)&&import.meta.env.VITE_MOBBI_NOTIFICACOES_3E_ATIVAS==='1')&&origem==='local'&&<div className="web-pedidos__header-actions">
        {papel==='responsavel'&&<CaixaIndicadorPedidos/>}
        <AlertasPedidos key={`${usuarioId}:${estabelecimentoId}`} activeHref={abaPrevia?.href||selecionada.href}/>
      </div>}
    </header>
    <div className="web-pedidos__origem-switch" role="group" aria-label="Origem dos pedidos">
      <Button variant={origem==='local'?'soft':'quiet'} aria-pressed={origem==='local'} onClick={()=>setOrigem('local')}><span className="web-pedidos__origem-conteudo"><span><svg className="web-pedidos__origem-icone" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 9l2-5h14l2 5v3a3 3 0 0 1-3 3 3 3 0 0 1-3-3 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 15v6h14v-6M10 21v-5h4v5"/></svg>Local</span><small>Pedidos internos</small></span></Button>
      <Button variant={origem==='site'?'soft':'quiet'} aria-pressed={origem==='site'} onClick={()=>setOrigem('site')}><span className="web-pedidos__origem-conteudo"><span><svg className="web-pedidos__origem-icone" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="12" rx="1"/><path d="M2 20h20M9 16l-1 4M15 16l1 4"/></svg>Site</span><small>Pedidos online</small></span></Button>
    </div>
    {origem==='site'?<section className="web-pedidos__site-breve" aria-label="Pedidos pelo site"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg><h2>Pedidos pelo site</h2><span>Em breve</span><p>Receba e gerencie os pedidos realizados pelos seus clientes através do seu cardápio online, diretamente pela Mobbi.</p></section>:<>
    <div className="web-pedidos__consulta">
    <section className="web-pedidos__fila-cabecalho" data-filtrando={filtrando} aria-label="Consulta de pedidos">
      <div className="web-pedidos__fila-heading"><span className="web-pedidos__eyebrow">Tickets atuais</span><h2>Pedidos do caixa</h2>
        <p>{podeFiltrar&&filtrando?<><span role="status">{encontrados} de {pedidosAtuais.length} pedidos carregados desta aba</span>{!previa&&fila.mais?' · Há mais pedidos disponíveis.':''}</>:import.meta.env.VITE_MOBBI_CAIXA_FECHAMENTO_ATIVO==='1'?'Acompanhe os pedidos da sessão atual.':'Acompanhe a fila, inclusive pedidos anteriores ao caixa.'}</p>
      </div>
      {podeFiltrar&&<div className="web-pedidos__filtros-barra">
        <div className="web-pedidos__busca"><TextField label="Buscar" type="search" value={busca} onChange={e=>setBusca(e.currentTarget.value)} placeholder={previa?'Cliente, mesa ou ticket':'Número, mesa ou referência'} maxLength={120} trailing={<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>}/></div>
        <div className="web-pedidos__filtros-mobile"><Button variant={tipo==='todos'?'secondary':'soft'} aria-expanded={filtrosAbertos} onClick={()=>setFiltrosAbertos(v=>!v)}>Filtros{tipo!=='todos'?' (1)':''}</Button></div>
        <div className="web-pedidos__filtro-tipo" data-aberto={filtrosAbertos}><SelectField label="Atendimento" value={tipo} onChange={e=>setTipo(e.currentTarget.value as FiltroAtendimento)} options={[{value:'todos',label:'Todos'},{value:'local',label:'Consumo local'},{value:'retirada',label:'Retirada'},{value:'entrega',label:'Delivery'}]}/></div>
      </div>}
    </section>
    <div className="web-pedidos__tabs-layout">
      {previa&&abaPrevia?<TabNav items={PEDIDOS_ABAS} renderLabel={rotuloAba} activeHref={abaPrevia.href} onNavigate={href=>{const a=PEDIDOS_ABAS.find(i=>i.href===href);if(a)selecionar(a.key);}} ariaLabel="Situação dos pedidos (prévia)"/>:<TabNav items={PEDIDOS_ABAS} renderLabel={rotuloAba} activeHref={selecionada.href} onNavigate={irParaWeb} ariaLabel="Situação dos pedidos"/>}
    </div>
    </div>
    {!previa&&preferencias.erro&&<InlineNotice tone="danger">Não foi possível consultar suas preferências. Ações ocultas por segurança; recarregue a página.</InlineNotice>}
    {!previa&&habilitada&&Object.values(filas).some(f=>!f.carregando&&!f.erro&&f.totalConfirmado==null&&(Object.hasOwn(f,'totalConfirmado')||f.mais||f.pedidos.length>15))&&<small className="web-pedidos__contadores-nota">Total indisponível nas filas que ainda não possuem contagem confirmada</small>}
    {previa&&abaPrevia&&<div className="web-pedidos__preview"><InlineNotice>Prévia de interface · dados simulados. Nenhuma ação é registrada.</InlineNotice><div className="web-pedidos__preview-actions"><Button variant={previa.perfil==='atendimento'?'soft':'secondary'} aria-pressed={previa.perfil==='atendimento'} onClick={()=>definirPerfil('atendimento')}>Atendimento</Button><Button variant={previa.perfil==='cozinha'?'soft':'secondary'} aria-pressed={previa.perfil==='cozinha'} onClick={()=>definirPerfil('cozinha')}>Cozinha</Button><Button variant="secondary" onClick={encerrar}>Sair da prévia</Button></div></div>}
    {previa?.perfil==='atendimento'&&aviso&&<div className="web-pedidos__aviso-preview" role="status"><div><strong>Pedido #{String(aviso.numeroPedido).padStart(3,'0')} cancelado pela cozinha</strong><span>{aviso.motivoCancelamento}{aviso.comentarioCancelamento?` · ${aviso.comentarioCancelamento}`:''}</span><small>Aviso simulado · Atendimento</small></div><Button variant="secondary" onClick={()=>{selecionar('cancelados');limparAviso();}}>Ver cancelados</Button><Button variant="quiet" onClick={limparAviso}>Dispensar</Button></div>}
    {papel==='colaborador'&&!fonteColaborador?<InlineNotice>Acesso ao módulo autorizado. A fila operacional de colaboradores está em preparação. Nenhum dado financeiro é consultado nesta etapa.</InlineNotice>:previa&&abaPrevia?<PedidosFila key={`preview:${abaPrevia.situacao}`} fila={{pedidos:previa.pedidos.filter(p=>p.situacao===abaPrevia.situacao),carregando:false,erro:'',mais:false,carregandoMais:false}} habilitada situacao={abaPrevia.situacao} carregarMais={()=>{}} reconsultar={()=>{}} onSimular={operar} perfil={previa.perfil} busca={busca} tipo={tipo}/>:<PedidosFila key={`${estabelecimentoId}:${selecionada.situacao}:${fonteColaborador||origemFilaResponsavel(estabelecimentoId)}`} perfil={fonteColaborador==='pedidosOperacionais'?'cozinha':'atendimento'} semValores={fonteColaborador==='pedidosOperacionais'} acoesReais={acoesReais} cobranca={habilitada&&financeiroAtivo(estabelecimentoId)&&mostrarAcao(papel,concessoes.consultar&&concessoes.valores&&concessoes.cobrar,preferencias.ocultas,'cobrar')?{tenant:estabelecimentoId,uid:usuarioId}:undefined} impressao={habilitada&&import.meta.env.VITE_MOBBI_IMPRESSAO_ATIVA==='1'&&(papel==='responsavel'||concessoes.imprimir)?{tenant:estabelecimentoId,uid:usuarioId,gestor:papel==='responsavel',valores:papel==='responsavel'||concessoes.valores,nomeEstabelecimento}:undefined} onReal={realAtiva?async(p,acao,c)=>{if(!acoesReais[acao])throw Error('Ação oculta ou não autorizada.');return await operarPedido3CD(estabelecimentoId,usuarioId,p,acao,c);}:undefined} fila={fila} habilitada={habilitada} situacao={selecionada.situacao} carregarMais={()=>void carregarMais(filtrando?p=>filtrarPedidosFila([p],busca,tipo).length>0:undefined)} reconsultar={reconsultar} busca={busca} tipo={tipo}/>}

    </>}
  </div>;
}
