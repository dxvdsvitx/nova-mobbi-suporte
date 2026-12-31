import {consultarDetalhesImpressao,consultarExpedicaoDireta} from './impressao/detalhes-impressao.service';
import type {ExpedicaoLocal} from './impressao/expedicao-local.model.mjs';
import {freteAvulso} from '../delivery/frete-pedido.model.mjs';
import {useEffect,useState, type ReactNode} from 'react';
import {Button,InlineNotice,Modal,StatusBadge} from '@mobbi/ui';
import {formatoValorPedido,pillFinanceiraPedido,rotuloPedidoFila,type ResumoFilaPedido} from './pedidosFila.model.mjs';
import {rotuloDestinoDemo} from '../financeiro/destinos-demo.model.mjs';
import './pedido-detalhes.css';

const situacoes={novo:'Novo',confirmado:'Em execução',finalizado:'Finalizado',cancelado:'Cancelado'};
const tons={novo:'info',confirmado:'warning',finalizado:'success',cancelado:'danger'} as const;
const atendimentos={local:'Consumo local',retirada:'Retirada',entrega:'Delivery'};
const metodos:Record<string,string>={dinheiro:'Dinheiro',debito_presencial:'Débito presencial',credito_presencial:'Crédito presencial',pix_presencial:'Pix',pix_online:'Pix online',credito_online:'Crédito online'};
function data(ms:number|null|undefined,fuso?:string){return typeof ms==='number'&&Number.isFinite(ms)?new Intl.DateTimeFormat('pt-BR',{timeZone:fuso,dateStyle:'short',timeStyle:'short'}).format(ms):'Data indisponível';}
export function PedidoDetalhes({pedido:p,semValores=false,fuso,simulado=false,financeiroDataMs,acessoExpedicao,onClose,acoes,acaoImpressao,extra}:{pedido:ResumoFilaPedido;semValores?:boolean;fuso?:string;simulado?:boolean;financeiroDataMs?:number|null;acessoExpedicao?:{tenant:string;uid:string};onClose:()=>void;acoes?:ReactNode;acaoImpressao?:ReactNode;extra?:ReactNode}){
 const [expandido,setExpandido]=useState(false);
 const [expedicao,setExpedicao]=useState<ExpedicaoLocal|null>(null),[erroExpedicao,setErroExpedicao]=useState(false);
 useEffect(()=>{
  setExpedicao(null);setErroExpedicao(false);
  if(semValores||simulado||!acessoExpedicao||p.atendimento?.tipo!=='entrega'||p.inconsistente||p.situacao!=='finalizado'&&p.estadoConciliacao!=='pendente')return;
  let ativo=true;
  const {tenant,uid}=acessoExpedicao;
  void (p.situacao==='finalizado'?consultarDetalhesImpressao(tenant,uid,p):consultarExpedicaoDireta(tenant,uid,p)).then(d=>{if(ativo)setExpedicao(d);}).catch(()=>{if(ativo)setErroExpedicao(true);});
  return()=>{ativo=false;};
 },[acessoExpedicao?.tenant,acessoExpedicao?.uid,p.id,p.versao,p.revisaoFinanceira,p.estadoConciliacao,p.situacao,semValores,simulado]);
 const entrega=expedicao?.pedidoId===p.id&&expedicao.versao===p.versao?expedicao.atendimento:null;
 const atendimento=p.atendimento?atendimentos[p.atendimento.tipo]:'Não informado';
 const identidade=p.inconsistente?'Pedido requer conferência':p.nomeClientePrevia||p.atendimento?.referencia||atendimento;
 const pill=semValores?null:(financeiroDataMs!==undefined&&p.situacao==='cancelado'&&p.pagamento==='confirmado'?{rotulo:'Estorno pendente',tom:'warning' as const}:pillFinanceiraPedido(p,semValores));
 const parcelas=p.estimativa?.parcelasPrevistas??p.parcelas??[];
 const momento=p.estimativa?.momentoPagamento??p.momentoPagamento;
 const formas=[...new Set(parcelas.map(x=>metodos[x.metodo]||'Não informado'))];
 const forma=formas.length>1?'Pagamento dividido':formas[0]||(momento==='depois'?'A definir':'Não informado');
 const total=p.estimativa?.totalPrevistoCentavos??p.totalCentavos;
 const conciliacao=p.estadoConciliacao==='pendente';
 const rotuloTotal=p.pagamento==='estornado'?'Total estornado':p.pagamento==='confirmado'&&p.situacao!=='cancelado'?'Total pago':'Total do pedido';
 const numero=Number.isInteger(p.numeroPedido)?`#${String(p.numeroPedido).padStart(3,'0')}`:'—';
 return <Modal open title="Detalhes do pedido" className="mb-modal--pedido-detalhes" onRequestClose={onClose} footer={acoes}>
  <div className="web-pedido-detalhe">
   <div className="web-pedido-detalhe__cabecalho"><span className="web-pedido-detalhe__ticket">{numero}</span><div className="web-pedido-detalhe__identidade"><div className="web-pedido-detalhe__nome"><strong>{identidade}</strong></div><small>{!Number.isInteger(p.numeroPedido)&&`${rotuloPedidoFila(p)} · `}{data(p.criadoEmMs,fuso)}</small><div className="web-pedido-detalhe__situacoes"><StatusBadge tone={tons[p.situacao]}>{situacoes[p.situacao]}</StatusBadge>{pill&&<StatusBadge tone={pill.tom}>{pill.rotulo}</StatusBadge>}</div></div>{acaoImpressao&&<div className="web-pedido-detalhe__impressao">{acaoImpressao}</div>}</div>
   {p.inconsistente&&<InlineNotice>Não foi possível confirmar este pedido. Atualize a consulta antes de operar.</InlineNotice>}
   {simulado&&<small className="web-pedido-detalhe__nota">Pedido de demonstração.</small>}
   <div className={`web-pedido-detalhe__faixa${semValores?' web-pedido-detalhe__faixa--operacional':''}`}>
    <div><small>Atendimento</small><strong>{atendimento}</strong>{p.atendimento?.referencia&&p.atendimento.referencia!==identidade&&<span>{p.atendimento.referencia}</span>}{p.atendimento?.bairro&&<span>{p.atendimento.bairro}</span>}{p.atendimento?.previsao&&<span>Previsão: {p.atendimento.previsao}</span>}</div>
    {!semValores&&<><div><small>Pagamento</small><strong>{forma}</strong></div><div><small>Condição</small><strong>{momento==='antes'?'Antecipado':momento==='depois'?'Posterior':'Não informada'}</strong></div></>}
   </div>
   <section className="web-pedido-detalhe__itens" aria-label="Itens do pedido"><div className="web-pedido-detalhe__secao"><h3><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 8h6M9 12h6M9 16h6"/></svg>Itens do pedido</h3><small>{p.itens.reduce((n,i)=>n+i.quantidade,0)} un.</small></div>
    {p.itens.map((i,idx)=><div className="web-pedido-detalhe__item" key={`${idx}:${i.nome}`}><span className="web-pedido-detalhe__quantidade">{i.quantidade}×</span><div><strong>{i.nome}</strong>{i.variacao&&<small>{i.variacao}</small>}{i.escolhas.map((e,j)=><small key={j}>· {e.quantidade>1?`${e.quantidade}× `:''}{e.nome}</small>)}</div>{!semValores&&<span>{formatoValorPedido(p.estimativa?.subtotaisPrevistosCentavos[idx]??i.subtotalCentavos)}</span>}</div>)}
    {!semValores&&p.frete&&<div className="web-pedido-detalhe__item"><span className="web-pedido-detalhe__quantidade"> </span><div><strong>{freteAvulso(p.frete)?'Frete avulso':'Frete'}</strong><small>{p.frete.tempoMin}–{p.frete.tempoMax} min</small></div><span>{p.frete.valorCentavos===0?'Grátis':formatoValorPedido(p.frete.valorCentavos)}</span></div>}
   </section>
   {p.atendimento?.observacoesCozinha&&<section className="web-pedido-detalhe__extra"><h3>Observações da cozinha</h3><p>{p.atendimento.observacoesCozinha}</p></section>}
   {!semValores&&entrega?.observacoesEntrega&&<section className="web-pedido-detalhe__extra"><h3>Observações da entrega</h3><p>{entrega.observacoesEntrega}</p></section>}
   {!semValores&&erroExpedicao&&<InlineNotice>Dados da entrega indisponíveis no momento.</InlineNotice>}
   {p.motivoCancelamento&&<section className="web-pedido-detalhe__extra"><h3>Motivo do cancelamento</h3><p>{p.motivoCancelamento}</p>{!semValores&&p.comentarioCancelamento&&<p>{p.comentarioCancelamento}</p>}{p.canceladoPorPrevia&&<small>Cancelado por {p.canceladoPorPrevia} · {data(p.atualizadoEmMs,fuso)}</small>}</section>}
   {!semValores&&<section className="web-pedido-detalhe__pagamento"><div className="web-pedido-detalhe__total"><div><strong>{rotuloTotal}</strong><Button className="web-pedido-detalhe__ver-pagamento" variant="quiet" aria-expanded={expandido} onClick={()=>setExpandido(v=>!v)}>{expandido?'Ocultar detalhes':'Detalhes do pagamento'}</Button></div><strong>{formatoValorPedido(total)}</strong></div>
    {expandido&&<div className="web-pedido-detalhe__parcelas"><small>{conciliacao||p.pagamento==='a_confirmar'?'Formas previstas':'Formas registradas'}</small>{parcelas.length?parcelas.map((x,i)=><div key={i}><span>{metodos[x.metodo]||'Não informado'}{p.destinosDemo?.[i]&&rotuloDestinoDemo(p.destinosDemo[i])&&<small> · {rotuloDestinoDemo(p.destinosDemo[i])}</small>}</span><strong>{formatoValorPedido(x.valorCentavos)}</strong></div>):<span>Forma de pagamento ainda não informada.</span>}{financeiroDataMs!=null&&p.pagamento==='estornado'&&<small>Estornado em {data(financeiroDataMs,fuso)}</small>}{financeiroDataMs!=null&&p.pagamento==='confirmado'&&p.situacao!=='cancelado'&&<small>Recebido em {data(financeiroDataMs,fuso)}</small>}</div>}
   </section>}
   {extra}
  </div>
 </Modal>;
}


