import {Fragment,useEffect,useRef,useState} from 'react';
import {Button,Modal,DataTable,InlineNotice,SectionHeader,TextField} from '@mobbi/ui';
import {listarFechamentosCF,reconciliarFechamentoCF,listarPendencias,listarProvisorios,listarFinanceiroCore,aplicarFinanceiroCore,reconciliarProvisorio,nomeEstabelecimento,uidSessaoReconciliacao,type LinhaFinanceiraCore,type DiarioFinanceiroCore} from './reconciliacao-contingencia.service';
import {consultarControleContingencia} from './contingencia-real.service';
import {agruparOperacional,coletarPedidos,coletarPedidosIndividuais,conciliarOperacional,criarProgressoOperacional,type GrupoOperacional,type ResultadoOperacional} from './reconciliacao-operacional.model.mjs';
const nomes:Record<string,string>={pedido:'Recebimentos de pedidos',cadastros:'Cadastros financeiros',car:'Contas a receber',cap:'Contas a pagar',cem:'Contas e movimentações',cf:'Conciliação financeira'};
const data=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'});
type Filtro='pendente'|'divergente';
type Grupo=GrupoOperacional&{nome:string};
type Alvo={tipo:'global'}|{tipo:'grupo';id:string;nome:string}|{tipo:'revisao';id:string;nome:string;linha:LinhaFinanceiraCore};
const qtd=(g:GrupoOperacional)=>g.pedidos.length+(g.caixas?.length??0)+g.financeiro.length;
export function ReconciliacaoOperacional({liberada,versao,onProcessando}:{liberada:boolean;versao:number;onProcessando:(v:boolean)=>void}){
 const [modo,setModo]=useState<'global'|'individual'>('global'),[filtro,setFiltro]=useState<Filtro>('pendente'),[tenant,setTenant]=useState('');
 const [grupos,setGrupos]=useState<Grupo[]|null>(null),[diario,setDiario]=useState<DiarioFinanceiroCore|null>(null),[aberto,setAberto]=useState<string|null>(null);
 const [ocupado,setOcupado]=useState(false),[alvo,setAlvo]=useState<Alvo|null>(null),[aviso,setAviso]=useState<{tone:'info'|'danger'|'success';texto:string}|null>(null),[progresso,setProgresso]=useState<ResultadoOperacional|null>(null);
 const [execucao,setExecucao]=useState<{titulo:string;nomes:Record<string,string>}|null>(null),[pausando,setPausando]=useState(false);
 const trava=useRef(false),pausa=useRef(false);
 useEffect(()=>{setGrupos(null);setDiario(null);setAberto(null);setAlvo(null);pausa.current=true;},[liberada,versao]);
 useEffect(()=>()=>{pausa.current=true;},[]);
 const bloqueado=!liberada||ocupado||alvo!==null||execucao!==null,escopo=modo==='individual'?tenant.trim():'';
 function limpar(){setGrupos(null);setDiario(null);setAberto(null);setAviso(null);setProgresso(null);}
 async function conferirModo(){const c=await consultarControleContingencia();if(c?.ativa!==false||c.versao!==versao)throw Error('Modo alterado. Consulte o controle novamente.');}
 async function buscar(id:string,estado:Filtro,uid:string){
  // A rota financeira global retorna exclusivamente o piloto autorizado; filtrar localmente evita 403 para outros estabelecimentos.
  const d=await listarFinanceiroCore('',uid);if(d.ativa||d.versao!==versao)throw Error('Modo alterado. Consulte o controle novamente.');
  const pedidos=id&&id!==d.tenant&&modo==='individual'?await coletarPedidosIndividuais(async cursor=>{if(uidSessaoReconciliacao()!==uid)throw Error('Sessão alterada.');return listarProvisorios(id,cursor);},id,estado):await coletarPedidos(cursor=>listarPendencias(id||undefined,cursor,estado,uid));
  const caixas=estado==='pendente'&&(!id||id===d.tenant)?await listarFechamentosCF(d.tenant,uid):[];
  const base=agruparOperacional(pedidos,d,estado,id,caixas);const resultado:Grupo[]=[];
  for(const g of base){const nome=g.id===d.tenant?d.nome:await nomeEstabelecimento(g.id);resultado.push({...g,nome});}
  if(uidSessaoReconciliacao()!==uid)throw Error('Sessão alterada.');return {grupos:resultado,diario:d};
 }
 async function consultar(){
  if(trava.current||bloqueado)return;trava.current=true;setOcupado(true);onProcessando(true);limpar();
  try{await conferirModo();const r=await buscar(escopo,filtro,uidSessaoReconciliacao());setGrupos(r.grupos);setDiario(r.diario);}catch(e){setAviso({tone:'danger',texto:e instanceof Error?e.message:'Consulta não confirmada.'});}finally{trava.current=false;setOcupado(false);onProcessando(false);}
 }
 async function confirmar(){
  if(trava.current||!liberada||!alvo)return;const a=alvo;setExecucao({titulo:a.tipo==='global'?'Estabelecimentos autorizados':a.nome,nomes:Object.fromEntries((grupos??[]).map(g=>[g.id,g.nome]))});setAlvo(null);trava.current=true;pausa.current=false;setPausando(false);setOcupado(true);onProcessando(true);setAviso(null);setProgresso(null);setAberto(null);
  try{
   const uid=uidSessaoReconciliacao();await conferirModo();
   if(a.tipo==='revisao'){
    const r=await buscar(a.id,'divergente',uid);
    if(r.diario.tenant!==a.id||r.diario.linhas[0]?.id!==a.linha.id||r.diario.linhas[0]?.estado!=='divergente'||(await listarPendencias(a.id,undefined,'divergente',uid)).length||(await listarPendencias(a.id,undefined,'pendente',uid)).length)throw Error('Resolva os pedidos e confira a primeira divergência financeira antes de repetir.');
    const inicial=criarProgressoOperacional([{id:a.id,pedidos:[],financeiro:[a.linha],limiteFinanceiro:1}]);setProgresso({...inicial,estabelecimentoId:a.id});
    if(pausa.current)throw Error('Processamento pausado.');const v=await aplicarFinanceiroCore(a.id,a.linha.id,versao,uid);const c=v.estado==='aplicada'?1:0;setProgresso({...inicial,estado:'concluido',estabelecimentoId:a.id,conciliados:c,divergentes:1-c,modulos:{...inicial.modulos,[a.linha.modulo]:{total:1,conciliados:c,divergentes:1-c,bloqueados:0}}});setAviso({tone:v.estado==='aplicada'?'success':'danger',texto:v.estado==='aplicada'?'Divergência financeira conciliada. Consulte as pendências restantes.':v.motivo??'Divergência mantida.'});
   }else{
    const r=await buscar(a.tipo==='grupo'?a.id:escopo,'pendente',uid);
    setExecucao({titulo:a.tipo==='global'?'Estabelecimentos autorizados':a.nome,nomes:Object.fromEntries(r.grupos.map(g=>[g.id,g.nome]))});
    const v=await conciliarOperacional({grupos:r.grupos,continuarLotes:true,validarLote:async()=>{if(uidSessaoReconciliacao()!==uid)throw Error('Sessão alterada.');await conferirModo();},processarPedido:p=>reconciliarProvisorio(p.estabelecimentoId,p.pedidoId,uid),processarCaixa:(id,c)=>reconciliarFechamentoCF(id,c.sessaoId,uid),processarFinanceiro:(id,l)=>aplicarFinanceiroCore(id,l.id,versao,uid),temDivergenciaPedido:async id=>(await listarPendencias(id,undefined,'divergente',uid)).length>0,interromper:()=>pausa.current,progresso:setProgresso});
    setProgresso(v);setAviso({tone:v.estado==='concluido'&&!v.divergentes&&!v.bloqueados?'success':'info',texto:`${v.conciliados} conciliada(s) · ${v.divergentes} divergente(s) · ${v.bloqueados} bloqueada(s). ${v.estado==='pausado'?'Processamento pausado. Consulte as pendências para continuar.':v.divergentes||v.bloqueados?'Confira as divergências antes de continuar.':'Operações consultadas concluídas.'}`});
   }
   await conferirModo();const atual=await buscar(escopo,filtro,uid);setGrupos(atual.grupos);setDiario(atual.diario);
  }catch(e){setGrupos(null);setDiario(null);setAviso({tone:'danger',texto:`${e instanceof Error?e.message:'Resultado não confirmado.'} Consulte novamente antes de repetir; operações anteriores podem já ter sido aplicadas.`});}finally{trava.current=false;setOcupado(false);onProcessando(false);}
 }
 const processadas=progresso?progresso.conciliados+progresso.divergentes:0;
 const percentual=progresso?.total?Math.floor(processadas*100/progresso.total):0;
 const total=grupos?.reduce((n,g)=>n+qtd(g),0)??0;
 return <section className="core-infra__panel" aria-label="Conciliação operacional">
  <SectionHeader>Conciliação operacional</SectionHeader>
  {!liberada&&<InlineNotice>Consulte o controle e encerre a contingência antes de conciliar.</InlineNotice>}
  {aviso&&<InlineNotice tone={aviso.tone}>{aviso.texto}</InlineNotice>}
  {liberada&&<>
   <div className="mb-tabs core-infra__consulta-modos" role="group" aria-label="Modo de consulta">{(['global','individual'] as const).map(m=><button key={m} type="button" className={`mb-tabs__link core-infra__consulta-tab${modo===m?' is-active':''}`} aria-pressed={modo===m} disabled={bloqueado} onClick={()=>{if(m!==modo){setModo(m);limpar();}}}>{m==='global'?'Consulta global':'Consulta individual'}</button>)}</div>
   {modo==='individual'&&<TextField label="ID do estabelecimento" value={tenant} maxLength={128} disabled={bloqueado} onChange={e=>{setTenant(e.target.value);limpar();}}/>}
   <div className="core-infra__consulta-toolbar"><div className="core-infra__consulta-filtros" role="group" aria-label="Situação">{(['pendente','divergente'] as const).map(f=><label key={f} className="mb-checkbox"><input className="mb-checkbox__input" type="radio" name="core-operacional-status" checked={filtro===f} disabled={bloqueado} onChange={()=>{setFiltro(f);limpar();}}/><span>{f==='pendente'?'Pendências':'Divergências'}</span></label>)}</div><Button variant="secondary" disabled={bloqueado||modo==='individual'&&!/^[A-Za-z0-9_-]{1,128}$/.test(escopo)} onClick={consultar}>Consultar</Button></div>
   <p className="core-infra__section-caption">{filtro==='pendente'?'Estabelecimentos com operações de contingência aguardando conciliação.':'Estabelecimentos com inconsistências que exigem conferência.'} Financeiro restrito ao piloto.</p>
   {grupos!==null&&<><div className="core-infra__reconcile-summary"><div className="core-infra__consulta-metricas"><div><span>Estabelecimentos</span><strong>{grupos.length}</strong></div><div><span>{filtro==='pendente'?'Operações pendentes':'Divergências'}</span><strong>{total}</strong></div></div>{filtro==='pendente'&&modo==='global'&&<Button variant="primary" disabled={bloqueado||!total} onClick={()=>setAlvo({tipo:'global'})}>Conciliar todos</Button>}</div>
    {!grupos.length?<p className="core-est__feedback">Nenhum estabelecimento com {filtro==='pendente'?'pendências':'divergências'} neste escopo.</p>:<DataTable className="core-infra__consulta-table" aria-label="Estabelecimentos para conciliação"><thead><tr><th>Estabelecimento</th><th className="core-infra__consulta-count">{filtro==='pendente'?'Pendências':'Divergências'}</th><th className="core-infra__consulta-action">Ações</th></tr></thead><tbody>{grupos.map(g=><Fragment key={g.id}><tr><td title={g.id}><strong>{g.nome}</strong></td><td className="core-infra__consulta-count"><strong>{qtd(g)}</strong></td><td className="core-infra__consulta-action"><div className="core-infra__actions core-infra__consulta-row-actions"><Button variant="secondary" disabled={bloqueado} aria-expanded={aberto===g.id} onClick={()=>setAberto(aberto===g.id?null:g.id)}>{aberto===g.id?'Recolher':'Detalhes'}</Button>{filtro==='pendente'&&<Button variant="primary" disabled={bloqueado} aria-label={`Conciliar estabelecimento ${g.nome}`} onClick={()=>setAlvo({tipo:'grupo',id:g.id,nome:g.nome})}>Conciliar</Button>}</div></td></tr>
    {aberto===g.id&&<tr><td colSpan={3}><div className="core-infra__operacional-detalhes"><strong>{g.nome} — Detalhamento</strong><details><summary>Gestão de pedidos ({g.pedidos.length})</summary>{g.pedidos.map(p=><p key={p.path}>{p.pedidoId}{p.codigo?` · ${p.codigo}`:''}</p>)}{!g.pedidos.length&&<p>Nenhum registro.</p>}{filtro==='divergente'&&g.pedidos.length>0&&<p>Confira os pedidos e o catálogo. Divergências de pedidos não são reaplicadas automaticamente.</p>}</details><details><summary>Fechamentos de caixa ({g.caixas?.length??0})</summary>{(g.caixas??[]).map(c=><p key={c.sessaoId}>{data.format(new Date(c.fechadoEm))} · {c.totalPedidos} pedidos · {c.sessaoId}</p>)}{!g.caixas?.length&&<p>Nenhum registro.</p>}</details>{Object.entries(nomes).map(([modulo,nome])=>{const ls=g.financeiro.filter(l=>l.modulo===modulo);return <details key={modulo}><summary>{nome} ({ls.length})</summary>{!ls.length&&<p>Nenhum registro.</p>}{ls.map(l=><div key={l.id}><p>{l.acao} · {Number.isFinite(Date.parse(l.criadoEm))?data.format(new Date(l.criadoEm)):'—'}{l.motivo?` · ${l.motivo}`:''}</p><details><summary>Dados da operação</summary><p>{l.id}</p><pre>{JSON.stringify(l.dados,null,2)}</pre></details>{filtro==='divergente'&&diario?.linhas[0]?.id===l.id&&l.dados&&<Button variant="secondary" disabled={bloqueado} onClick={()=>setAlvo({tipo:'revisao',id:g.id,nome:g.nome,linha:l})}>Tentar novamente</Button>}</div>)}</details>;})}<p>Visão geral: recalculada após a recuperação, sem operação própria.</p></div></td></tr>}</Fragment>)}</tbody></DataTable>}
   </>}
  </>}
  <Modal open={alvo!==null||execucao!==null} title="Conciliação operacional" busy={ocupado&&execucao!==null} onRequestClose={()=>{if(!trava.current){setAlvo(null);setExecucao(null);}}} footer={execucao?<>{ocupado?<Button variant="secondary" disabled={pausando} onClick={()=>{pausa.current=true;setPausando(true);}}>{pausando?'Pausando…':'Pausar após a operação atual'}</Button>:<Button variant="primary" onClick={()=>setExecucao(null)}>Concluir</Button>}</>:<><Button variant="secondary" onClick={()=>setAlvo(null)}>Cancelar</Button><Button variant="primary" disabled={ocupado||!liberada} onClick={()=>void confirmar()}>Iniciar conciliação</Button></>}>
   <div className="mb-modal__target"><span>Registro selecionado</span><strong>{execucao?.titulo??(alvo?.tipo==='global'?'Estabelecimentos autorizados':alvo?.nome??'')}</strong></div>
   {!execucao?<InlineNotice>As operações pendentes serão conciliadas respeitando a ordem dos registros. Caso sejam identificadas divergências, elas serão sinalizadas para revisão.</InlineNotice>:<div className="core-infra__progress" role="region" aria-label="Progresso da conciliação">
    {!progresso?<p role="status">{ocupado?'Conferindo as operações pendentes…':'Não foi possível confirmar a lista de operações.'}</p>:<>
     <div className="core-infra__progress-heading"><strong>{ocupado?(pausando?'Pausando…':progresso.estado==='concluido'?'Atualizando consulta…':'Conciliando operações…'):aviso?.tone==='danger'?'Resultado não confirmado':progresso.estado==='pausado'?'Conciliação pausada':progresso.divergentes||progresso.bloqueados?'Conciliação com ressalvas':'Conciliação concluída'}</strong><strong className="core-infra__progress-count" aria-live="polite">{processadas}/{progresso.total}</strong></div>
     {progresso.estabelecimentoId&&<p className="core-infra__section-caption">Estabelecimento: {execucao.nomes[progresso.estabelecimentoId]??progresso.estabelecimentoId}</p>}
     <progress className="core-infra__progress-bar" value={processadas} max={progresso.total||1} aria-label="Operações com resultado confirmado"/>
     <div className="core-infra__progress-heading core-infra__section-caption"><span>{progresso.total-processadas} sem conclusão</span><strong>{percentual}%</strong></div>
     <div className="core-infra__progress-modules">{Object.entries({pedidos:'Gestão de pedidos',caixas:'Fechamentos de caixa',...nomes}).map(([m,nome])=>{const c=progresso.modulos[m];if(!c)return null;const feitas=c.conciliados+c.divergentes;return <div key={m} className="core-infra__progress-module"><span className="core-infra__progress-marker" data-state={c.divergentes||c.bloqueados?'attention':c.total&&feitas===c.total?'done':'waiting'} aria-hidden="true">{c.divergentes||c.bloqueados?'!':c.total&&feitas===c.total?'✓':'○'}</span><span>{nome}</span><strong>{feitas}/{c.total}</strong></div>;})}</div>
     <p className="core-infra__section-caption">{progresso.conciliados} conciliadas · {progresso.divergentes} divergentes · {progresso.bloqueados} bloqueadas</p>
    </>}
    {aviso&&<InlineNotice tone={aviso.tone}>{aviso.texto}</InlineNotice>}
   </div>}
  </Modal>
 </section>;
}
