import { MobbiSkeleton } from '@mobbi/ui';
import {useState} from 'react';
import {Button,ConfirmDialog,InlineNotice,SectionHeader,StatusBadge,Modal} from '@mobbi/ui';
import {useCaixaReal} from './CaixaRealContext';
import {useCaixaPreview} from './CaixaPreviewContext';
import type {ResumoExpediente} from './caixa-expediente.service';
import type {CaixaUxEstado} from './caixa-ux.model.mjs';
import {CARDAPIO_INICIO} from '../cardapio/cardapio.model.mjs';
import {irParaWeb} from '../cardapio/web-routes.mjs';
import {formatoValorPedido} from '../pedidos/pedidosFila.model.mjs';
import './caixa.css';

const dataHora=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'});
function IconeCaixa({aberto}:{aberto:boolean}){return <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/>{aberto?<path d="M8 10V6a4 4 0 0 1 8 0"/>:<path d="M8 10V6a4 4 0 0 1 8 0v4"/>}<path d="M12 14v3"/></svg>;}
export function CaixaInicio({papel}:{papel:'responsavel'|'colaborador'}){
  const {estado,operar}=useCaixaPreview();
  const real=useCaixaReal();
  if(real.habilitado)return <div className="web-caixa-inicio"><h1>Início</h1>
    {real.estado?<CaixaPainel estado={real.estado} operar={real.operar} podeOperar={papel==='responsavel'} real={true} ocupado={real.ocupado} bloqueiaFechar={real.bloqueiaFechar} pendente={real.pendente!==null}/>:<section className="web-caixa-painel"><SectionHeader aside={<StatusBadge>Não consultado</StatusBadge>}>Caixa</SectionHeader>{real.ocupado?<MobbiSkeleton formato="lista"/>:<p className="web-caixa-descricao">Situação do caixa ainda não confirmada.</p>}</section>}
    {(real.aviso||real.pendente||(!real.estado&&!real.ocupado))&&<section className="web-caixa-painel" aria-label="Recuperação do caixa">
    {real.aviso&&<InlineNotice tone="info">{real.aviso}</InlineNotice>}
    <Button variant="secondary" disabled={real.ocupado} onClick={()=>void real.consultar()}>Consultar novamente</Button>
    {real.pendente&&<Button disabled={real.ocupado} onClick={()=>void real.operar(real.pendente!)}>Retentar {real.pendente==='abrir'?'abertura':'fechamento'}</Button>}
    </section>}</div>;
  return <div className="web-caixa-inicio"><h1>Início</h1>{estado?<CaixaPainel estado={estado} operar={operar} podeOperar={papel==='responsavel'}/>:<section className="web-caixa-painel"><SectionHeader aside={<StatusBadge>Em preparação</StatusBadge>}>Caixa</SectionHeader><p className="web-caixa-descricao">O controle de caixa será disponibilizado após a integração e homologação dos pedidos.</p></section>}</div>;
}
function CaixaPainel({estado,operar,podeOperar,real=false,ocupado=false,bloqueiaFechar=false,pendente=false}:{estado:CaixaUxEstado;operar:(acao:'abrir'|'fechar')=>void|Promise<void>;podeOperar:boolean;real?:boolean;ocupado?:boolean;bloqueiaFechar?:boolean;pendente?:boolean}){
  const cx=useCaixaReal();
  const [modal,setModal]=useState<'abrir'|'fechar'|null>(null);
  const aberto=estado.atual!==null;
  const ultima=estado.historico[0];
  const confirmar=async()=>{if(modal==='abrir'||modal==='fechar'){await operar(modal);setModal(null);}};
  return <>
    <section className="web-caixa-painel" aria-label="Controle de caixa">
      <SectionHeader aside={<StatusBadge tone={aberto?'success':'neutral'}>{aberto?'Aberto':'Fechado'}</StatusBadge>}>Caixa</SectionHeader>
      <div className="web-caixa-status">
        <span className={`web-caixa-icone${aberto?' is-open':''}`}><IconeCaixa aberto={aberto}/></span>
        <div className="web-caixa-status-texto"><strong>{aberto?'Caixa aberto':'Caixa fechado'}</strong><p>{aberto?'Sessão em andamento.':'Abra o caixa para iniciar um novo expediente.'}</p></div>
        {podeOperar&&<Button className="web-caixa-acao" disabled={ocupado||pendente||(aberto&&bloqueiaFechar)||(!aberto&&real&&!cx.integrado&&import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO==='1')} variant={aberto?'secondary':'primary'} onClick={()=>{if(aberto&&real&&cx.integrado){void cx.consultarFechamento().then(ok=>{if(ok)setModal('fechar');});}else setModal(aberto?'fechar':'abrir');}}>{aberto?'Fechar caixa':'Abrir caixa'}</Button>}
      </div>
      {aberto&&estado.atual?<dl className="web-caixa-dados"><div><dt>Aberto em</dt><dd>{dataHora.format(estado.atual.abertoEm)}</dd></div><div><dt>Aberto por</dt><dd>{estado.atual.abertoPor}</dd></div></dl>:ultima?.fechadoEm!=null?<dl className="web-caixa-dados"><div><dt>Último fechamento</dt><dd>{dataHora.format(ultima.fechadoEm)}</dd></div><div><dt>Fechado por</dt><dd>{ultima.fechadoPor}</dd></div></dl>:null}
      {real?aberto&&bloqueiaFechar?<InlineNotice tone="info">Há pedidos registrados nesta sessão. O fechamento será liberado após a integração operacional.</InlineNotice>:null:<div className="web-caixa-rodape"><span>Prévia de interface · dados simulados</span></div>}
    </section>
    <ConfirmDialog open={modal==='abrir'} title="Abrir caixa" message={real&&import.meta.env.VITE_MOBBI_CAIXA_3H1_ATIVA==='1'?"Deseja abrir o caixa e vincular os quatro pedidos anteriores? Eles receberão os tickets 001 a 004, sem alterar pagamentos.":real&&cx.integrado?"Deseja iniciar um novo expediente? A numeração reiniciará em 001.":real?"Deseja iniciar uma nova sessão de caixa? A numeração começará em 001 quando a operação de pedidos for liberada.":"Deseja iniciar uma nova sessão de caixa? Na operação definitiva, a numeração dos pedidos reiniciará a cada abertura."} confirmDisabled={ocupado||pendente} confirmLabel="Abrir caixa" onConfirm={confirmar} onCancel={()=>setModal(null)}/>
    <ConfirmDialog open={modal==='fechar'&&!cx.integrado} title="Fechar caixa" message={real?"Deseja encerrar esta sessão vazia? O registro do fechamento será preservado.":"Deseja encerrar esta sessão? O histórico será preservado. As verificações de pedidos em andamento e pagamentos serão integradas nas próximas etapas."} confirmDisabled={ocupado||pendente||bloqueiaFechar} confirmLabel="Fechar caixa" onConfirm={confirmar} onCancel={()=>setModal(null)}/>
    {cx.integrado&&<Modal open={modal==='fechar'} title="Fechamento do caixa" className="mb-modal--compact-details" onRequestClose={()=>setModal(null)} footer={<><Button variant="secondary" onClick={()=>setModal(null)}>Voltar</Button><Button disabled={ocupado||!cx.resumo||!!cx.resumo.totais.novo||!!cx.resumo.totais.confirmado} onClick={()=>void confirmar()}>Fechar caixa</Button></>}>
      {cx.resumo&&<ResumoFechamento resumo={cx.resumo}/>}
    </Modal>}
  </>;
}
/** Somente apresentação do resumo retornado pelo servidor. */
function ResumoFechamento({resumo}:{resumo:ResumoExpediente}){
  const ativos=resumo.totais.novo+resumo.totais.confirmado;
  return <div className="web-caixa-fechamento">
    <p className="web-caixa-fechamento-intro">Confira o resumo do expediente antes de encerrar o caixa.</p>
    <section className="web-caixa-fechamento-secao" aria-label="Movimento dos pedidos">
      <div className="web-caixa-fechamento-titulo"><h3>Pedidos do expediente</h3><span>{resumo.totalPedidos} {resumo.totalPedidos===1?'pedido':'pedidos'}</span></div>
      <dl className="web-caixa-movimento">
        <div><dt>Novos</dt><dd>{resumo.totais.novo}</dd></div>
        <div><dt>Em execução</dt><dd>{resumo.totais.confirmado}</dd></div>
        <div><dt>Finalizados</dt><dd>{resumo.totais.finalizado}</dd></div>
        <div><dt>Cancelados</dt><dd className={resumo.totais.cancelado>0?'web-caixa-valor-cancelado':undefined}>{resumo.totais.cancelado}</dd></div>
      </dl>
    </section>
    {resumo.financeiroPendente?<InlineNotice tone="info">O caixa será encerrado agora. A apuração dos valores ainda não está confirmada. Nenhum pagamento será confirmado automaticamente.</InlineNotice>:<section className="web-caixa-fechamento-secao" aria-label="Resumo financeiro">
      <div className="web-caixa-fechamento-titulo"><h3>Resumo financeiro</h3></div>
      <dl className="web-caixa-vendas">
        <div><dt>Total dos finalizados ({resumo.totais.finalizado} {resumo.totais.finalizado===1?'pedido':'pedidos'})</dt><dd>{formatoValorPedido(resumo.vendasCentavos)}</dd></div>
      </dl>
      <dl className="web-caixa-valores">
        <div><dt>Pagamentos confirmados</dt><dd>{formatoValorPedido(resumo.confirmadosCentavos)}</dd></div>
        <div className="web-caixa-pendentes"><dt><span className="web-caixa-pendente-titulo">A receber / pendentes {resumo.pendentes>0&&<span className="web-caixa-pendentes-contagem">{resumo.pendentes} {resumo.pendentes===1?'pedido':'pedidos'}</span>}</span>{resumo.pendentes>0&&<small>Aguardando confirmação</small>}</dt><dd>{formatoValorPedido(resumo.pendentesCentavos)}</dd></div>
        {resumo.outrosCentavos>0&&<div><dt>Outras situações de pagamento</dt><dd>{formatoValorPedido(resumo.outrosCentavos)}</dd></div>}
        <div className="web-caixa-cancelados"><dt>Cancelados no expediente<small>{resumo.totais.cancelado} {resumo.totais.cancelado===1?'pedido não contabilizado':'pedidos não contabilizados'} no total dos finalizados</small></dt><dd className={resumo.canceladosCentavos>0?'web-caixa-valor-cancelado':undefined}>{formatoValorPedido(resumo.canceladosCentavos)}</dd></div>
      </dl>
      {resumo.movimentoFinanceiro&&<dl className="web-caixa-valores"><div><dt>Recebimentos registrados neste caixa<small>Inclui {formatoValorPedido(resumo.movimentoFinanceiro.recebidoAnteriorCentavos)} de caixas anteriores</small></dt><dd>{formatoValorPedido(resumo.movimentoFinanceiro.recebidoCentavos)}</dd></div><div><dt>Estornos registrados neste caixa<small>Inclui {formatoValorPedido(resumo.movimentoFinanceiro.estornadoAnteriorCentavos)} de caixas anteriores</small></dt><dd>{formatoValorPedido(resumo.movimentoFinanceiro.estornadoCentavos)}</dd></div></dl>}
    </section>}
    {ativos>0?<InlineNotice tone="danger">Finalize ou cancele os pedidos em andamento antes de fechar.</InlineNotice>:<div className="web-caixa-fechamento-nota"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="6" width="16" height="15" rx="2"/><path d="M8 3v6M16 3v6M4 11h16M9 16l2 2 4-4"/></svg><p>Os pedidos e recebimentos pendentes continuarão disponíveis no histórico. Fechar o caixa não confirma pagamentos nem executa estornos.</p></div>}
  </div>;
}
/** Indicador de prévia, não confundir com autorização de venda. */
export function CaixaIndicadorPedidos(){const {estado}=useCaixaPreview();const real=useCaixaReal();if(real.habilitado)return <Button variant="secondary" onClick={()=>irParaWeb(CARDAPIO_INICIO)} title="Última consulta do caixa — ir ao Início"><span className="web-caixa-indicador"><span className={`web-caixa-ponto${real.estado?.atual?' is-open':''}`} aria-hidden="true"/>{real.ocupado?'Consultando caixa':!real.estado?'Caixa não consultado':real.estado.atual?'Caixa aberto':'Caixa fechado'}</span></Button>;if(!estado)return null;return <Button variant="secondary" onClick={()=>irParaWeb(CARDAPIO_INICIO)} title="Caixa simulado — ir ao Início"><span className="web-caixa-indicador"><span className={`web-caixa-ponto${estado.atual?' is-open':''}`} aria-hidden="true"/>Caixa {estado.atual?'aberto':'fechado'} (prévia)</span></Button>;}
