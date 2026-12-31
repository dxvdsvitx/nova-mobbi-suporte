import {SeletorModoContingencia} from './SeletorModoContingencia';
import {ReconciliacaoOperacional} from './ReconciliacaoOperacional';
import {reconciliacaoHabilitada} from './reconciliacao-contingencia.service';
import {useRef,useState} from 'react';
import {Button,DataTable,InlineNotice,Modal,SectionHeader,StatusBadge,TabNav,TextAreaField} from '@mobbi/ui';
import {CORE_INFRAESTRUTURA,irParaCore} from '../estabelecimentos/core-routes.mjs';
import {MOTIVO_MAX,normalizarMotivo} from './contingencia.model.mjs';
import type {ControleReal,PaginaHistoricoReal} from './contingencia-real.model.mjs';
import {consultarControleContingencia,consultarPaginaHistoricoContingencia,gravarControleContingencia} from './contingencia-real.service';
import {politicaModoHabilitada} from './politica-modo.service';
import {PoliticaModoCore} from './PoliticaModoCore';
const dataHora=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'});
type Consulta={controle:ControleReal|null;paginas:PaginaHistoricoReal[];pagina:number};
type Acao={ativa:boolean;versaoEsperada:number};
const rotulo=(tipo:ControleReal['tipo'])=>tipo==='inicializacao'?'Inicialização':tipo==='ativacao'?'Ativação':'Encerramento';
/** V126: estado administrativo, não monitoramento de saúde nem confirmação de roteamento Web. */
export function ControleContingenciaReal(){
  const [consulta,setConsulta]=useState<Consulta|null>(null);
  const [acao,setAcao]=useState<Acao|null>(null);
  const [motivo,setMotivo]=useState('');
  const [ocupado,setOcupado]=useState(false);
  const [reconciliando,setReconciliando]=useState(false);
  const [paginando,setPaginando]=useState(false);
  const [erroHistorico,setErroHistorico]=useState('');
  const [aviso,setAviso]=useState<{tone:'info'|'danger'|'success';texto:string}|null>(null);
  const trava=useRef(false);
  const controle=consulta?.controle;
  const ativa=controle?.ativa===true;
  const paginaHistorico=consulta?.paginas[consulta.pagina];
  const bloqueioHistorico=ocupado||paginando||reconciliando||acao!==null;
  function fechar(){if(!trava.current){setAcao(null);setMotivo('');}}
  async function ler(){
    const controle=await consultarControleContingencia();
    const primeiraPagina=await consultarPaginaHistoricoContingencia();
    const historico=primeiraPagina.registros;
    // Não habilitar alteração com fotografia divergente por mudança concorrente.
    if(controle ? historico[0]?.eventoId!==controle.eventoId||historico[0]?.versao!==controle.versao : historico.length!==0)
      throw Error('Controle e histórico divergentes.');
    setConsulta({controle,paginas:[primeiraPagina],pagina:0});setErroHistorico('');
  }
  async function atualizar(){
    if(trava.current||reconciliando)return;
    trava.current=true;setOcupado(true);setConsulta(null);setAviso(null);setErroHistorico('');
    try{await ler();}catch{setAviso({tone:'danger',texto:'Não foi possível consultar o controle e o histórico. Confira a conexão e as permissões e consulte novamente.'});}
    finally{trava.current=false;setOcupado(false);}
  }
  async function navegarHistorico(destino:number){
    if(trava.current||bloqueioHistorico||!consulta||destino<0||destino>consulta.paginas.length||destino===consulta.pagina)return;
    setErroHistorico('');
    if(destino<consulta.paginas.length){
      setConsulta({...consulta,pagina:destino});return;
    }
    const cursor=consulta.paginas.at(-1)?.proximo;
    if(cursor==null)return;
    trava.current=true;setPaginando(true);
    try{
      const seguinte=await consultarPaginaHistoricoContingencia(cursor);
      if(!seguinte.registros.length)throw Error('Página indisponível.');
      setConsulta({...consulta,paginas:[...consulta.paginas,seguinte],pagina:destino});
    }catch{setErroHistorico('Não foi possível consultar a próxima página. Tente novamente.');}
    finally{trava.current=false;setPaginando(false);}
  }
  function abrir(){if(trava.current||reconciliando||!consulta)return;setMotivo('');setAcao({ativa:controle?!controle.ativa:false,versaoEsperada:controle?.versao??0});}
  async function confirmar(){
    if(trava.current||reconciliando||!acao||!consulta||!normalizarMotivo(motivo))return;
    trava.current=true;setOcupado(true);setAviso(null);let confirmado=false;
    try{
      await gravarControleContingencia({...acao,motivo});confirmado=true;
      setConsulta(null);setAcao(null);setMotivo('');
      await ler();setAviso({tone:'success',texto:'Alteração administrativa registrada.'});
    }catch{
      setConsulta(null);setAcao(null);setMotivo('');
      setAviso({tone:confirmado?'info':'danger',texto:confirmado?'Alteração registrada, mas a consulta posterior falhou. Consulte novamente.':'Não foi possível confirmar a alteração. Consulte novamente antes de repetir; a operação pode ter sido registrada.'});
    }finally{trava.current=false;setOcupado(false);}
  }
  const inicializar=acao?.versaoEsperada===0;
  const titulo=inicializar?'Inicializar controle':acao?.ativa?'Ativar contingência':'Encerrar contingência';
  return <div className="core-infra">
    <header className="core-est__page-header"><div><h1>Infraestrutura</h1><p>Rotas de registro e histórico de alterações da plataforma.</p></div></header>
    <TabNav ariaLabel="Áreas de infraestrutura" items={[{label:'Contingência',href:CORE_INFRAESTRUTURA}]} activeHref={CORE_INFRAESTRUTURA} onNavigate={irParaCore}/>
    {aviso&&<InlineNotice tone={aviso.tone}>{aviso.texto}</InlineNotice>}
    <section className="core-infra__panel" aria-label="Registro de pedidos">
      <SectionHeader aside={<div className="core-infra__heading-actions"><StatusBadge tone={ativa?'warning':'neutral'}>{!consulta?'Não consultado':!controle?'Não inicializado':ativa?'Modo contingência':'Modo padrão'}</StatusBadge><Button variant="quiet" disabled={ocupado||paginando||reconciliando||acao!==null} onClick={()=>void atualizar()}>{ocupado?'Aguarde…':'Consultar controle'}</Button></div>}>Registro de pedidos</SectionHeader>
      <SeletorModoContingencia ativa={controle?ativa:null} disabled={ocupado||paginando||reconciliando||!controle||acao!==null} onChange={abrir}/>
      <dl className="core-infra__metadata"><div><dt>Versão consultada</dt><dd>{controle?.versao??'—'}</dd></div><div><dt>Última alteração</dt><dd>{controle?dataHora.format(controle.atualizadoEm.toMillis()):'—'}</dd></div><div><dt>Abrangência</dt><dd>Global</dd></div></dl>
      {!controle&&consulta&&<div className="core-infra__actions"><Button variant="secondary" disabled={ocupado||paginando||reconciliando||acao!==null} onClick={abrir}>Inicializar controle</Button></div>}
      <p className="core-infra__section-caption">A política selecionada define a rota de registro dos estabelecimentos integrados. Não há monitoramento da disponibilidade dos serviços.</p>
    </section>
    <section className="core-infra__panel" aria-label="Histórico de contingência">
      <SectionHeader aside={<span className="core-infra__section-caption">{consulta?`${controle?.versao??0} registro(s)`:'5 por página'}</span>}>Histórico de contingência</SectionHeader>
      {erroHistorico&&<InlineNotice tone="danger">{erroHistorico}</InlineNotice>}
      {!consulta||!paginaHistorico?<p className="core-est__feedback">Consulte o controle para carregar o histórico.</p>:paginaHistorico.registros.length===0?<p className="core-est__feedback">Nenhum registro encontrado.</p>:<>
        <DataTable aria-label="Histórico de contingência"><thead><tr><th>Data e hora</th><th>Versão</th><th>Ação</th><th>Motivo</th><th>Responsável (UID)</th></tr></thead><tbody>{paginaHistorico.registros.map(evento=><tr key={evento.eventoId}><td>{dataHora.format(evento.atualizadoEm.toMillis())}</td><td className="core-infra__version">{evento.versao}</td><td><StatusBadge tone={evento.tipo==='ativacao'?'warning':'neutral'}>{rotulo(evento.tipo)}</StatusBadge></td><td className="core-infra__reason">{evento.motivo}</td><td className="core-infra__actor">{evento.atorUid}</td></tr>)}</tbody></DataTable>
        {(consulta.pagina>0||paginaHistorico.proximo!==null)&&<footer className="core-est__pagination" aria-label="Paginação do histórico de contingência">
          <span aria-live="polite">Página {consulta.pagina+1} · {paginaHistorico.registros.length} registro(s) nesta página</span>
          <div><Button variant="secondary" disabled={bloqueioHistorico||consulta.pagina===0} onClick={()=>void navegarHistorico(consulta.pagina-1)}>Anterior</Button>
            <Button variant="secondary" disabled={bloqueioHistorico||paginaHistorico.proximo===null} loading={paginando} loadingLabel="Consultando…" onClick={()=>void navegarHistorico(consulta.pagina+1)}>Próxima</Button></div>
        </footer>}
      </>}
    </section>
    {reconciliacaoHabilitada()&&<ReconciliacaoOperacional liberada={Boolean(controle&&!ativa&&!ocupado)} versao={controle?.versao??0} onProcessando={setReconciliando}/>}
    {politicaModoHabilitada()&&<PoliticaModoCore/>}
    <Modal open={acao!==null} title={titulo} busy={ocupado} onRequestClose={fechar} footer={<><Button variant="secondary" disabled={ocupado} onClick={fechar}>Cancelar</Button><Button loading={ocupado} loadingLabel="Salvando..." disabled={ocupado||!normalizarMotivo(motivo)} onClick={()=>void confirmar()}>{inicializar?'Confirmar inicialização':acao?.ativa?'Confirmar ativação':'Confirmar encerramento'}</Button></>}>
      <InlineNotice>{inicializar?'Cria o controle inicialmente desativado.':acao?.ativa?'Seleciona o Firebase only como rota de contingência para os estabelecimentos integrados.':'Seleciona novamente o Cloudflare Worker como rota padrão.'} A alteração afeta todos os estabelecimentos com a integração habilitada.</InlineNotice>
      <TextAreaField label={inicializar?'Motivo da inicialização':acao?.ativa?'Motivo da ativação':'Motivo do encerramento'} required disabled={ocupado} maxLength={MOTIVO_MAX} rows={3} value={motivo} onChange={e=>setMotivo(e.target.value)}/>
    </Modal>
  </div>;
}
