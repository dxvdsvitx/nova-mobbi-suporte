import {useEffect,useRef,useState} from 'react';
import {Button,ConfirmDialog,DataTable,InlineNotice,SectionHeader,StatusBadge,TextField} from '@mobbi/ui';
import {listarProvisorios,reconciliarProvisorio,listarPendencias,nomeEstabelecimento,uidSessaoReconciliacao,type LinhaReconciliacao} from './reconciliacao-contingencia.service';
import {agruparPendencias,executarLotePendencias,LIMITE_EXECUCAO,type Pendencia,type ProgressoLote} from './reconciliacao-lote.model.mjs';
const moeda=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const data=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'});
const rotulos={pendente:'Pendente',conciliado:'Conciliado',divergente:'Divergente',indeterminado:'Conferir'};
const motivos:Record<string,string>={conteudo_divergente:'Conteúdo comercial divergente — conferir Cardápio e pedido',preco_divergente:'Preços divergentes',item_ausente:'Item não encontrado',catalogo_alterado:'Catálogo alterado',opcao_indisponivel:'Opção indisponível',catalogo_invalido:'Catálogo inválido',pedido_invalido:'Dados inválidos',oficial_existente:'Já existe registro oficial',autorizacao_ou_fuso:'Autorização ou fuso pendente',identidade_divergente:'Identidade divergente',envelope_invalido:'Registro provisório inválido',snapshot_invalido:'Dados calculados inválidos'};
type Alvo={tipo:'global'}|{tipo:'estabelecimento';tenant:string;nome:string}|{tipo:'pedido';tenant:string;linha:LinhaReconciliacao};
type Grupo={estabelecimentoId:string;quantidade:number;nome:string};
export function ReconciliacaoContingencia({liberada,onProcessando}:{liberada:boolean;onProcessando:(v:boolean)=>void}){
  const [tenant,setTenant]=useState(''),[escopo,setEscopo]=useState(''),[linhas,setLinhas]=useState<LinhaReconciliacao[]|null>(null),[cursores,setCursores]=useState<string[]>([]);
  const [modo,setModo]=useState<'global'|'individual'>('global');
  const [filtro,setFiltro]=useState<'pendente'|'divergente'>('pendente');
  const [grupos,setGrupos]=useState<Grupo[]|null>(null),[pagina,setPagina]=useState<Pendencia[]>([]),[cursoresGlobais,setCursoresGlobais]=useState<string[]>([]);
  const [ocupado,setOcupado]=useState(false),[alvo,setAlvo]=useState<Alvo|null>(null),[rodando,setRodando]=useState(false),[pausando,setPausando]=useState(false);
  const [progresso,setProgresso]=useState<ProgressoLote|null>(null),[aviso,setAviso]=useState<{tone:'info'|'danger'|'success';texto:string}|null>(null);
  const trava=useRef(false),pausar=useRef(false),nomes=useRef(new Map<string,string>());
  const bloqueado=ocupado||!liberada;
  useEffect(()=>{if(!liberada)pausar.current=true;},[liberada]);
  useEffect(()=>()=>{pausar.current=true;},[]);
  function limparGlobal(){setGrupos(null);setPagina([]);setCursoresGlobais([]);}
  function limparIndividual(){setLinhas(null);setEscopo('');setCursores([]);}
  function selecionarModo(novo:'global'|'individual'){
    if(trava.current||alvo||!liberada||novo===modo)return;
    limparGlobal();limparIndividual();setAviso(null);setProgresso(null);setModo(novo);
  }
  function selecionarFiltro(novo:'pendente'|'divergente'){
    if(trava.current||alvo||!liberada||novo===filtro)return;
    limparGlobal();setAviso(null);setProgresso(null);setFiltro(novo);
  }
  function verPedidos(id:string){
    if(trava.current||alvo||!liberada)return;
    selecionarModo('individual');void consultar(id);
  }
  async function carregarGlobal(cs:string[]=[],estado=filtro){
    const p=await listarPendencias(undefined,cs.at(-1),estado);
    const g:Grupo[]=[];
    for(const item of agruparPendencias(p)){
      const id=item.estabelecimentoId;
      let nome=nomes.current.get(id);if(nome===undefined){nome=await nomeEstabelecimento(id);nomes.current.set(id,nome);}
      g.push({...item,nome});
    }
    setPagina(p);setGrupos(g);setCursoresGlobais(cs);setFiltro(estado);
  }
  async function consultarGlobal(proxima?:boolean,estado=filtro){
    if(trava.current||!liberada)return;
    const cs=proxima===undefined?[]:proxima?[...cursoresGlobais,pagina.at(-1)?.path??'']:cursoresGlobais.slice(0,-1);
    trava.current=true;setOcupado(true);setAviso(null);setGrupos(null);setPagina([]);
    if(proxima===undefined)nomes.current.clear();
    try{await carregarGlobal(cs,estado);}catch{setAviso({tone:'danger',texto:'Não foi possível consultar as pendências globais. Confira a conexão, as Rules e o índice do Firestore. A consulta individual continua disponível.'});}
    finally{trava.current=false;setOcupado(false);}
  }
  async function consultar(t:string,cs:string[]=[]){
    if(trava.current||!liberada||!/^[A-Za-z0-9_-]{1,128}$/.test(t))return;
    trava.current=true;setOcupado(true);setAviso(null);setLinhas(null);setTenant(t);setEscopo(t);
    try{setLinhas(await listarProvisorios(t,cs.at(-1)));setCursores(cs);}catch{setAviso({tone:'danger',texto:'Não foi possível consultar os pedidos. Confira e tente novamente.'});}
    finally{trava.current=false;setOcupado(false);}
  }
  async function confirmar(){
    if(trava.current||!liberada||!alvo)return;
    const a=alvo;trava.current=true;setOcupado(true);onProcessando(true);setAlvo(null);setAviso(null);setProgresso(null);
    let etapaConfirmada=false;
    try{
      if(a.tipo==='pedido'){
        const r=await reconciliarProvisorio(a.tenant,a.linha.pedidoId);etapaConfirmada=true;
        setLinhas(old=>old?.map(l=>l.pedidoId===r.pedidoId?{...l,estado:r.situacao,codigo:r.codigo}:l)??null);
        setAviso({tone:r.situacao==='conciliado'?'success':'info',texto:r.situacao==='conciliado'?'Pedido conciliado. Nenhum pagamento foi confirmado.':'Pedido separado para conferência. Valores originais preservados.'});
      }else{
        pausar.current=false;setPausando(false);setRodando(true);setProgresso({conciliados:0,divergentes:0});
        const uid=uidSessaoReconciliacao();
        const r=await executarLotePendencias({listar:()=>listarPendencias(a.tipo==='estabelecimento'?a.tenant:undefined,undefined,'pendente',uid),processar:p=>reconciliarProvisorio(p.estabelecimentoId,p.pedidoId,uid),interromper:()=>pausar.current,progresso:setProgresso});
        etapaConfirmada=true;
        setAviso({tone:r.estado==='concluido'&&!r.divergentes?'success':'info',texto:`${r.conciliados} conciliado(s) · ${r.divergentes} divergente(s). ${r.estado==='concluido'?'Nenhuma pendência indexada restante neste escopo.':'Processamento pausado. Use a conciliação novamente para continuar.'} Nenhum pagamento foi confirmado.`});
        setLinhas(null);
      }
      if(a.tipo!=='pedido'){limparGlobal();await carregarGlobal([],'pendente');}
    }catch{setGrupos(null);setPagina([]);setLinhas(null);setAviso({tone:etapaConfirmada?'info':'danger',texto:etapaConfirmada?'Operação registrada, mas a atualização da consulta falhou. Consulte novamente.':'Processamento interrompido. O último resultado pode não ter sido confirmado. Consulte novamente; registros concluídos não serão duplicados.'});}
    finally{setRodando(false);setPausando(false);trava.current=false;setOcupado(false);onProcessando(false);}
  }
  const titulo=alvo?.tipo==='pedido'?'Conciliar pedido':alvo?.tipo==='estabelecimento'?'Conciliar estabelecimento':'Conciliar todos os pedidos';
  const nomeAlvo=alvo?.tipo==='pedido'?`${alvo.linha.pedidoId.slice(0,10)}…${alvo.linha.pedidoId.slice(-6)} · ${alvo.linha.total===null?'Valor não informado':moeda.format(alvo.linha.total/100)}`:alvo?.tipo==='estabelecimento'?alvo.nome:'Todos os estabelecimentos com pendências';
  return <section className="core-infra__panel" aria-label="Conciliação de pedidos">
    <SectionHeader>Conciliação de pedidos</SectionHeader>
    {!liberada&&<InlineNotice>Consulte o controle e encerre a contingência antes de conciliar.</InlineNotice>}
    {aviso&&<InlineNotice tone={aviso.tone}>{aviso.texto}</InlineNotice>}
    {liberada&&<>
      <div className="mb-tabs core-infra__consulta-modos" role="group" aria-label="Modo de consulta">
        <button type="button" className={`mb-tabs__link core-infra__consulta-tab${modo==='global'?' is-active':''}`} aria-pressed={modo==='global'} disabled={bloqueado||alvo!==null} onClick={()=>selecionarModo('global')}>Consulta global</button>
        <button type="button" className={`mb-tabs__link core-infra__consulta-tab${modo==='individual'?' is-active':''}`} aria-pressed={modo==='individual'} disabled={bloqueado||alvo!==null} onClick={()=>selecionarModo('individual')}>Consulta individual</button>
      </div>
      {modo==='global'&&<>
        <div className="core-infra__consulta-toolbar" aria-describedby="core-infra-reconcile-hint">
          <div className="core-infra__consulta-filtros" role="group" aria-label="Situação dos pedidos">
            <label className="mb-checkbox"><input className="mb-checkbox__input" type="radio" name="core-infra-reconcile-status" checked={filtro==='pendente'} disabled={bloqueado||alvo!==null} onChange={()=>selecionarFiltro('pendente')}/><span>Pendências</span></label>
            <label className="mb-checkbox"><input className="mb-checkbox__input" type="radio" name="core-infra-reconcile-status" checked={filtro==='divergente'} disabled={bloqueado||alvo!==null} onChange={()=>selecionarFiltro('divergente')}/><span>Divergências</span></label>
          </div>
          <Button variant="secondary" disabled={bloqueado} onClick={()=>void consultarGlobal()}>Consultar</Button>
        </div>
        <p id="core-infra-reconcile-hint" className="core-infra__section-caption" aria-live="polite">{filtro==='pendente'?'Pedidos registrados durante a contingência que ainda aguardam conciliação.':'Pedidos com inconsistências identificadas durante a conciliação e que exigem conferência.'}</p>
        {grupos!==null&&<>
          <div className="core-infra__reconcile-summary">
            <div className="core-infra__consulta-metricas" aria-label="Totais desta página">
              <div><span>Estabelecimentos nesta página</span><strong>{grupos.length}</strong></div>
              <div><span>{filtro==='pendente'?'Pedidos pendentes':'Divergências'} nesta página</span><strong>{pagina.length}</strong></div>
            </div>
            {filtro==='pendente'&&<Button disabled={ocupado||(!grupos.length&&!cursoresGlobais.length)} onClick={()=>setAlvo({tipo:'global'})}>Conciliar todos</Button>}
          </div>
          {grupos.length===0?<p className="core-est__feedback">Nenhum pedido {filtro==='pendente'?'pendente':'divergente'} indexado nesta página.</p>:<DataTable className="core-infra__consulta-table" aria-label={filtro==='pendente'?'Estabelecimentos com pendências':'Estabelecimentos com divergências'}>
            <thead><tr><th scope="col">Estabelecimento</th><th scope="col" className="core-infra__consulta-count">{filtro==='pendente'?'Pendências':'Divergências'} nesta página</th><th scope="col" className="core-infra__consulta-action">Ações</th></tr></thead>
            <tbody>{grupos.map(g=><tr key={g.estabelecimentoId}>
              <td title={g.estabelecimentoId}><strong>{g.nome}</strong></td>
              <td className="core-infra__consulta-count"><strong>{g.quantidade}</strong></td>
              <td className="core-infra__consulta-action"><div className="core-infra__actions core-infra__consulta-row-actions">
                <Button variant="quiet" disabled={ocupado} onClick={()=>verPedidos(g.estabelecimentoId)}>Ver pedidos</Button>
                {filtro==='pendente'&&<Button variant="secondary" aria-label={`Conciliar estabelecimento ${g.nome}`} disabled={ocupado} onClick={()=>setAlvo({tipo:'estabelecimento',tenant:g.estabelecimentoId,nome:g.nome})}>Conciliar</Button>}
              </div></td>
            </tr>)}</tbody>
          </DataTable>}
          {filtro==='divergente'&&pagina.length>0&&<DataTable aria-label="Divergências da página"><thead><tr><th>Estabelecimento</th><th>Pedido</th><th>Motivo</th></tr></thead><tbody>{pagina.map(p=><tr key={p.path}><td>{grupos.find(g=>g.estabelecimentoId===p.estabelecimentoId)?.nome??p.estabelecimentoId}</td><td title={p.pedidoId}>{p.pedidoId.slice(0,10)}…{p.pedidoId.slice(-6)}</td><td>{motivos[p.codigo??'']||'Conferência necessária'}</td></tr>)}</tbody></DataTable>}
          {(cursoresGlobais.length>0||pagina.length===16)&&<div className="core-infra__actions core-infra__consulta-pagination"><Button variant="quiet" disabled={ocupado||cursoresGlobais.length===0} onClick={()=>void consultarGlobal(false)}>Anterior</Button><Button variant="quiet" disabled={ocupado||pagina.length!==16} onClick={()=>void consultarGlobal(true)}>Próxima</Button></div>}
        </>}
        {progresso&&<div className="core-infra__reconcile-summary" role="status"><span>{progresso.conciliados} conciliado(s) · {progresso.divergentes} divergente(s){rodando?' · Processando…':''}</span>{rodando&&<Button variant="secondary" disabled={pausando} onClick={()=>{pausar.current=true;setPausando(true);}}>{pausando?'Pausando…':'Pausar após o pedido atual'}</Button>}</div>}
      </>}
      {modo==='individual'&&<>
      <p className="core-infra__section-caption">Consulte o histórico e as divergências, inclusive pedidos anteriores à indexação.</p>
      <div className="core-infra__reconcile-filter"><TextField label="ID do estabelecimento" value={tenant} maxLength={128} disabled={ocupado} onChange={e=>{setTenant(e.target.value);limparIndividual();setAviso(null);}}/><Button variant="secondary" disabled={ocupado||!/^[A-Za-z0-9_-]{1,128}$/.test(tenant.trim())} onClick={()=>void consultar(tenant.trim())}>Consultar pedidos</Button></div>
      {linhas!==null&&<>{linhas.length===0?<p className="core-est__feedback">Nenhum registro nesta página.</p>:<DataTable aria-label="Pedidos provisórios"><thead><tr><th>Pedido</th><th>Registro</th><th>Valor informado</th><th>Situação</th><th>Ação</th></tr></thead><tbody>{linhas.map(l=><tr key={l.pedidoId}><td title={l.pedidoId}>{l.pedidoId.slice(0,10)}…{l.pedidoId.slice(-6)}</td><td>{l.criadoEm===null?'—':data.format(l.criadoEm)}</td><td>{l.total===null?'—':moeda.format(l.total/100)}</td><td><StatusBadge tone={l.estado==='conciliado'?'info':l.estado==='divergente'?'warning':'neutral'}>{rotulos[l.estado]}</StatusBadge>{l.estado==='divergente'&&<p>{motivos[l.codigo]||'Conferência necessária'}</p>}</td><td>{l.estado==='pendente'&&<Button variant="secondary" disabled={ocupado} onClick={()=>setAlvo({tipo:'pedido',tenant:escopo,linha:l})}>Conciliar</Button>}</td></tr>)}</tbody></DataTable>}
      {(cursores.length>0||linhas.length===16)&&<div className="core-infra__actions core-infra__consulta-pagination"><Button variant="quiet" disabled={ocupado||cursores.length===0} onClick={()=>void consultar(escopo,cursores.slice(0,-1))}>Anterior</Button><Button variant="quiet" disabled={ocupado||linhas.length!==16} onClick={()=>void consultar(escopo,[...cursores,linhas.at(-1)?.pedidoId??''])}>Próxima</Button></div>}</>}
      </>}
    </>}
    <ConfirmDialog open={alvo!==null} title={titulo} target={nomeAlvo} confirmLabel={alvo?.tipo==='pedido'?'Conciliar pedido':'Iniciar conciliação'} confirmDisabled={bloqueado} onCancel={()=>setAlvo(null)} onConfirm={confirmar} message={<>{alvo?.tipo==='pedido'?'O pedido será conferido pelo catálogo atual.':`Os pedidos pendentes indexados serão processados em sequência, até ${LIMITE_EXECUCAO} por execução. Você poderá pausar e continuar.`} Os valores originais serão preservados. Divergências exigem conferência e nenhum pagamento será confirmado.</>}/>
  </section>;
}
