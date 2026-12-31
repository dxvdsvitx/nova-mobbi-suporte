import type {AcaoDelivery} from './delivery.service';
import {useEffect,useRef,useState} from 'react';
import {Button,CheckboxField,InlineNotice,Modal,SelectField,StatusBadge,TextAreaField,TextField,useToast} from '@mobbi/ui';

import {IndicadoresCarrossel} from '../financeiro/IndicadoresCarrossel';
import {paginarCadastros} from '../financeiro/cadastros.paginacao.mjs';
import {AceitarCorridaButton} from './AceitarCorridaButton';
import {CorridasToque} from './CorridasToque';
import {aceitarCorrida,agruparCorridasProprias,podeAgruparCorridasProprias,desagruparCorridasProprias,cancelarEntregaGestao,podeCancelarEntregaGestao,entregaEmOperacao,agruparSaidas,alternarFiltroDistribuicao,filtrarEntregador,ofertasComFeedback,concluirEntregaPropria,corridasDoEntregador,distribuirEntregas,entregasOperacionais,filtrarDistribuicao,MODALIDADES,MOTIVOS,MOTOBOY_SIMULADO,pedidosDaSaida,prazoEntrega,registrarOcorrenciaPropria,type AbaCorridas,type AtorCancelamentoDelivery,type BaseDelivery,type Entrega,type FeedbackAceite,type SaidaDelivery} from './delivery.model.mjs';
import '../financeiro/financeiro.css';

const moeda=(n:number|null)=>n===null?"—":(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const hora=(n:number|null)=>n===null?'—':new Date(n).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
const options=(items:readonly string[])=>items.map(value=>({value,label:value}));
const km=(n:number|null)=>n===null?"Não informada":n.toLocaleString('pt-BR',{maximumFractionDigits:1})+' km';
const piorPrazo=(itens:Entrega[])=>[...itens].sort((a,b)=>a.prazoEm-b.prazoEm)[0];
const situacao=(e:Entrega)=>({disponivel:'Disponível',rota:'Em rota',entregue:'Entregue',cancelado:'Cancelado'})[e.status];
const momentoEntrega=(e:Entrega)=>e.status==='cancelado'?'Cancelado às '+hora(e.cancelamento?.em??null):e.status==='entregue'?'Entregue às '+hora(e.entregueEm):'Prazo até '+hora(e.prazoEm);
function linhasEndereco(e:Entrega):{principal:string;secundaria:string;complemento:string}{
 const partes=(e.endereco??'').split(',').map(x=>x.trim()).filter(Boolean);
 const idx=e.bairro?partes.indexOf(e.bairro):-1;
 if(idx>=2){
  const antes=partes.slice(0,idx),depois=partes.slice(idx+1);
  return {principal:antes.slice(0,2).join(', '),complemento:antes.slice(2).join(', '),secundaria:[e.bairro,depois.slice(0,2).join(', '),depois[2]??''].filter(Boolean).join(' · ')};
 }
 return {principal:e.endereco??'',secundaria:e.bairro??'',complemento:''};
}
function estadoFinanceiro(e:Entrega):'a_receber'|'pago'|'estorno_pendente'|'estornado'|null{
 if(typeof e.pagamento!=='string')return null;
 if(e.financeiro==='estornado')return 'estornado';
 if(e.financeiro==='estorno_pendente')return 'estorno_pendente';
 if(e.financeiro==='pago')return 'pago';
 if(e.financeiro==='a_receber')return 'a_receber';
 // estado financeiro: removido fallback perigoso - usa apenas projeção canônica (pedidos.situacao + pagamento.situacao)
 // estado financeiro: sem estado reconhecido -> informacao indisponivel/nao autorizada, sem inferencia indevida.
 return null;
}
function rotuloFinanceiro(f:ReturnType<typeof estadoFinanceiro>){return f==='pago'?'Valor recebido':f==='estorno_pendente'?'Valor a devolver':f==='estornado'?'Valor estornado':f==='a_receber'?'Valor a receber':'Sem informação financeira';}
function pillFinanceira(f:ReturnType<typeof estadoFinanceiro>){return f==='pago'?{rotulo:'Pago',tom:'success' as const}:f==='estorno_pendente'?{rotulo:'Estorno pendente',tom:'warning' as const}:f==='estornado'?{rotulo:'Estornado',tom:'neutral' as const}:f==='a_receber'?{rotulo:'A receber',tom:'warning' as const}:{rotulo:'Sem informação',tom:'neutral' as const};}
const resumoSaida=(itens:Entrega[])=>{const canceladas=itens.filter(e=>e.status==='cancelado').length;return itens.filter(e=>e.status==='entregue').length+' de '+itens.length+' entregues'+(canceladas?' · '+canceladas+' '+(canceladas===1?'cancelado':'cancelados'):'');};
const distancia=(itens:Entrega[])=>itens.some(e=>e.distanciaKm===null)?'Distância não informada':(itens.length>1?'Até ':'')+km(Math.max(...itens.map(e=>e.distanciaKm??0)))+' de referência';
const tituloCorrida=(itens:Entrega[])=>itens.length>1?'Corrida agrupada':'Pedido #'+(itens[0].ticket??itens[0].id);
type Operar=(acao:(base:BaseDelivery)=>BaseDelivery|null,comando?:AcaoDelivery)=>boolean|Promise<boolean>;
type ModalOperacao={tipo:'detalhes'|'ocorrencia'|'confirmar';id:string};
export function Icon({nome}:{nome:'bike'|'map'|'group'|'clock'|'search'|'inbox'|'navigation'|'check'}){
 const paths={bike:<><circle cx="5" cy="17" r="4"/><circle cx="19" cy="17" r="4"/><path d="m5 17 5-9 5 9H5m9-12h4m-3 12 3-9h-4M8 5h3"/></>,map:<><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,group:<><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="8.5" y="14" width="7" height="7" rx="1"/><path d="M6.5 10v2h11v-2M12 12v2"/></>,clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,inbox:<><path d="m4 4-3 9v6h22v-6l-3-9H4Z"/><path d="M1 13h6l2 3h6l2-3h6"/></>,navigation:<path d="m3 3 18 8-8 2-2 8-8-18Z"/>,check:<path d="m5 12 4 4L19 6"/>};
 return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[nome]}</svg>;
}
function useAgora(){
 const [agora,setAgora]=useState(Date.now);
 useEffect(()=>{const id=window.setInterval(()=>setAgora(Date.now()),30000);return()=>window.clearInterval(id);},[]);
 return agora;
}
function Prazo({e,agora}:{e:Entrega;agora:number}){
 const p=prazoEntrega(e,agora);
 return <StatusBadge tone={e.status==='entregue'?'success':p.tone}>{e.status==='entregue'?'Entregue':p.texto}</StatusBadge>;
}
function PrazoGrupo({itens,agora}:{itens:Entrega[];agora:number}){
 const abertos=itens.filter(entregaEmOperacao);
 if(!abertos.length&&itens.some(e=>e.status==='cancelado')&&itens.some(e=>e.status==='entregue'))return <StatusBadge tone="neutral">Encerrada</StatusBadge>;
 return <Prazo e={piorPrazo(abertos.length?abertos:itens)} agora={agora}/>;
}
function Abas<T extends string>({itens,atual,trocar}:{itens:{id:T;label:string;contagem?:number}[];atual:T;trocar:(v:T)=>void}){
 return <div className="web-financeiro__abas web-delivery__tabs" role="group" aria-label="Situação das entregas">{itens.map(({id,label,contagem})=><Button key={id} variant="quiet" aria-pressed={atual===id} onClick={()=>trocar(id)}>{label}{contagem!==undefined&&<span className="web-delivery__inline-count">{contagem}</span>}</Button>)}</div>;
}
function Vazio({texto}:{texto:string}){return <div className="web-delivery__empty">{texto}</div>;}
export function Paginacao({pag,set,rotulo="Paginação",unidade=""}:{pag:ReturnType<typeof paginarCadastros>;set:(n:number)=>void;rotulo?:string;unidade?:string}){
 return pag.totalPaginas>1?<nav className="web-delivery__paginacao" aria-label={rotulo}><small aria-live="polite">{pag.inicio}–{pag.fim} de {pag.total}{unidade}</small><div><Button variant="secondary" disabled={pag.atual===0} onClick={()=>set(pag.atual-1)}>Anterior</Button>{pag.numeros.map(n=><Button key={n} variant={n===pag.atual?'primary':'quiet'} aria-current={n===pag.atual?'page':undefined} onClick={()=>set(n)}>{n+1}</Button>)}<Button variant="secondary" disabled={pag.atual+1>=pag.totalPaginas} onClick={()=>set(pag.atual+1)}>Próxima</Button></div></nav>:null;
}
export function Entregas({base,operar,ator,podeCancelarReal}:{base:BaseDelivery;operar:Operar;ator:AtorCancelamentoDelivery;podeCancelarReal?:boolean}){
 const toast=useToast(),agora=useAgora(),rosterRef=useRef<HTMLDivElement>(null);
 const [aba,setAba]=useState<'operacao'|'historico'>('operacao'),[busca,setBusca]=useState(''),[filtro,setFiltro]=useState(''),[modalidade,setModalidade]=useState(''),[entregador,setEntregador]=useState<string|null>(null),[modal,setModal]=useState<string|null>(null),[cancelamentoId,setCancelamentoId]=useState<string|null>(null),[pagina,setPagina]=useState(0);
 useEffect(()=>{setPagina(0);setEntregador(null);},[base.caixaAtualId]);
 const historico=aba==='historico',operacionais=entregasOperacionais(base);
 const operacao=operacionais.filter(entregaEmOperacao),atrasos=operacao.filter(e=>prazoEntrega(e,agora).restante<0).length;
 const filtrados=filtrarDistribuicao(operacionais,{historico,busca,situacao:filtro,modalidade,agora});
 const cadastroReal=base.prefixoSaida?[]:undefined;
 const distribuicao=distribuirEntregas(operacao,cadastroReal),porEntregador=distribuirEntregas(filtrados,cadastroReal);
 const pedidosFiltrados=(id:string)=>porEntregador.find(g=>g.id===id)?.pedidos??[];
 const quantidade=(id:string)=>pedidosFiltrados(id).length;
 const atual=historico?undefined:distribuicao.find(g=>g.id===entregador);
 const visiveis=filtrarEntregador(filtrados,atual?.id??null);
 // Um parceiro que deixou a operação não ressuscita um filtro obsoleto no retorno.
 const filtroAusente=entregador!==null&&!atual&&!historico;
 useEffect(()=>{if(filtroAusente){setEntregador(null);setPagina(0);}},[filtroAusente]);
 // Paginação por ticket, não por linha de cabeçalho; grupos podem continuar na próxima página.
 const pag=paginarCadastros(agruparSaidas(visiveis).flatMap(g=>g.pedidos),pagina),grupos=agruparSaidas(pag.visiveis);
 const fechar=()=>{setModal(null);setCancelamentoId(null);};
 const trocarAba=(v:'operacao'|'historico')=>{setAba(v);setFiltro('');setModalidade('');setEntregador(null);setPagina(0);fechar();};
 const grupoModal=modal&&operacionais.some(e=>e.id===modal)?pedidosDaSaida(base,modal):[];
 const podeCancelar=podeCancelarReal??podeCancelarEntregaGestao(ator);
 const alvoCancelamento=grupoModal.find(e=>e.id===cancelamentoId&&entregaEmOperacao(e));
 const confirmarCancelamento=async(motivo:string)=>{
  if(!alvoCancelamento||!podeCancelar||!await operar(b=>cancelarEntregaGestao(b,alvoCancelamento.id,motivo,ator),{acao:"cancelar",pedidoId:alvoCancelamento.id,motivo})){toast.error('Não foi possível cancelar esta entrega.');fechar();return;}
  toast.success('Entrega cancelada.');
  fechar();
 };
 const selecionar=(id:string)=>{setEntregador(a=>alternarFiltroDistribuicao(a,id));setPagina(0);};
 const limparEntregador=()=>{setEntregador(null);setPagina(0);};
 const ajustarFiltros=(q:string,s:string,m:string)=>{
  setBusca(q);setFiltro(s);setModalidade(m);setPagina(0);
  // Busca e situação não selecionam automaticamente nenhum cartão.
 };
 return <>
  <header className="web-delivery__header"><div><h1>Gestão de entregas</h1><p>Acompanhe as entregas e os entregadores do estabelecimento.</p></div></header>
  <Abas<'operacao'|'historico'> itens={[{id:'operacao',label:'Em operação'},{id:'historico',label:'Histórico'}]} atual={aba} trocar={trocarAba}/>
  <div className="web-delivery__gestao-filtros" data-historico={historico}><TextField label="Buscar" placeholder="Ticket, bairro ou entregador" value={busca} trailing={<Icon nome="search"/>} onChange={e=>ajustarFiltros(e.target.value,filtro,modalidade)}/><SelectField label="Situação" value={filtro} options={historico?[{value:'',label:'Todas'},{value:'entregue',label:'Entregues'},{value:'cancelado',label:'Canceladas'}]:[{value:'',label:'Todas'},{value:'disponivel',label:'Disponíveis'},{value:'rota',label:'Em rota'},{value:'atrasadas',label:'Atrasadas'}]} onChange={e=>ajustarFiltros(busca,e.target.value,modalidade)}/><SelectField label="Modalidade" value={modalidade} options={[{value:'',label:'Todas'},...options(MODALIDADES)]} onChange={e=>ajustarFiltros(busca,filtro,e.target.value)}/></div>
  <div className={historico?'web-delivery__history':'web-delivery__distribution'}>
   {!historico&&<aside className="web-delivery__roster"><h2>Distribuição</h2><div ref={rosterRef} className="web-delivery__roster-list" data-mobbi-carrossel="amplo" aria-label="Distribuição por entregador">{distribuicao.map(g=>{
    const n=quantidade(g.id),late=pedidosFiltrados(g.id).filter(e=>prazoEntrega(e,agora).restante<0).length;
    return <Button key={g.id} className="web-delivery__rider" labelFull variant="quiet" aria-pressed={atual?.id===g.id} onClick={()=>selecionar(g.id)}><span className="web-delivery__rider-content"><span className="web-delivery__rider-top"><span className="web-delivery__rider-name">{g.nome}</span><span className="web-delivery__symbol">{g.id==='sem-entregador'?<Icon nome="inbox"/>:g.nome.split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase()}</span></span><span className="web-delivery__rider-bottom"><span className="web-delivery__rider-qty"><strong>{n}</strong> <span>{n===1?'pedido':'pedidos'}</span></span><small className={late>0?'web-delivery__late':undefined}>{late>0?late+' '+(late===1?'atrasado':'atrasados'):'Sem atrasos'}</small></span></span></Button>;
   })}</div><IndicadoresCarrossel trilho={rosterRef} rotulos={distribuicao.map(g=>g.nome)} informativo/></aside>}
   <section className="web-delivery__panel web-delivery__distribution-detail">
    <div className="web-delivery__distribution-head"><div><h2>{historico?'Histórico de entregas':atual?.nome??'Todas as entregas'}</h2><small>{historico?'Histórico do caixa atual':visiveis.length+' '+(visiveis.length===1?'pedido':'pedidos')+' · '+(atual?'Entregador selecionado':'Sem filtro de entregador')}</small></div>{atual&&<Button variant="quiet" onClick={limparEntregador}>Limpar</Button>}</div>
    {!grupos.length?<Vazio texto="Nenhum pedido neste filtro."/>:grupos.map(g=>{
     const todos=pedidosDaSaida(base,g.pedidos[0].id),agrupada=todos.length>1;
     return <div className="web-delivery__distribution-group" key={g.id}>{agrupada&&<div className="web-delivery__run-head"><strong>Saída agrupada {g.id.length>14?g.id.slice(0,10):g.id}</strong><small>{resumoSaida(todos)}</small></div>}{g.pedidos.map(e=><div key={e.id} className="web-delivery__distribution-row">
      <div className="web-delivery__distribution-order"><div><strong>#{e.ticket??e.id}</strong><small>{e.cliente} · {e.bairro}</small>{!atual&&<small>{e.entregador||'Sem entregador'}</small>}</div></div>
      <div className="web-delivery__cell"><Prazo e={e} agora={agora}/><small>{historico?momentoEntrega(e):'Até '+hora(e.prazoEm)}</small>{!historico&&<small>{situacao(e)}</small>}</div>
      <Button variant="secondary" onClick={()=>setModal(e.id)}>Detalhes</Button>
     </div>)}</div>;
    })}
   </section>
  </div>
  <div className="web-delivery__list-tools"><small>{pag.total} {pag.total===1?'pedido encontrado':'pedidos encontrados'}</small>{!historico&&atrasos>0&&<small className="web-delivery__late">{atrasos} {atrasos===1?'pedido atrasado':'pedidos atrasados'} na operação</small>}</div>
  <Paginacao pag={pag} set={setPagina}/>
  {grupoModal.length>0&&!alvoCancelamento&&<DetalhesEntregaModal itens={grupoModal} agora={agora} historico={historico} podeCancelar={podeCancelar} voltar={fechar} cancelar={setCancelamentoId}/>}
  {alvoCancelamento&&podeCancelar&&<CancelarEntregaModal key={alvoCancelamento.id} e={alvoCancelamento} voltar={()=>setCancelamentoId(null)} confirmar={confirmarCancelamento}/>}
 </>;
}
function IconePin(){
 return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>;
}
function DetalhesEntregaModal({itens,agora,historico,podeCancelar,voltar,cancelar}:{itens:Entrega[];agora:number;historico:boolean;podeCancelar:boolean;voltar:()=>void;cancelar:(id:string)=>void}){
 const elegiveis=itens.filter(e=>!historico&&podeCancelar&&entregaEmOperacao(e));
 const grupo=itens.length>1;
 const unico=itens.length===1&&elegiveis.length===1;
 return <Modal open title={grupo?'Detalhes da saída':'Detalhes da entrega'} className="web-delivery__gestao-modal web-delivery__detalhes-modal" onRequestClose={voltar} footer={<>
  {unico&&<Button variant="danger" onClick={()=>cancelar(elegiveis[0].id)}>Cancelar entrega</Button>}
  <Button variant="secondary" onClick={voltar}>Fechar</Button>
 </>}>
  <div className="delivery-details">
   {itens.map(e=>{
    const end=linhasEndereco(e),fin=estadoFinanceiro(e),pill=pillFinanceira(fin);
    const aceite=e.aceitoEm!==null?hora(e.aceitoEm):'Aguardando aceite';
    const entrega=e.status==='entregue'?hora(e.entregueEm):e.status==='cancelado'?'Cancelada':'Não realizada';
    return <div className="delivery-details__item" key={e.id}>
     <div className="delivery-details__head">
      <span className="delivery-details__ticket">#{String(e.ticket??e.id).padStart(3,'0')}</span>
      <div className="delivery-details__identidade"><strong>{e.cliente}</strong><small>{situacao(e)}</small></div>
      <Prazo e={e} agora={agora}/>
     </div>
     <div className="delivery-details__endereco">
      <div className="delivery-details__endereco-titulo"><IconePin/><strong>Endereço de entrega</strong></div>
      <p>{end.principal}</p>
      {end.complemento&&<p>{end.complemento}</p>}
      {end.secundaria&&<small>{end.secundaria}</small>}
     </div>
     <div className="delivery-details__metadata">
      <div className="delivery-details__metadata-row"><span className="delivery-details__metadata-label">Entregador</span><span className="delivery-details__metadata-value">{e.entregador||'Sem entregador'}</span></div>
      <div className="delivery-details__metadata-row"><span className="delivery-details__metadata-label">Prazo de entrega</span><span className="delivery-details__metadata-value">{hora(e.prazoEm)}</span></div>
      <div className="delivery-details__metadata-row"><span className="delivery-details__metadata-label">Aceite</span><span className={e.aceitoEm===null?'delivery-details__metadata-value delivery-details__metadata-value--muted':'delivery-details__metadata-value'}>{aceite}</span></div>
      <div className="delivery-details__metadata-row"><span className="delivery-details__metadata-label">Entrega</span><span className={e.status!=='entregue'&&e.status!=='cancelado'?'delivery-details__metadata-value delivery-details__metadata-value--muted':'delivery-details__metadata-value'}>{entrega}</span></div>
     </div>
     <div className="delivery-details__financeiro">
      <div className="delivery-details__financeiro-linha"><span>Frete cobrado</span><strong>{e.frete===null?'Não registrado':moeda(e.frete)}</strong></div>
      <hr/>
      <div className="delivery-details__financeiro-total">
       <div><span>{rotuloFinanceiro(fin)}</span><StatusBadge tone={pill.tom}>{pill.rotulo}</StatusBadge></div>
       <strong>{moeda(e.total)}</strong>
      </div>
     </div>
     {e.historico.filter(h=>h.acao!=='Cancelamento da entrega').length>0&&<div className="delivery-details__historico">{e.historico.filter(h=>h.acao!=='Cancelamento da entrega').map((h,i)=><small key={i}>{hora(h.em)} · {h.acao}: {h.detalhe}</small>)}</div>}
     <DadosCancelamento e={e}/>
     {grupo&&!historico&&podeCancelar&&entregaEmOperacao(e)&&<div className="web-delivery__cancel-action"><Button variant="danger" onClick={()=>cancelar(e.id)}>Cancelar entrega</Button></div>}
    </div>;
   })}
  </div>
 </Modal>;
}
function DadosCancelamento({e}:{e:Entrega}){
 if(!e.cancelamento)return null;
 return <div className="web-delivery__cancel-info"><small><strong>Motivo:</strong> {e.cancelamento.motivo}</small><small>Cancelado por {e.cancelamento.usuarioNome} · {new Date(e.cancelamento.em).toLocaleString('pt-BR')}</small></div>;
}
function IconeAlerta(){
 return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>;
}
function IconeInfo(){
 return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>;
}
function CancelarEntregaModal({e,voltar,confirmar}:{e:Entrega;voltar:()=>void;confirmar:(motivo:string)=>void}){
 const [motivo,setMotivo]=useState('');
 const temValores=Number.isSafeInteger(e.total)&&typeof e.pagamento==='string';
 const financeiro=estadoFinanceiro(e);
 const situacaoConhecida=financeiro==='pago'||financeiro==='a_receber';
 const pago=financeiro==='pago';
 const pill=pillFinanceira(financeiro);
 const valor=temValores?`R$ ${(Number(e.total)/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}`:'';
 return <Modal open title="Cancelar entrega" className="web-delivery__gestao-modal web-delivery__cancelar-modal" onRequestClose={voltar} footer={<><Button variant="secondary" onClick={voltar}>Voltar</Button><Button variant="danger" disabled={!motivo.trim()} onClick={()=>confirmar(motivo)}>Confirmar cancelamento</Button></>}>
  <div className="web-delivery__form">
   <div className="web-delivery__cancel-resumo">
    <span className="web-delivery__cancel-ticket">#{String(e.ticket??e.id).padStart(3,'0')}</span>
    <div className="web-delivery__cancel-identidade">
     <strong>Pedido</strong>
     {(temValores||financeiro!==null)&&<StatusBadge tone={pill.tom}>{pill.rotulo}</StatusBadge>}
    </div>
    {temValores&&<div className="web-delivery__cancel-valor"><small>{rotuloFinanceiro(financeiro)}</small><strong>{valor}</strong></div>}
   </div>
   {situacaoConhecida&&<div className={`web-delivery__cancel-aviso${pago?'':' web-delivery__cancel-aviso--neutro'}`} role="status">
    <span className="web-delivery__cancel-aviso-icone">{pago?<IconeAlerta/>:<IconeInfo/>}</span>
    <div>
     <strong>{pago?'Este pedido já foi pago':'Este pedido ainda não foi pago'}</strong>
     <p>{pago?`Ao confirmar o cancelamento, será gerada uma pendência de estorno${temValores?' de '+valor:''} em Contas a receber.`:'Ao confirmar o cancelamento, a entrega, o pedido e a cobrança pendente serão cancelados.'}</p>
    </div>
   </div>}
   {!situacaoConhecida&&<InlineNotice>Esta ação também cancela o pedido e eventual pendência financeira.</InlineNotice>}
   <TextAreaField label="Motivo do cancelamento" required value={motivo} maxLength={300} placeholder="Informe o motivo do cancelamento" onChange={ev=>setMotivo(ev.target.value)}/>
   <InlineNotice>Esta entrega sairá da operação e ficará no histórico do caixa de origem. O motivo fica registrado na auditoria.</InlineNotice>
  </div>
 </Modal>;
}
function Ocorrencia({fechar,confirmar}:{fechar:()=>void;confirmar:(motivo:string,observacao:string,retornar:boolean)=>void}){
 const [motivo,setMotivo]=useState(''),[obs,setObs]=useState(''),[retornar,setRetornar]=useState(false);
 return <Modal open title="Registrar ocorrência" onRequestClose={fechar} footer={<><Button variant="secondary" onClick={fechar}>Cancelar</Button><Button disabled={!motivo||motivo==='Outro'&&!obs.trim()} onClick={()=>confirmar(motivo,obs,retornar)}>Registrar</Button></>}><div className="web-delivery__form"><SelectField label="Motivo" placeholder="Selecione" value={motivo} options={options(MOTIVOS)} onChange={e=>setMotivo(e.target.value)}/><TextAreaField label="Observação" value={obs} maxLength={300} onChange={e=>setObs(e.target.value)}/><CheckboxField label="Devolver esta entrega às corridas disponíveis" checked={retornar} onChange={e=>setRetornar(e.target.checked)}/><small>O pedido não será cancelado.</small></div></Modal>;
}
function ConfirmarEntrega({e,fechar,confirmar}:{e:Entrega;fechar:()=>void;confirmar:()=>void}){
 return <Modal open title="Confirmar entrega?" onRequestClose={fechar} footer={<><Button variant="secondary" onClick={fechar}>Cancelar</Button><Button onClick={confirmar}>Confirmar entrega</Button></>}><div className="web-delivery__form"><strong>#{e.ticket??e.id} · {e.cliente}</strong><small>{e.endereco} · {e.bairro}</small></div></Modal>;
}
export function Corridas({base,operar,motoboy=MOTOBOY_SIMULADO,real=false,permissoes,tenant='',usuarioId='',autorizadoToque=false}:{base:BaseDelivery;operar:Operar;motoboy?:{id:string;nome:string};real?:boolean;permissoes?:string[];tenant?:string;usuarioId?:string;autorizadoToque?:boolean}){
 const toast=useToast(),agora=useAgora();
 const pode=(a:string)=>!real||Boolean(permissoes?.includes('delivery.corridas.'+a));
 const [aba,setAba]=useState<AbaCorridas>('disponiveis'),[modal,setModal]=useState<ModalOperacao|null>(null),[rotaDestino,setRotaDestino]=useState(''),[pagina,setPagina]=useState(0);
 const [feedback,setFeedback]=useState<FeedbackAceite|null>(null);
 const [modoSelecao,setModoSelecao]=useState(false),[selecionados,setSelecionados]=useState<string[]>([]);
 const transicao=useRef(false),temporizador=useRef<number|null>(null);
 useEffect(()=>()=>{if(temporizador.current!==null)window.clearTimeout(temporizador.current);},[]);
 useEffect(()=>{setPagina(0);setModoSelecao(false);setSelecionados([]);},[base.caixaAtualId]);
 const disponiveis=corridasDoEntregador(base,motoboy.id,'disponiveis'),minhas=corridasDoEntregador(base,motoboy.id,'minhas'),historico=corridasDoEntregador(base,motoboy.id,'historico');
 // A operação é confirmada ao completar 1400ms; o cartão fica apenas como
 // fotografia visual por 220ms para exibir o verde, sem retornar à fila real.
 const ofertasVisuais=ofertasComFeedback(disponiveis,feedback);
 const pendentes=minhas.flatMap(g=>g.pedidos).filter(e=>e.status==='rota'&&e.aceitoEm!==null&&e.saida).map(e=>e.id);
 const selecionando=aba==='minhas'&&modoSelecao;
 const selecionadosValidos=selecionados.filter(id=>pendentes.includes(id));
 const podeIniciar=pode("agrupar")&&podeAgruparCorridasProprias(base,pendentes,motoboy.id);
 const podeAgrupar=podeAgruparCorridasProprias(base,selecionadosValidos,motoboy.id);
 useEffect(()=>{
  const validos=new Set(base.entregas.filter(e=>e.status==='rota'&&e.entregadorId===motoboy.id&&e.modalidade===MODALIDADES[0]&&e.aceitoEm!==null&&e.saida).map(e=>e.id));
  setSelecionados(ids=>ids.every(id=>validos.has(id))?ids:ids.filter(id=>validos.has(id)));
 },[base,motoboy.id]);
 const lista=aba==='disponiveis'?ofertasVisuais:aba==='minhas'?minhas:historico,pag=paginarCadastros(lista,pagina);
 const fechar=()=>{setModal(null);setRotaDestino('');};
 const trocar=(v:AbaCorridas)=>{
  if(temporizador.current!==null)window.clearTimeout(temporizador.current);
  temporizador.current=null;transicao.current=false;setFeedback(null);
  setAba(v);setPagina(0);setModoSelecao(false);setSelecionados([]);fechar();
 };
 const salvar=async(acao:(b:BaseDelivery)=>BaseDelivery|null,mensagem:string,comando:AcaoDelivery)=>{if(!await operar(acao,comando)){toast.error('Esta corrida não está mais disponível para esta ação.');return false;}toast.success(mensagem);return true;};
 const entrarSelecao=()=>{if(aba!=='minhas'||!podeIniciar)return;fechar();setSelecionados([]);setModoSelecao(true);setPagina(0);};
 const sairSelecao=()=>{setModoSelecao(false);setSelecionados([]);fechar();};
 const alternarSelecao=(id:string)=>{
  if(!selecionando||!pendentes.includes(id))return;
  setSelecionados(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);
 };
 const agrupar=async()=>{
  if(!selecionando||!podeAgrupar)return;
  if(await salvar(b=>agruparCorridasProprias(b,selecionadosValidos,motoboy.id),'Corridas agrupadas.',{acao:'agrupar',ids:selecionadosValidos})){sairSelecao();setPagina(0);}
 };
 const desagrupar=async(saida:string)=>{
  if(aba!=='minhas'||selecionando)return;
  if(await salvar(b=>desagruparCorridasProprias(b,saida,motoboy.id),'Entregas pendentes desagrupadas.',{acao:'desagrupar',saida})){fechar();setPagina(0);}
 };
 const aceitar=async(id:string)=>{
  if(transicao.current||!pode("aceitar"))return false;
  const indice=disponiveis.findIndex(g=>g.pedidos.some(e=>e.id===id));
  if(indice<0)return false;
  transicao.current=true;
  if(!await salvar(b=>aceitarCorrida(b,id,motoboy.id),'Corrida aceita.',{acao:'aceitar',pedidoId:id})){transicao.current=false;return false;}
  setFeedback({grupo:disponiveis[indice],indice});
  temporizador.current=window.setTimeout(()=>trocar('minhas'),220);
  return true;
 };
 const grupoModal=modal?lista.find(g=>g.pedidos.some(e=>e.id===modal.id)):undefined;
 const itemModal=grupoModal?.pedidos.find(e=>e.id===modal?.id);
 return <>
  <header className="web-delivery__header"><div><h1>Corridas</h1><p>Olá, {motoboy.nome}.</p></div><CorridasToque usuarioId={usuarioId||motoboy.id} estabelecimentoId={tenant} permitido={pode('consultar')} autorizado={!real||autorizadoToque} disponiveis={disponiveis.flatMap(g=>g.pedidos.map(e=>e.id))}/></header>
  <Abas<AbaCorridas> itens={[{id:'disponiveis',label:'Disponíveis',contagem:disponiveis.length},{id:'minhas',label:'Minhas corridas',contagem:minhas.length},{id:'historico',label:'Histórico'}]} atual={aba} trocar={trocar}/>
  {aba==='minhas'&&<div className="web-delivery__group-toolbar">
   {selecionando?<><div className="web-delivery__group-summary" aria-live="polite"><strong>{selecionadosValidos.length} {selecionadosValidos.length===1?'selecionada':'selecionadas'}</strong><small>{selecionadosValidos.length<2?'Selecione duas ou mais entregas.':!podeAgrupar?'Selecione entregas de saídas diferentes.':'A ordem de seleção define a ordem da lista.'}</small></div><div className="web-delivery__actions"><Button variant="secondary" onClick={sairSelecao}>Sair da seleção</Button><Button disabled={!podeAgrupar} onClick={agrupar}><Icon nome="group"/> Agrupar</Button></div></>:<Button variant="secondary" disabled={!podeIniciar} onClick={entrarSelecao}><Icon nome="group"/> Agrupar corridas</Button>}
  </div>}
  <div className="web-delivery__lista" aria-live="polite">{pag.visiveis.length?pag.visiveis.map(g=>aba==='disponiveis'?<Oferta key={g.id} g={g} agora={agora} detalhes={()=>{if(!transicao.current)setModal({tipo:'detalhes',id:g.pedidos[0].id});}} aceitar={()=>aceitar(g.pedidos[0].id)} bloqueado={Boolean(feedback)||!pode("aceitar")} confirmado={feedback?.grupo.id===g.id}/>:<CorridaAtiva key={g.id} g={g} agora={agora} detalhes={()=>setModal({tipo:'detalhes',id:g.pedidos[0].id})} podeFinalizar={pode('finalizar')} concluir={id=>{if(pode('finalizar'))setModal({tipo:'confirmar',id});}} selecao={selecionando?{ids:selecionadosValidos,alternar:alternarSelecao}:undefined} desagrupar={aba==='minhas'&&pode('agrupar')&&(g.pedidos.length>1||g.pedidos.some(e=>e.status==='rota'&&e.grupo===true))?()=>desagrupar(g.id):undefined}/>):<Vazio texto={aba==='disponiveis'?'Nenhuma corrida disponível no momento.':aba==='minhas'?'Você não possui corridas em andamento.':'Nenhuma corrida concluída neste caixa.'}/>}</div>
  <Paginacao pag={pag} set={setPagina}/>
  {modal?.tipo==='detalhes'&&grupoModal&&<Modal open title={tituloCorrida(grupoModal.pedidos)} onRequestClose={fechar} footer={<><Button variant="secondary" onClick={fechar}>Fechar</Button>{aba==='disponiveis'&&<AceitarCorridaButton aceitar={()=>aceitar(grupoModal.pedidos[0].id)} bloqueado={Boolean(feedback)||!pode("aceitar")}/>}</>}>
   <div className="web-delivery__form"><small>Retirada no estabelecimento · {distancia(grupoModal.pedidos)}</small>{grupoModal.pedidos.map(e=><div key={e.id} className="web-delivery__detail">
    <div className="web-delivery__destination-head"><div className="web-delivery__cell"><small>Pedido #{e.ticket??e.id}</small><strong>{e.cliente} · {e.bairro}</strong><small>{e.endereco}</small><small>Referência: {e.referencia}</small><small>Distância de referência: {km(e.distanciaKm)}</small></div>{entregaEmOperacao(e)&&<Button variant="quiet" className="web-delivery__route-action" onClick={()=>{if(real)window.open("https://www.google.com/maps/dir/?api=1&destination="+encodeURIComponent(e.endereco),"_blank","noopener,noreferrer");else setRotaDestino(e.id);}}><Icon nome="navigation"/> Rota</Button>}</div>
    {rotaDestino===e.id&&<InlineNotice>Rota da entrega #{e.ticket??e.id}: {e.endereco} · {e.bairro}. Endereço fictício: a abertura do Google Maps será integrada à operação real na Etapa 2.</InlineNotice>}
    <div className="web-delivery__detail-head"><Prazo e={e} agora={agora}/><small>{momentoEntrega(e)}</small></div>
    <small>Valor do pedido: {moeda(e.total)} · Frete: {e.frete===null?'Não registrado':moeda(e.frete)}</small><small>{e.pagamento}{(e.troco??0)>0?' · Troco: '+moeda(e.troco):''}</small><DadosCancelamento e={e}/>{e.historico.filter(h=>h.acao==='Agrupamento'||h.acao==='Desagrupamento').map((h,i)=><small key={i}>{hora(h.em)} · {h.acao}: {h.detalhe.split(' · ')[0]}</small>)}
    {aba==='minhas'&&!selecionando&&e.status==='rota'&&<div className="web-delivery__actions"><Button disabled={!pode("ocorrencias")} variant="secondary" onClick={()=>setModal({tipo:'ocorrencia',id:e.id})}>Ocorrência</Button><Button disabled={!pode("finalizar")} onClick={()=>setModal({tipo:'confirmar',id:e.id})}>Confirmar entrega</Button></div>}
   </div>)}</div>
  </Modal>}
  {modal?.tipo==='confirmar'&&itemModal&&<ConfirmarEntrega e={itemModal} fechar={fechar} confirmar={async()=>{if(await salvar(b=>concluirEntregaPropria(b,itemModal.id,motoboy.id),'Entrega confirmada.',{acao:'entregar',pedidoId:itemModal.id}))fechar();}}/>}
  {modal?.tipo==='ocorrencia'&&itemModal&&<Ocorrencia fechar={fechar} confirmar={async(motivo,obs,retornar)=>{if(await salvar(b=>registrarOcorrenciaPropria(b,itemModal.id,motoboy.id,motivo,obs,retornar),'Ocorrência registrada.',{acao:'ocorrencia',pedidoId:itemModal.id,motivo,observacao:obs,retornar}))fechar();}}/>}
 </>;
}
function Oferta({g,agora,detalhes,aceitar,bloqueado,confirmado=false}:{g:SaidaDelivery;agora:number;detalhes:()=>void;aceitar:()=>boolean|Promise<boolean>;bloqueado:boolean;confirmado?:boolean}){
 const e=g.pedidos[0];
 return <article className="web-delivery__offer">
  <div className="web-delivery__identidade"><span className="web-delivery__symbol"><Icon nome="bike"/></span><div><strong>Pedido #{e.ticket??e.id}</strong></div></div>
  <div className="web-delivery__destination"><span><Icon nome="map"/><strong>{e.bairro}</strong></span></div>
  <div className="web-delivery__offer-time"><Icon nome="clock"/><span>{hora(e.prazoEm)}</span></div>
  <div className="web-delivery__offer-meta"><Prazo e={e} agora={agora}/><small>{distancia([e])}</small></div>
  <div className="web-delivery__offer-mobile-meta"><small>Retirada na loja</small><small>{distancia([e])}</small></div>
  <div className="web-delivery__offer-actions"><Button variant="secondary" disabled={confirmado} onClick={detalhes}>Detalhes</Button><AceitarCorridaButton aceitar={aceitar} bloqueado={bloqueado} confirmado={confirmado}/></div>
 </article>;
}
type SelecaoCorrida={ids:string[];alternar:(id:string)=>void};
function SelecionarCorrida({e,selecao}:{e:Entrega;selecao:SelecaoCorrida}){
 const indice=selecao.ids.indexOf(e.id);
 return <CheckboxField className="web-delivery__group-checkbox" label={indice>=0?(indice+1)+'ª selecionada':'Selecionar'} aria-label={'Selecionar pedido #'+(e.ticket??e.id)} checked={indice>=0} onChange={()=>selecao.alternar(e.id)}/>;
}
function CorridaAtiva({g,agora,detalhes,concluir,selecao,desagrupar,podeFinalizar=true}:{podeFinalizar?:boolean;g:SaidaDelivery;agora:number;detalhes:()=>void;concluir:(id:string)=>void;selecao?:SelecaoCorrida;desagrupar?:()=>void}){
 const itens=g.pedidos,n=itens.filter(e=>!entregaEmOperacao(e)).length,canceladas=itens.some(e=>e.status==='cancelado'),selecionada=Boolean(selecao&&itens.some(e=>selecao.ids.includes(e.id)));
 if(itens.length===1){
  const e=itens[0];
  return <article className="web-delivery__active-run" data-selecionada={selecionada}><div className="web-delivery__active-single"><div className="web-delivery__identidade"><span className="web-delivery__symbol"><Icon nome="bike"/></span><div><strong>Pedido #{e.ticket??e.id}</strong><small>{e.cliente} · {e.bairro}</small><small>{momentoEntrega(e)}</small></div></div><Prazo e={e} agora={agora}/></div><div className="web-delivery__active-footer" data-individual="true"><Button variant="secondary" onClick={detalhes}>Detalhes</Button>{e.status==='rota'&&(selecao?<SelecionarCorrida e={e} selecao={selecao}/>:<Button disabled={!podeFinalizar} onClick={()=>concluir(e.id)}>Entregue</Button>)}</div></article>;
 }
 return <article className="web-delivery__active-run" data-selecionada={selecionada}><div className="web-delivery__detail-head"><div className="web-delivery__identidade"><span className="web-delivery__symbol"><Icon nome="group"/></span><div><strong>Saída agrupada {g.id.length>14?g.id.slice(0,10):g.id}</strong><small>{n===itens.length?(canceladas?'Encerrada':'Concluída'):'Em rota'} · {resumoSaida(itens)}</small></div></div><PrazoGrupo itens={itens} agora={agora}/></div>
  <progress className="web-delivery__progress" aria-label="Entregas encerradas" max={itens.length} value={n}/>
  {itens.map((e,i)=><div className="web-delivery__active-stop" key={e.id}><div className="web-delivery__identidade"><span className={'web-delivery__stop-number'+(e.status==='entregue'?' is-done':'')}>{e.status==='entregue'?<Icon nome="check"/>:i+1}</span><div><strong>#{e.ticket??e.id} · {e.bairro}</strong><small>{e.cliente} · {momentoEntrega(e)}</small><Prazo e={e} agora={agora}/></div></div>{e.status==='rota'&&(selecao?<SelecionarCorrida e={e} selecao={selecao}/>:<Button disabled={!podeFinalizar} onClick={()=>concluir(e.id)}>Entregue</Button>)}</div>)}
  <div className="web-delivery__active-footer">{desagrupar&&!selecao&&<Button variant="quiet" onClick={desagrupar}>Desagrupar</Button>}<Button variant="secondary" onClick={detalhes}>Detalhes</Button></div>
 </article>;
}






