import { MobbiSkeleton } from '@mobbi/ui';
import {PedidoDetalhes} from './PedidoDetalhes';
import {RecebimentoModal} from '../financeiro/RecebimentoModal';
import {acaoRecebimento} from '../financeiro/recebimentos.model.mjs';
import {demoVisual} from '../../services/firebase-auth';
import {useRef,useState} from 'react';
import {Button, InlineNotice, Modal} from '@mobbi/ui';
import {IconButton, StatusBadge, SelectField, TextAreaField} from '@mobbi/ui';
import {formatoValorPedido,rotuloPedidoFila,pillFinanceiraPedido,type SituacaoFilaPedido,type ResumoFilaPedido} from './pedidosFila.model.mjs';
import {motivosCancelamento,cancelamentoValido,type AcaoPreviaPedido,type CancelamentoPrevia,type PerfilPreviaPedido} from './pedidosUx.model.mjs';
import {filtrarPedidosFila, type FiltroAtendimento} from './pedidosFiltros.model.mjs';
import {ImpressaoPedido,lerImpressao,imprimirVia} from './impressao/ImpressaoPedido';
import {consultarDetalhesImpressao,impressaoDetalhesAtiva} from './impressao/detalhes-impressao.service';
import {viaImpressaoPermitida} from './impressao/recibo.model.mjs';
import type {EstadoFila} from './useFilasPedidos';

function dataLegenda(ms:number|null){
  if(!Number.isFinite(ms))return 'Horário indisponível';
  return new Date(ms as number).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
}
const situacoes:Record<SituacaoFilaPedido,string>={novo:'Novo',confirmado:'Em execução',finalizado:'Finalizado',cancelado:'Cancelado'};
const vazio:Record<SituacaoFilaPedido,string>={novo:'Nenhum pedido novo',confirmado:'Nenhum pedido em execução',finalizado:'Nenhum pedido finalizado',cancelado:'Nenhum pedido cancelado'};
const metodos:Record<string,string>={dinheiro:'Dinheiro',debito_presencial:'Débito presencial',credito_presencial:'Crédito presencial',credito_online:'Crédito online',pix_online:'Pix online',pix_presencial:'Pix'};
const modalidades={local:'Consumo local',retirada:'Retirada',entrega:'Delivery'};
function atendimento(p:ResumoFilaPedido){return p.atendimento?modalidades[p.atendimento.tipo]:'Não informado';}
function referencia(p:ResumoFilaPedido){const a=p.atendimento;return a?.referencia||(a?.previsao?`Previsão: ${a.previsao}`:'')||a?.bairro||'';}
function referenciaListagem(p:ResumoFilaPedido){const r=referencia(p);return r===identidade(p)?'':r;}
function formaListagem(p:ResumoFilaPedido){const formas=[...new Set((p.estimativa?.parcelasPrevistas||p.parcelas||[]).map(a=>metodos[a.metodo]).filter(Boolean))];return formas.length>1?'Pagamento dividido':formas[0]||momento(p);}
function tomOperacional(p:ResumoFilaPedido){return p.situacao==='finalizado'?'success':p.situacao==='cancelado'?'danger':p.situacao==='confirmado'?'warning':'info';}
function momento(p:ResumoFilaPedido){const m=p.estimativa?.momentoPagamento??p.momentoPagamento;return m==='antes'?'Antecipado':m==='depois'?'Posterior':'Não informado';}
function valorExibicao(p:ResumoFilaPedido){return formatoValorPedido(p.estimativa?.totalPrevistoCentavos??p.totalCentavos);}
function acaoPrincipal(p:ResumoFilaPedido):AcaoPreviaPedido|null{return p.situacao==='novo'?'aceitar':p.situacao==='confirmado'?'finalizar':null;}
function IconePedido({tipo}:{tipo:'printer'|'check'|'wallet'|'bag'|'list'|'message'|'x'|'clock'}){return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{tipo==='printer'?<><path d="M6 9V3h12v6M6 17H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/><path d="M18 12h1"/></>:tipo==='check'?<path d="m5 12 4 4L19 6"/>:tipo==='wallet'?<><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M21 10h-6a2 2 0 0 0 0 4h6M3 5l14-3"/></>:tipo==='bag'?<><rect x="4" y="7" width="16" height="14" rx="2"/><path d="M8 7V5a4 4 0 0 1 8 0v2"/></>:tipo==='list'?<><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 8h6M9 12h6M9 16h6"/></>:tipo==='message'?<path d="M21 11a8 8 0 0 1-8 8H5l-2 2V9a7 7 0 0 1 7-7h3a8 8 0 0 1 8 9Z"/>:tipo==='clock'?<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>:<path d="m6 6 12 12M18 6 6 18"/>}</svg>;}
function identidade(p:ResumoFilaPedido){return p.inconsistente?'Pedido requer conferência':p.nomeClientePrevia||p.atendimento?.referencia||atendimento(p);}
function dataMobile(ms:number|null){
  if(!Number.isFinite(ms))return 'Sem horário';
  const d=new Date(ms as number);
  const hoje=new Date();
  return d.toDateString()===hoje.toDateString()?d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):d.toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'});
}
function ticket(p:ResumoFilaPedido){return Number.isInteger(p.numeroPedido)?`#${String(p.numeroPedido).padStart(3,'0')}`:'—';}
const rotuloAcao={aceitar:'Aceitar pedido',finalizar:'Finalizar preparo',cancelar:'Cancelar pedido'};
const rotuloConfirmar={aceitar:'Aceitar pedido',finalizar:'Finalizar preparo',cancelar:'Cancelar pedido'};
export function PedidosFila({fila,situacao,carregarMais,habilitada,reconsultar,onSimular,onReal,acoesReais,perfil='atendimento',semValores=false,busca='',tipo='todos',impressao,cobranca}:{fila:EstadoFila;situacao:SituacaoFilaPedido;carregarMais:()=>void;habilitada:boolean;reconsultar:()=>void;onSimular?:(id:string,acao:AcaoPreviaPedido,cancelamento?:CancelamentoPrevia)=>void;onReal?:(p:ResumoFilaPedido,acao:AcaoPreviaPedido,cancelamento?:CancelamentoPrevia)=>Promise<unknown>;acoesReais?:Record<AcaoPreviaPedido,boolean>;perfil?:PerfilPreviaPedido;semValores?:boolean;busca?:string;tipo?:FiltroAtendimento;impressao?:{tenant:string;uid:string;gestor:boolean;valores:boolean;nomeEstabelecimento:string};cobranca?:{tenant:string;uid:string}}){
  const filtrando=Boolean(busca.trim()||tipo!=='todos');
  const visiveis=filtrarPedidosFila(fila.pedidos,busca,tipo);
  const cozinha=semValores||Boolean(onSimular&&perfil==='cozinha');
  const via=(p:ResumoFilaPedido|null)=>viaImpressaoPermitida(p,cozinha?'cozinha':'atendimento',{imprimir:!!impressao,valores:!!impressao?.valores&&!cozinha});
  const permiteImpressao=(p:ResumoFilaPedido)=>via(p)!==null;
  const escopo=impressao?`${impressao.tenant}:${impressao.uid}`:'';
  const [pedidoImpressaoId,setPedidoImpressaoId]=useState<string|null>(null);
  const pedidoImpressao=fila.pedidos.find(p=>p.id===pedidoImpressaoId)||null;
  const viaManual=via(pedidoImpressao);
  const [impressaoId,setImpressaoId]=useState<string|null>(null);
  const imprimir=fila.pedidos.find(p=>p.id===impressaoId)||null;
  const [detalheId,setDetalheId]=useState<string|null>(null);
  const [confirmacao,setConfirmacao]=useState<{id:string;acao:AcaoPreviaPedido;versao:number;voltarDetalhes:boolean}|null>(null);
  const [motivo,setMotivo]=useState(''),[comentario,setComentario]=useState('');
  const selecionado=fila.pedidos.find(p=>p.id===detalheId)||null;
  const alvo=fila.pedidos.find(p=>p.id===confirmacao?.id)||null;
  const trava=useRef(false);
  const [ocupado,setOcupado]=useState(false),[erroOperacao,setErroOperacao]=useState('');
  const [alvoCobranca,setAlvoCobranca]=useState<ResumoFilaPedido|null>(null);
  const podeCobrar=(p:ResumoFilaPedido|null)=>Boolean(cobranca&&!cozinha&&acaoRecebimento(p)==='receber');
  const cobrarPosterior=(p:ResumoFilaPedido)=>podeCobrar(p)&&p.momentoPagamento==='depois';
  const confirmarNaPill=(p:ResumoFilaPedido)=>podeCobrar(p)&&!cobrarPosterior(p);
  const abrirCobranca=(p:ResumoFilaPedido)=>{setDetalheId(null);setAlvoCobranca(p);};
  const pillPagamento=(p:ResumoFilaPedido)=>{const pill=pillFinanceiraPedido(p,cozinha);if(!pill)return null;const badge=<StatusBadge tone={pill.tom}>{pill.rotulo}</StatusBadge>;return confirmarNaPill(p)?<Button variant="quiet" className="web-pedidos__pill-clicavel" title="Regularizar recebimento pendente" aria-label={`${pill.rotulo} — regularizar recebimento`} disabled={ocupado} onClick={()=>abrirCobranca(p)}>{badge}</Button>:badge;};
  const pode=(p:ResumoFilaPedido|null,acao:AcaoPreviaPedido|null)=>Boolean(p&&!p.inconsistente&&acao&&!(demoVisual&&acao==='aceitar'&&p.pagamento==='a_confirmar'&&p.momentoPagamento==='antes'&&p.parcelas?.some(x=>x.metodo==='pix_online'))&&(acao==='cancelar'?acaoPrincipal(p):acaoPrincipal(p)===acao)&&(onSimular||onReal&&acoesReais?.[acao]));
  const podeConfirmar=Boolean(!ocupado&&alvo&&confirmacao&&alvo.versao===confirmacao.versao&&pode(alvo,confirmacao.acao)&&(confirmacao.acao!=='cancelar'||cancelamentoValido({motivo,comentario,perfil})));
  function solicitar(id:string,acao:AcaoPreviaPedido){const p=fila.pedidos.find(p=>p.id===id);if(trava.current||!p||!pode(p,acao))return;setErroOperacao('');setDetalheId(null);setMotivo('');setComentario('');setConfirmacao({id,acao,versao:p.versao,voltarDetalhes:detalheId===id});}
  function fecharConfirmacao(){if(trava.current)return;if(confirmacao?.voltarDetalhes)setDetalheId(alvo?.id||null);setConfirmacao(null);}
  async function confirmar(){if(!podeConfirmar||!confirmacao||!alvo||trava.current)return;const c=confirmacao.acao==='cancelar'?{motivo,comentario,perfil}:undefined;
    if(onSimular){onSimular(confirmacao.id,confirmacao.acao,c);setConfirmacao(null);return;}
    if(!onReal)return;trava.current=true;setOcupado(true);setErroOperacao('');
    try{const resultado=await onReal(alvo,confirmacao.acao,c);setConfirmacao(null);
      if(impressao&&confirmacao.acao!=='cancelar'&&resultado!==false){
        const p={...alvo,situacao:confirmacao.acao==='aceitar'?'confirmado' as const:'finalizado' as const,versao:alvo.versao+1};
        const viaAuto=via(p);
        if(viaAuto){const cfg=lerImpressao(escopo,viaAuto);if(cfg.automatico){try{if(viaAuto==='cliente'&&impressaoDetalhesAtiva(impressao.tenant)){const d=await consultarDetalhesImpressao(impressao.tenant,impressao.uid,p);await imprimirVia(p,viaAuto,cfg,d,false,impressao.nomeEstabelecimento);}else await imprimirVia(p,viaAuto,cfg,null,false,impressao.nomeEstabelecimento);}catch{setErroOperacao('Pedido operado. Impressão não iniciada; use a impressão manual.');}}}
      }
    }catch(e){setErroOperacao(e instanceof Error?e.message:'Operação não confirmada. Consulte a fila.');setConfirmacao(null);}finally{trava.current=false;setOcupado(false);}
  }
  return <section className={`web-pedidos__panel${cozinha?' web-pedidos__panel--cozinha':''}`} aria-label={`Pedidos ${situacoes[situacao]}`}>
    {erroOperacao&&<InlineNotice tone="danger">{erroOperacao}</InlineNotice>}
    {!habilitada&&<p className="web-pedidos__pending-fila" role="status">Consulta de pedidos indisponível no momento.</p>}
    {habilitada&&fila.erro&&<><InlineNotice tone="danger">{fila.erro}</InlineNotice><Button variant="secondary" onClick={reconsultar}>Consultar novamente</Button></>}
    {habilitada&&fila.carregando?<MobbiSkeleton formato="lista"/>:
      habilitada&&!fila.erro&&!visiveis.length?<div className="web-pedidos__empty" role="status"><strong>{filtrando?'Nenhum pedido encontrado nos registros carregados':vazio[situacao]}</strong><span>{filtrando?(fila.mais?'Busque nos próximos pedidos ou altere os filtros.':'Tente alterar a pesquisa ou os filtros.'):'Os pedidos desta situação aparecerão aqui.'}</span></div>:null}
    {habilitada&&visiveis.length>0&&<div className="web-pedidos__lista" aria-label="Comandas registradas">
      {visiveis.map(p=>{const acao=acaoPrincipal(p),pill=pillFinanceiraPedido(p,cozinha);return <article className="web-pedidos__comanda" data-situacao={p.situacao} data-acao-principal={pode(p,acao)} data-financeiro={Boolean(cobranca&&!cozinha)} key={p.id} aria-label={rotuloPedidoFila(p)}>
        <div className="web-pedidos__mobile-resumo">
          <div className="web-pedidos__mobile-topo"><div className="web-pedidos__mobile-identidade"><strong title={identidade(p)}>{identidade(p)}</strong><span title={rotuloPedidoFila(p)}>{p.numeroPedido===undefined?`#${p.id.slice(-8).toUpperCase()}`:ticket(p)}</span></div><small title={dataLegenda(p.criadoEmMs)}>{dataMobile(p.criadoEmMs)}</small></div>
          <div className="web-pedidos__mobile-status"><StatusBadge tone={tomOperacional(p)}>{situacoes[p.situacao]}</StatusBadge>{!cozinha&&<>{pillPagamento(p)}<StatusBadge tone="neutral">{formaListagem(p)}</StatusBadge></>}</div>
          <p className="web-pedidos__mobile-itens" title={p.itens.map(i=>`${i.quantidade}× ${i.nome}`).join(' · ')}>{p.itens.map(i=>`${i.quantidade}× ${i.nome}`).join(' · ')}</p>
          {(p.numeroPedido===undefined||identidade(p)!==atendimento(p)||referenciaListagem(p))&&<small className="web-pedidos__mobile-meta">{[identidade(p)!==atendimento(p)?atendimento(p):'',referenciaListagem(p),p.numeroPedido===undefined?'Anterior ao caixa':''].filter(Boolean).join(' · ')}</small>}
        </div>
        <div className="web-pedidos__card-topo">
        <div className="web-pedidos__identidade">
          <div className="web-pedidos__ticket" title={rotuloPedidoFila(p)}>{ticket(p)}</div>
          <div className="web-pedidos__identidade-texto"><strong title={identidade(p)}>{identidade(p)}</strong><small>{dataLegenda(p.criadoEmMs)}{p.numeroPedido===undefined?` · Anterior ao caixa · ${p.id.slice(-8).toUpperCase()}`:''}</small><p className="web-pedidos__itens-resumo" title={p.itens.map(i=>`${i.quantidade}× ${i.nome}`).join(' · ')}>{p.itens.map(i=>`${i.quantidade}× ${i.nome}`).join(' · ')}</p></div>
        </div>
        <div className="web-pedidos__situacao"><StatusBadge tone={tomOperacional(p)}>{situacoes[p.situacao]}</StatusBadge>{pill&&<span className="web-pedidos__pagamento-status">{pillPagamento(p)}</span>}</div>
        </div>
        <div className="web-pedidos__atendimento"><small className="web-pedidos__campo-label">Atendimento</small><strong>{atendimento(p)}</strong>{referenciaListagem(p)&&<small title={referenciaListagem(p)}>{referenciaListagem(p)}</small>}</div>
        {!cozinha&&<><div className="web-pedidos__pagamento"><small className="web-pedidos__campo-label">Pagamento</small><strong title={formaListagem(p)}>{formaListagem(p)}</strong></div>
        <div className="web-pedidos__valor"><small className="web-pedidos__campo-label">Total</small><strong>{valorExibicao(p)}</strong></div></>}
        <div className="web-pedidos__acoes">{permiteImpressao(p)&&<IconButton className="web-pedidos__acao-impressao" label="Imprimir pedido" onClick={()=>setPedidoImpressaoId(p.id)}><IconePedido tipo="printer"/></IconButton>}{onSimular&&<IconButton className="web-pedidos__acao-impressao" label="Prévia da comanda" onClick={()=>setImpressaoId(p.id)}><IconePedido tipo="printer"/></IconButton>}{cobrarPosterior(p)&&<Button className="web-pedidos__acao-principal" disabled={ocupado} onClick={()=>abrirCobranca(p)}><span className="web-pedidos__button-content"><IconePedido tipo="check"/>Cobrar</span></Button>}{acao&&pode(p,acao)&&<Button disabled={ocupado} className="web-pedidos__acao-principal" onClick={()=>solicitar(p.id,acao)}><span className="web-pedidos__button-content"><IconePedido tipo="check"/>{acao==='aceitar'?'Aceitar':'Finalizar'}</span></Button>}<Button className="web-pedidos__acao-detalhes" variant="quiet" onClick={()=>setDetalheId(p.id)}>Detalhes</Button></div>{p.situacao==='cancelado'&&p.motivoCancelamento&&<div className="web-pedidos__cancel-resumo"><IconePedido tipo="x"/><span>{p.motivoCancelamento}{p.comentarioCancelamento?` · ${p.comentarioCancelamento}`:''}</span></div>}
      </article>;})}
    </div>}
    {habilitada&&fila.mais&&!fila.erro&&<div className="web-pedidos__mais"><Button variant="secondary" loading={fila.carregandoMais} disabled={fila.carregandoMais} onClick={carregarMais}>{filtrando?'Buscar mais':'Carregar mais'}</Button></div>}
    {selecionado&&<PedidoDetalhes key={selecionado.id} pedido={selecionado} semValores={cozinha} acessoExpedicao={impressao&&!cozinha?{tenant:impressao.tenant,uid:impressao.uid}:undefined} simulado={Boolean(onSimular)} onClose={()=>setDetalheId(null)} acaoImpressao={permiteImpressao(selecionado)&&<IconButton className="web-pedidos__acao-impressao" label="Imprimir pedido" onClick={()=>{setPedidoImpressaoId(selecionado.id);setDetalheId(null);}}><IconePedido tipo="printer"/></IconButton>} acoes={Boolean(onSimular||cobrarPosterior(selecionado)||pode(selecionado,'cancelar')||pode(selecionado,acaoPrincipal(selecionado)))&&<>
      {onSimular&&<Button variant="secondary" onClick={()=>{setImpressaoId(selecionado.id);setDetalheId(null);}}>Prévia da comanda</Button>}
      {cobrarPosterior(selecionado)&&<Button disabled={ocupado} onClick={()=>abrirCobranca(selecionado)}><span className="web-pedidos__button-content"><IconePedido tipo="check"/>Cobrar</span></Button>}
      {pode(selecionado,'cancelar')&&<Button disabled={ocupado} variant="danger" onClick={()=>solicitar(selecionado.id,'cancelar')}>Cancelar pedido</Button>}
      {pode(selecionado,acaoPrincipal(selecionado))&&<Button disabled={ocupado} onClick={()=>solicitar(selecionado.id,acaoPrincipal(selecionado)!)}>{rotuloAcao[acaoPrincipal(selecionado)!]}</Button>}
    </>}/>}
    <Modal open={Boolean(alvo&&confirmacao&&pode(alvo,confirmacao.acao))} title={confirmacao?rotuloAcao[confirmacao.acao]:'Confirmar'} className="web-pedidos__confirm-modal" onRequestClose={fecharConfirmacao} footer={<div className="web-pedidos__confirm-actions"><Button variant="secondary" disabled={ocupado} onClick={fecharConfirmacao}>Voltar</Button><Button variant={confirmacao?.acao==='cancelar'?'danger':'primary'} disabled={!podeConfirmar} onClick={()=>void confirmar()}>{ocupado?'Confirmando…':confirmacao?rotuloConfirmar[confirmacao.acao]:'Confirmar'}</Button></div>}>
      {alvo&&confirmacao&&<div className="web-pedidos__detail web-pedidos__confirm-content">
        <div className="web-pedidos__confirm-resumo"><strong>{rotuloPedidoFila(alvo)}</strong><small>{alvo.itens.map(i=>`${i.quantidade}× ${i.nome}`).join(' · ')}</small></div>
        {onSimular&&<InlineNotice>Simulação: nenhuma alteração será gravada.</InlineNotice>}
        {confirmacao.acao==='cancelar'?<><p>O pedido sairá da operação ativa e ficará registrado em Cancelados.{!cozinha?' Um pagamento já recebido ficará pendente de estorno.':''}</p><SelectField label="Motivo principal" required placeholder="Selecione" options={motivosCancelamento(perfil).map(m=>({value:m,label:m}))} value={motivo} onChange={e=>setMotivo(e.target.value)}/><TextAreaField label="Comentário complementar" required={motivo==='Outro motivo'} hint={motivo==='Outro motivo'?'Descreva em pelo menos 3 caracteres.':'Opcional · até 300 caracteres'} maxLength={300} rows={3} placeholder="Ex.: Acabou o frango para o recheio." value={comentario} onChange={e=>setComentario(e.target.value)}/></>:<p>{confirmacao.acao==='aceitar'?'Deseja iniciar o preparo deste pedido?':'Deseja concluir o preparo deste pedido?'}{confirmacao.acao==='finalizar'&&!cozinha?' O pagamento não será confirmado por esta ação.':''}</p>}
      </div>}
    </Modal>
    {alvoCobranca&&cobranca&&podeCobrar(alvoCobranca)&&<RecebimentoModal key={`${alvoCobranca.id}:${alvoCobranca.revisaoFinanceira??0}`} pedido={alvoCobranca} tenant={cobranca.tenant} uid={cobranca.uid} origem="pedidos" onClose={()=>setAlvoCobranca(null)} onSaved={()=>{setAlvoCobranca(null);reconsultar();}}/>}
    {pedidoImpressao&&impressao&&viaManual&&<ImpressaoPedido key={`${pedidoImpressao.id}:${viaManual}`} pedido={pedidoImpressao} via={viaManual} escopo={escopo} tenant={impressao.tenant} uid={impressao.uid} gestor={impressao.gestor} nomeEstabelecimento={impressao.nomeEstabelecimento} onClose={()=>setPedidoImpressaoId(null)}/>}
    <Modal open={Boolean(onSimular&&imprimir)} title="Prévia da comanda" onRequestClose={()=>setImpressaoId(null)} footer={<Button variant="secondary" onClick={()=>setImpressaoId(null)}>Fechar</Button>}>
      {imprimir&&<div className="web-pedidos__detail"><InlineNotice>Somente visualização. Nenhum documento será enviado à impressora.</InlineNotice><div className="web-pedidos__comanda-papel"><strong>{rotuloPedidoFila(imprimir)}</strong><small>{dataLegenda(imprimir.criadoEmMs)} · {atendimento(imprimir)}</small><strong>{identidade(imprimir)}</strong>{imprimir.itens.map((i,j)=><div key={j}><strong>{i.quantidade}× {i.nome}</strong>{i.variacao&&<small>{i.variacao}</small>}{i.escolhas.map((e,k)=><small key={k}>{e.quantidade}× {e.nome}</small>)}</div>)}{imprimir.atendimento?.observacoesCozinha&&<strong>OBS.: {imprimir.atendimento.observacoesCozinha}</strong>}{imprimir.situacao==='cancelado'&&<strong>CANCELADO</strong>}</div></div>}
    </Modal>
  </section>;
}


