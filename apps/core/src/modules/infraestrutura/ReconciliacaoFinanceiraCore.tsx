import {useEffect,useRef,useState} from 'react';
import {Button,ConfirmDialog,DataTable,InlineNotice,SectionHeader,StatusBadge,TextField} from '@mobbi/ui';
import {listarFinanceiroCore,aplicarFinanceiroCore,uidSessaoReconciliacao,type DiarioFinanceiroCore,type LinhaFinanceiraCore} from './reconciliacao-contingencia.service';
const nomes:Record<string,string>={cadastros:'Cadastros',car:'Contas a receber',cap:'Contas a pagar',cem:'Contas e movimentações',cf:'Conciliação financeira'};
const data=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'medium'});
export function ReconciliacaoFinanceiraCore({liberada,versao,onProcessando}:{liberada:boolean;versao:number;onProcessando:(v:boolean)=>void}){
 const [modo,setModo]=useState<'global'|'individual'>('global'),[filtro,setFiltro]=useState<'pendente'|'divergente'>('pendente'),[tenant,setTenant]=useState('');
 const [diario,setDiario]=useState<DiarioFinanceiroCore|null>(null),[ocupado,setOcupado]=useState(false),[alvo,setAlvo]=useState<LinhaFinanceiraCore[]|null>(null),[aviso,setAviso]=useState<{tone:'info'|'danger'|'success';texto:string}|null>(null),[progresso,setProgresso]=useState('');
 const trava=useRef(false),pausa=useRef(false);useEffect(()=>{setDiario(null);setAlvo(null);if(!liberada)pausa.current=true;},[liberada,versao]);useEffect(()=>()=>{pausa.current=true;},[]);
 const bloqueado=!liberada||ocupado||alvo!==null;
 const linhas=diario?.linhas.filter(l=>l.estado===filtro)??[];
 async function consultar(t=modo==='global'?'':tenant.trim()){
  if(trava.current||!liberada)return;trava.current=true;setOcupado(true);onProcessando(true);setAviso(null);setDiario(null);setProgresso('');
  try{const d=await listarFinanceiroCore(t);if(d.ativa||d.versao!==versao)throw Error('Modo alterado. Atualize o controle.');setDiario(d);}catch(e){setAviso({tone:'danger',texto:e instanceof Error?e.message:'Consulta não confirmada.'});}finally{trava.current=false;setOcupado(false);onProcessando(false);}
 }
 async function confirmar(){
  if(trava.current||!liberada||!diario||!alvo?.length)return;
  const lote=alvo,escopo=diario.tenant;setAlvo(null);trava.current=true;pausa.current=false;setOcupado(true);onProcessando(true);setAviso(null);let aplicadas=0;
  try{const uid=uidSessaoReconciliacao();for(const l of lote){if(pausa.current)break;setProgresso(`${aplicadas}/${lote.length} aplicadas`);const r=await aplicarFinanceiroCore(escopo,l.id,versao,uid);if(r.estado==='divergente'){setAviso({tone:'danger',texto:`${aplicadas} aplicada(s). Divergência: ${r.motivo??'Confira a operação.'} O lote foi interrompido para preservar a ordem.`});break;}aplicadas++;}
   setProgresso(`${aplicadas}/${lote.length} aplicadas`);if(aplicadas===lote.length)setAviso({tone:'success',texto:`${aplicadas} operação(ões) conciliada(s).`});else if(pausa.current)setAviso({tone:'info',texto:'Lote pausado. Consulte novamente para continuar.'});
   const d=await listarFinanceiroCore(escopo,uid);if(d.ativa||d.versao!==versao)throw Error('Modo alterado. Atualize o controle.');setDiario(d);
  }catch(e){setDiario(null);setAviso({tone:'danger',texto:`${aplicadas} resposta(s) confirmada(s). ${e instanceof Error?e.message:'Processamento interrompido.'} Consulte novamente antes de repetir.`});}finally{trava.current=false;setOcupado(false);onProcessando(false);}
 }
 function selecionar(n:'global'|'individual'){if(bloqueado)return;setModo(n);setDiario(null);setAviso(null);setProgresso('');}
 const primeira=diario?.linhas[0];const lote=diario?.linhas.slice(0,diario.linhas.findIndex(l=>l.estado==='divergente')<0?diario.linhas.length:diario.linhas.findIndex(l=>l.estado==='divergente'))??[];
 return <section className="core-infra__panel" aria-label="Conciliação financeira de contingência">
  <SectionHeader>Conciliação financeira</SectionHeader>
  <p className="core-infra__section-caption">Diário da contingência financeira · estabelecimento piloto. A Visão geral é calculada após a recuperação.</p>
  {!liberada&&<InlineNotice>Consulte o controle e encerre a contingência antes de conciliar.</InlineNotice>}
  {aviso&&<InlineNotice tone={aviso.tone}>{aviso.texto}</InlineNotice>}
  {liberada&&<>
   <div className="mb-tabs core-infra__consulta-modos" role="group" aria-label="Modo de consulta financeira">{(['global','individual'] as const).map(m=><button key={m} type="button" className={`mb-tabs__link core-infra__consulta-tab${modo===m?' is-active':''}`} aria-pressed={modo===m} disabled={bloqueado} onClick={()=>selecionar(m)}>{m==='global'?'Consulta global':'Consulta individual'}</button>)}</div>
   {modo==='individual'&&<TextField label="ID do estabelecimento" value={tenant} maxLength={128} disabled={bloqueado} onChange={e=>{setTenant(e.target.value);setDiario(null);}}/>}
   <div className="core-infra__consulta-toolbar"><div className="core-infra__consulta-filtros" role="group" aria-label="Situação financeira">{(['pendente','divergente'] as const).map(f=><label key={f} className="mb-checkbox"><input className="mb-checkbox__input" type="radio" name="core-financeiro-status" checked={filtro===f} disabled={bloqueado} onChange={()=>setFiltro(f)}/><span>{f==='pendente'?'Pendências':'Divergências'}</span></label>)}</div><Button variant="secondary" disabled={bloqueado||modo==='individual'&&!/^[A-Za-z0-9_-]{1,128}$/.test(tenant.trim())} onClick={()=>void consultar()}>Consultar</Button></div>
   <p className="core-infra__section-caption">{filtro==='pendente'?'Operações provisórias ainda não aplicadas ao Financeiro.':'Operações com inconsistência identificada. Confira a causa antes de tentar novamente.'}</p>
   {diario&&<><div className="core-infra__reconcile-summary"><div className="core-infra__consulta-metricas"><div><span>Estabelecimentos</span><strong>{linhas.length?1:0}</strong></div><div><span>{filtro==='pendente'?'Operações pendentes':'Divergências'}</span><strong>{linhas.length}</strong></div></div>{filtro==='pendente'&&<Button disabled={bloqueado||!lote.length} onClick={()=>setAlvo(lote)}>Conciliar todos</Button>}</div>
    {linhas.length>0?<><p className="core-infra__section-caption">{diario.nome} · {diario.tenant}</p><DataTable aria-label="Operações financeiras provisórias"><thead><tr><th>Subseção</th><th>Operação</th><th>Registro</th><th>Situação</th><th>Ação</th></tr></thead><tbody>{linhas.map(l=><tr key={l.id}><td>{nomes[l.modulo]??l.modulo}</td><td>{l.acao}<details><summary>Dados da operação</summary><p>{l.id}</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(l.dados,null,2)}</pre></details></td><td>{Number.isFinite(Date.parse(l.criadoEm))?data.format(new Date(l.criadoEm)):'—'}</td><td><StatusBadge tone={l.estado==='divergente'?'warning':'neutral'}>{l.estado==='divergente'?'Divergente':'Pendente'}</StatusBadge>{l.motivo&&<p>{l.motivo}</p>}</td><td><Button variant="secondary" disabled={bloqueado||primeira?.id!==l.id||!l.dados} onClick={()=>setAlvo([l])}>{l.estado==='divergente'?'Tentar novamente':'Conciliar'}</Button></td></tr>)}</tbody></DataTable></>:<p className="core-est__feedback">Nenhuma operação {filtro==='pendente'?'pendente':'divergente'} neste escopo.</p>}
   </>}
   {progresso&&<p aria-live="polite">{progresso}</p>}{ocupado&&progresso&&<Button variant="quiet" onClick={()=>{pausa.current=true;}}>Pausar após a operação atual</Button>}
  </>}
  <ConfirmDialog open={alvo!==null} title="Conciliar operações financeiras" target={`${alvo?.length??0} operação(ões) · ${diario?.nome??''}`} confirmLabel="Iniciar conciliação" confirmDisabled={ocupado||!liberada} onCancel={()=>setAlvo(null)} onConfirm={confirmar} message="As operações selecionadas terão efeito financeiro oficial. O processamento seguirá a ordem de registro e será interrompido em caso de divergência. Os recibos impedem duplicidade."/>
 </section>;
}
