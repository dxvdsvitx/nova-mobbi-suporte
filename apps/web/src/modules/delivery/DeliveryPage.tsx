import {deliveryAtivo,deliveryRequest,type AcaoDelivery,type FretesDelivery,type ConsultaDelivery} from './delivery.service';
import {CONFIGURACOES_DADOS,type EnderecoLoja} from '../configuracoes/configuracoes.model.mjs';
import {irParaWeb} from '../cardapio/web-routes.mjs';
import {localizarLoja,localizarEnderecoLoja,pesquisarBairrosCatalogo,catalogoMunicipio,bairroAmbiguoCatalogo,type OrigemMapa,type ProgressoMapa} from './delivery.mapa.mjs';
import {permissaoConcedida} from '../usuarios/permissoes.model.mjs';
import {useCallback,useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {Button,CheckboxField,InlineNotice,MobbiAqua,Modal,SectionHeader,SelectField,StatusBadge,TextField,useToast} from '@mobbi/ui';
import {CampoMonetario} from '../financeiro/CampoMonetario';
import {deliveryPreviaLocal} from './delivery.local';
import {CONFIG_INICIAL,abrirCaixaDelivery,fecharCaixaDelivery,receberPedidoSimulado,relatorioEntregasCaixa,criarBairros,criarSimulacaoDelivery,mapearBairros,normalizarDelivery,recalcularBairros,sugerirFrete,exemplosFrete,validarBairro,validarConfig,type AtorCancelamentoDelivery,type Bairro,type BaseDelivery,type ConfigFrete,type RotaDelivery} from './delivery.model.mjs';
import {Entregas,Corridas,Icon,Paginacao} from './DeliveryOperacao';
import {observarPreferenciasNotificacoes,preferenciasNotificacoesAtivas} from '../notificacoes/preferenciasNotificacoes.service';
import {TIPOS_TOQUES_DELIVERY} from '../notificacoes/preferenciasNotificacoes.model.mjs';
import {publicarCorridas} from './deliveryAvisos.service';
import {paginarCadastros} from '../financeiro/cadastros.paginacao.mjs';
import './delivery.css';

const moeda=(n:number)=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const decimal=(n:number)=>(n/100).toFixed(2).replace('.',',');
const centavos=(s:string)=>s===''?NaN:Math.round(Number(s.replace(',','.'))*100);
const numero=(s:string)=>s.trim()===''?NaN:Number(s.replace(',','.'));
/** Estado exclusivamente em memória, por montagem/sessão. Não consulta Firebase, Worker ou mapas. */
export function DeliveryPage({rota,responsavel,ator,tenant,permissoes=[]}:{rota:RotaDelivery;responsavel:boolean;ator:AtorCancelamentoDelivery;tenant?:string;permissoes?:string[]}){
 if(tenant&&deliveryAtivo(tenant)){
  const permitidas=(['entregas','corridas','fretes'] as const).filter(x=>responsavel||permissaoConcedida(permissoes,'delivery.'+x+'.consultar'));
  const secao=rota==='central'?permitidas[0]:rota;
  if(!secao||!permitidas.includes(secao))return <InlineNotice>Seção não habilitada para este acesso.</InlineNotice>;
  return <DeliveryReal key={tenant+':'+ator.uid+':'+secao+':'+permissoes.join(',')} rota={secao} tenant={tenant} ator={ator} responsavel={responsavel} permissoes={permissoes}/>;
 }
 if(!responsavel||!deliveryPreviaLocal())return <section><h1>Delivery</h1><InlineNotice>Seção não habilitada para este acesso.</InlineNotice></section>;
 return <DeliveryPrevia rota={rota} ator={ator}/>;
}
type OrigemPesquisa={origemLoja:OrigemMapa;revisaoOrigem:number;revisao?:number};
type ComandoFrete={acao:'bairro';bairro:Bairro}|{acao:'mapear';config:ConfigFrete;bairros:Bairro[];revisaoOrigem?:number}|{acao:'reajustar';config:ConfigFrete;ids:string[]};
function DeliveryReal({rota,tenant,ator,responsavel,permissoes}:{rota:'entregas'|'corridas'|'fretes';tenant:string;ator:AtorCancelamentoDelivery;responsavel:boolean;permissoes:string[]}){
 const [consulta,setConsulta]=useState<ConsultaDelivery|null>(null),[fretes,setFretes]=useState<FretesDelivery|null>(null),[erro,setErro]=useState(''),[atualizando,setAtualizando]=useState(false);
 const [autorizadoToque,setAutorizadoToque]=useState(false);
 useEffect(()=>{if(!preferenciasNotificacoesAtivas(tenant)){setAutorizadoToque(true);return;}let vivo=true;const stop=observarPreferenciasNotificacoes(tenant,ator.uid,v=>{if(vivo)setAutorizadoToque(v===null||v===undefined?true:(v.delivery?.toques??TIPOS_TOQUES_DELIVERY).includes('nova_corrida'));});return()=>{vivo=false;stop();};},[tenant,ator.uid]);
 const vigente=useRef(false),ocupado=useRef(false),toast=useToast();
 const carregar=useCallback(async(forcar=false)=>{
  if(ocupado.current||!vigente.current)return;
  ocupado.current=true;
  try{
   if(rota==='fretes'){const dados=await deliveryRequest<FretesDelivery>(tenant,ator.uid,{acao:'fretes'},forcar);if(vigente.current)setFretes(dados);}
   else {const dados=await deliveryRequest<ConsultaDelivery>(tenant,ator.uid,{acao:'listar',visao:rota},forcar);if(vigente.current){setConsulta(dados);if(rota==='corridas')publicarCorridas(dados.base.entregas,{tenant,uid:ator.uid});}}
   if(vigente.current)setErro('');
  }catch(e){if(vigente.current){setConsulta(null);setFretes(null);setErro(e instanceof Error?e.message:'Consulta indisponível.');}}
  finally{ocupado.current=false;}
 },[rota,tenant,ator.uid]);
 useEffect(()=>{
  vigente.current=true;void carregar();
  const atualizar=()=>{if(document.visibilityState==='visible')void carregar(rota==='corridas');};
  // Sem listeners globais persistentes nem jobs pagos. Apenas a seção montada.
  // O alerta de nova corrida vem de notificacoesDelivery (onSnapshot); a lista
  // usa o mesmo intervalo de apoio das demais rotas, sem polling de 5 s.
  const timer=rota==='fretes'?null:window.setInterval(atualizar,30000);
  if(rota!=='fretes')window.addEventListener('focus',atualizar);
  return()=>{vigente.current=false;if(timer!==null)window.clearInterval(timer);window.removeEventListener('focus',atualizar);};
 },[carregar,rota]);
 // Só a entrada sem dados e a atualização solicitada exibem o Aqua de página.
 // Atualizações de foco, intervalo e pós-operação permanecem silenciosas.
 const atualizarPagina=async()=>{
  if(ocupado.current||!vigente.current)return;
  setAtualizando(true);setErro('');
  try{await carregar(true);}
  finally{if(vigente.current)setAtualizando(false);}
 };
 const operar=async(_local:(b:BaseDelivery)=>BaseDelivery|null,comando?:AcaoDelivery)=>{
  if(!comando||ocupado.current)return false;ocupado.current=true;
  let confirmado=false;
  try{await deliveryRequest(tenant,ator.uid,comando);confirmado=true;}
  catch(e){if(vigente.current)toast.error(e instanceof Error?e.message:'Operação não confirmada.');}
  finally{ocupado.current=false;await carregar();}
  return confirmado&&vigente.current;
 };
 const salvarFrete=async(comando:ComandoFrete)=>{
  if(!fretes||ocupado.current)return false;ocupado.current=true;
  try{const dados=await deliveryRequest<FretesDelivery>(tenant,ator.uid,{...comando,revisao:fretes.revisao,...((comando.acao==='mapear'||comando.acao==='bairro')&&fretes.revisaoOrigem!==undefined?{revisaoOrigem:comando.acao==='mapear'?(comando.revisaoOrigem??fretes.revisaoOrigem):fretes.revisaoOrigem}:{})});if(vigente.current)setFretes(dados);return vigente.current;}
  catch(e){if(vigente.current)toast.error(e instanceof Error?e.message:'Fretes não confirmados.');return false;}
  finally{ocupado.current=false;}
 };
 const resolverOrigemReal=async(signal?:AbortSignal):Promise<OrigemPesquisa>=>{
  if(!fretes?.enderecoOperacao||!fretes.revisaoOrigem)throw Error('Cadastre o endereço em Dados da loja antes de pesquisar bairros.');
  if(fretes.origemLoja)return {origemLoja:fretes.origemLoja,revisaoOrigem:fretes.revisaoOrigem};
  if(ocupado.current)throw Error('Aguarde a operação atual.');
  ocupado.current=true;
  try{
   const ponto=await localizarEnderecoLoja(fretes.enderecoOperacao,undefined,signal);
   if(signal?.aborted)throw Error('Pesquisa cancelada.');
   if(!ponto)throw Error('Não foi possível localizar esse endereço para o mapeamento. Confira os Dados da loja.');
   if(!vigente.current)throw Error('Consulta encerrada.');
   const dados=await deliveryRequest<OrigemPesquisa>(tenant,ator.uid,{acao:'resolver-origem',revisaoOrigem:fretes.revisaoOrigem,localizacao:ponto});
   if(!vigente.current)throw Error('Consulta encerrada.');
   setFretes(atual=>atual?{...atual,...dados}:atual);
   return dados;
  }finally{ocupado.current=false;}
 };
 const pode=(x:string)=>responsavel||permissaoConcedida(permissoes,'delivery.'+x);
 return <section className="web-delivery">
  <MobbiAqua ativo={atualizando||(!consulta&&!fretes&&!erro)} interromper={!!erro}/>
  {erro?<><InlineNotice tone="danger">{erro}</InlineNotice><Button variant="secondary" disabled={atualizando} onClick={()=>void atualizarPagina()}>Atualizar</Button></>
  :rota==='fretes'&&fretes?<>{fretes.modoContingencia&&!responsavel&&(pode('fretes.mapear')||pode('fretes.reajustar'))&&<InlineNotice>Alterações em lote temporariamente indisponíveis para este acesso.</InlineNotice>}<Fretes bairros={fretes.bairros} config={fretes.config} setBairros={()=>{}} setConfig={()=>{}} salvarReal={salvarFrete} enderecoLoja={fretes.enderecoLoja} enderecoOperacao={fretes.enderecoOperacao} origemLoja={fretes.origemLoja} revisaoOrigem={fretes.revisaoOrigem} resolverOrigemReal={fretes.revisaoOrigem!==undefined?resolverOrigemReal:undefined} revisarOrigem={fretes.revisarOrigem} podeConfigurar={responsavel||permissaoConcedida(permissoes,'configuracoes.dados.consultar')} permissoes={['gerenciar','mapear','reajustar'].filter(a=>pode('fretes.'+a)&&(!fretes.modoContingencia||responsavel||a==='gerenciar'))}/><Button variant="quiet" disabled={atualizando} onClick={()=>void atualizarPagina()}>Atualizar fretes</Button></>
  :consulta?<>{consulta.consultaParcial&&<InlineNotice>Algumas corridas anteriores podem estar temporariamente indisponíveis.</InlineNotice>}{rota==='corridas'?<Corridas base={consulta.base} operar={operar} real motoboy={{id:ator.uid,nome:consulta.ator.nome}} permissoes={consulta.permissoes} tenant={tenant} usuarioId={ator.uid} autorizadoToque={autorizadoToque}/>:<Entregas base={consulta.base} operar={operar} ator={consulta.ator} podeCancelarReal={pode('entregas.cancelar')}/>}<Button variant="quiet" disabled={atualizando} onClick={()=>void atualizarPagina()}>Atualizar entregas</Button></>:null}
 </section>;
}
function DeliveryPrevia({rota,ator}:{rota:RotaDelivery;ator:AtorCancelamentoDelivery}){
 const [base,setBase]=useState(()=>criarSimulacaoDelivery()),[bairros,setBairros]=useState(criarBairros),[config,setConfig]=useState<ConfigFrete>({...CONFIG_INICIAL});
 const [versao,setVersao]=useState(0);
 // Uma referência sincronizada impede que dois aceites da simulação usem a mesma versão antiga.
 const baseRef=useRef(base);
 const operar=useCallback((acao:(b:BaseDelivery)=>BaseDelivery|null)=>{
  const next=acao(baseRef.current);if(!next)return false;
  baseRef.current=next;setBase(next);return true;
 },[]);
 useEffect(()=>{
  const reset=()=>{operar(()=>criarSimulacaoDelivery());setBairros(criarBairros());setConfig({...CONFIG_INICIAL});setVersao(v=>v+1);};
  const fechar=()=>{operar(b=>fecharCaixaDelivery(b));};
  const abrir=()=>{operar(b=>abrirCaixaDelivery(b));};
  const novo=()=>{operar(b=>receberPedidoSimulado(b));};
  const relatorio=(evento:Event)=>{
   const id=(evento as CustomEvent<string>).detail;
   if(typeof id!=='string')return;
   console.table(relatorioEntregasCaixa(baseRef.current,id).map(e=>({pedido:e.id,caixa:e.caixaId,estado:e.status,entregador:e.entregador,saida:e.saida||'—',ordemSaida:e.ordemSaida??'—',agrupamentos:e.historico.filter(h=>h.acao==='Agrupamento'||h.acao==='Desagrupamento').map(h=>h.acao+': '+h.detalhe).join(' | '),entregueEm:e.entregueEm===null?'—':new Date(e.entregueEm).toLocaleString('pt-BR'),canceladoEm:e.cancelamento?new Date(e.cancelamento.em).toLocaleString('pt-BR'):'—',motivoCancelamento:e.cancelamento?.motivo??'—',canceladoPor:e.cancelamento?.usuarioNome??'—',canceladoPorUid:e.cancelamento?.usuarioId??'—'})));
  };
  const eventos:[string,EventListener][]=[['mobbi:simular-delivery',reset],['mobbi:simular-delivery-fechar-caixa',fechar],['mobbi:simular-delivery-abrir-caixa',abrir],['mobbi:simular-delivery-novo-pedido',novo],['mobbi:simular-delivery-relatorio',relatorio]];
  for(const [nome,fn] of eventos)window.addEventListener(nome,fn);
  return()=>{for(const [nome,fn] of eventos)window.removeEventListener(nome,fn);};
 },[operar]);
 return <section className="web-delivery" key={versao}>{rota==='fretes'?<Fretes bairros={bairros} setBairros={setBairros} config={config} setConfig={setConfig}/>:rota==='corridas'?<Corridas base={base} operar={operar}/>:<Entregas base={base} operar={operar} ator={ator}/>}<p className="web-delivery__demo">Prévia local · dados fictícios · nenhuma operação real{rota!=='fretes'?' · '+(base.caixaAtualId?'Caixa '+base.caixaAtualId:'Caixa fechado'):''}</p></section>;
}
function Fretes({bairros,setBairros,config,setConfig,salvarReal,enderecoLoja,enderecoOperacao,origemLoja,revisaoOrigem,resolverOrigemReal,revisarOrigem,podeConfigurar,permissoes}:{bairros:Bairro[];setBairros:(b:Bairro[])=>void;config:ConfigFrete;setConfig:(c:ConfigFrete)=>void;salvarReal?:(c:ComandoFrete)=>Promise<boolean>;enderecoLoja?:string;enderecoOperacao?:EnderecoLoja|null;origemLoja?:OrigemMapa|null;revisaoOrigem?:number;resolverOrigemReal?:(signal?:AbortSignal)=>Promise<OrigemPesquisa>;revisarOrigem?:boolean;podeConfigurar?:boolean;permissoes?:string[]}){
 const toast=useToast(),[busca,setBusca]=useState(''),[situacao,setSituacao]=useState(''),[pagina,setPagina]=useState(0),[modal,setModal]=useState<'mapear'|'reajustar'|null>(null),[editar,setEditar]=useState<Bairro|null>(null);
 const pode=(a:string)=>!salvarReal||Boolean(permissoes?.includes(a));
 const lista=bairros.filter(b=>normalizarDelivery(b.nome).includes(normalizarDelivery(busca))&&(!situacao||situacao==='ativos'&&b.ativo||situacao==='suspensos'&&!b.ativo||situacao==='gratis'&&b.ativo&&b.valor===0)).sort((a,b)=>a.distancia-b.distancia);
 const pag=paginarCadastros(lista,pagina,20);
 useEffect(()=>{if(pagina!==pag.atual)setPagina(pag.atual);},[pagina,pag.atual]);
 const novo=()=>setEditar({id:'manual-'+Date.now(),nome:'',distancia:0,valor:0,tempoMin:config.tempoMin,tempoMax:config.tempoMax,ativo:true,minimo:0,gratisAcima:0,origem:'Manual'});
 return <>
  <header className="web-delivery__header"><div><h1>Fretes</h1><p>Gerencie os bairros atendidos, taxas e previsões de entrega.</p></div><div className="web-delivery__actions"><Button disabled={!pode("gerenciar")} variant="secondary" onClick={novo}>+ Bairro</Button><Button disabled={!pode("mapear")} onClick={()=>setModal('mapear')}>Mapear bairros</Button></div></header>
  {origemLoja===null&&!enderecoLoja&&<InlineNotice>Cadastre o endereço em Dados da loja antes de mapear bairros. {podeConfigurar?<Button variant="quiet" onClick={()=>irParaWeb(CONFIGURACOES_DADOS)}>Dados da loja</Button>:'Solicite ao responsável pela loja.'}</InlineNotice>}
  {revisarOrigem&&<InlineNotice>Revise a distância dos bairros mapeados quando o endereço de referência for alterado. Os valores existentes não foram alterados.</InlineNotice>}
  <section className="web-delivery__panel web-delivery__fretes"><div className="web-delivery__frete-head"><SectionHeader>Bairros atendidos</SectionHeader><Button disabled={!pode("reajustar")} variant="secondary" onClick={()=>setModal('reajustar')}>Reajustar</Button></div>
   <div className="web-delivery__coverage"><span className="web-delivery__symbol"><Icon nome="map"/></span><div><strong>Área de atendimento</strong><small>Raio de referência: {config.raio.toLocaleString('pt-BR')} km · {bairros.filter(b=>b.ativo).length} bairros ativos</small></div></div>
   <div className="web-delivery__frete-filtros"><TextField label="Buscar" value={busca} placeholder="Nome do bairro" onChange={e=>{setBusca(e.target.value);setPagina(0);}} trailing={<Icon nome="search"/>}/><SelectField label="Situação" value={situacao} options={[{value:'',label:'Todos'},{value:'ativos',label:'Ativos'},{value:'suspensos',label:'Suspensos'},{value:'gratis',label:'Frete grátis'}]} onChange={e=>{setSituacao(e.target.value);setPagina(0);}}/></div>
   <div className="web-delivery__frete-table" role="table" aria-label="Bairros atendidos"><div className="web-delivery__frete-row web-delivery__frete-colunas" role="row">{['Bairro','Distância','Frete','Previsão','Situação','Ações'].map(x=><span role="columnheader" key={x}>{x}</span>)}</div>
    {pag.visiveis.length?pag.visiveis.map(b=><div className="web-delivery__frete-row" role="row" key={b.id}><div role="cell"><strong>{b.nome}</strong><small>{b.origem}</small></div><div role="cell"><small className="web-delivery__mobile-label">Distância</small>{b.distancia.toLocaleString('pt-BR')} km</div><div role="cell"><small className="web-delivery__mobile-label">Frete</small><strong className="web-delivery__price">{b.valor===0?'Grátis':moeda(b.valor)}</strong></div><div role="cell"><small className="web-delivery__mobile-label">Previsão</small>{b.tempoMin}–{b.tempoMax} min</div><div role="cell"><StatusBadge tone={b.ativo?'success':'neutral'}>{b.ativo?'Ativo':'Suspenso'}</StatusBadge></div><div role="cell"><Button disabled={!pode("gerenciar")} variant="quiet" onClick={()=>setEditar(b)}>Editar</Button></div></div>):<div className="web-delivery__empty">Nenhum bairro encontrado.</div>}
   </div>{pag.totalPaginas>1?<Paginacao pag={pag} set={setPagina} rotulo="Paginação de bairros" unidade=" bairros"/>:<div className="web-delivery__footer" aria-live="polite">{pag.total} de {bairros.length} bairros exibidos</div>}
  </section>
  {editar&&<EditarBairro bairro={editar} bairros={bairros} fechar={()=>setEditar(null)} salvar={async b=>{if(salvarReal){if(await salvarReal({acao:'bairro',bairro:b})){setEditar(null);toast.success('Bairro salvo.');}return;}setBairros(bairros.some(x=>x.id===b.id)?bairros.map(x=>x.id===b.id?b:x):[...bairros,b]);setEditar(null);toast.success('Bairro salvo na simulação.');}}/>}
  {modal&&<Mapeamento modo={modal} config={config} bairros={bairros} fechar={()=>setModal(null)} real={Boolean(salvarReal)} enderecoLoja={enderecoLoja} enderecoOperacao={enderecoOperacao} origemLoja={origemLoja} revisaoOrigem={revisaoOrigem} resolverOrigemReal={resolverOrigemReal} podeConfigurar={podeConfigurar} salvar={async(c,novos,ids,revOrigem)=>{if(salvarReal){if(await salvarReal(modal==='mapear'?{acao:'mapear',config:c,bairros:novos,...(revOrigem!==undefined?{revisaoOrigem:revOrigem}:{})}:{acao:'reajustar',config:c,ids})){setModal(null);toast.success('Configuração salva.');}return;}setConfig(c);setBairros(modal==='mapear'?[...bairros,...novos]:recalcularBairros(bairros,c,ids));setModal(null);toast.success('Configuração salva na simulação.');}}/>}
 </>;
}
function SecaoOpcional({titulo,children}:{titulo:string;children:ReactNode}){
 const [aberto,setAberto]=useState(false),id=useId();
 return <section className="web-delivery__optional">
  <SectionHeader aside={<Button className="web-delivery__optional-toggle" variant="secondary" aria-expanded={aberto} aria-controls={id} onClick={()=>setAberto(v=>!v)}>{aberto?'Ocultar':'Exibir'}</Button>}>{titulo}</SectionHeader>
  <div id={id} hidden={!aberto} className="web-delivery__optional-content">{children}</div>
 </section>;
}
function EditarBairro({bairro,bairros,fechar,salvar}:{bairro:Bairro;bairros:Bairro[];fechar:()=>void;salvar:(b:Bairro)=>void}){
 const [nome,setNome]=useState(bairro.nome),[dist,setDist]=useState(String(bairro.distancia).replace('.',',')),[valor,setValor]=useState(decimal(bairro.valor)),[tmin,setTmin]=useState(String(bairro.tempoMin)),[tmax,setTmax]=useState(String(bairro.tempoMax)),[ativo,setAtivo]=useState(bairro.ativo),[minimo,setMinimo]=useState(decimal(bairro.minimo)),[gratis,setGratis]=useState(decimal(bairro.gratisAcima)),[erro,setErro]=useState('');
 const confirmar=()=>{const b={...bairro,nome:nome.trim(),distancia:numero(dist),valor:centavos(valor),tempoMin:numero(tmin),tempoMax:numero(tmax),ativo,minimo:centavos(minimo),gratisAcima:centavos(gratis)};if(!validarBairro(b,bairros)){setErro('Confira o nome, a distância, os valores e os prazos. O bairro não pode estar duplicado.');return;}salvar(b);};
 return <Modal open className="mb-modal--fixed-height web-delivery__frete-modal" title={bairro.nome?'Editar bairro':'Novo bairro'} onRequestClose={fechar} footer={<><Button variant="secondary" onClick={fechar}>Cancelar</Button><Button onClick={confirmar}>Salvar</Button></>}><div className="web-delivery__form web-delivery__frete-scroll"><TextField label="Bairro" value={nome} onChange={e=>setNome(e.target.value)} maxLength={80}/><div className="web-delivery__form-grid"><TextField label="Distância de referência (km)" inputMode="decimal" value={dist} onChange={e=>setDist(e.target.value)}/><CampoMonetario label="Frete (R$)" value={valor} onValueChange={setValor}/><TextField label="Tempo mínimo (min)" inputMode="numeric" value={tmin} onChange={e=>setTmin(e.target.value)}/><TextField label="Tempo máximo (min)" inputMode="numeric" value={tmax} onChange={e=>setTmax(e.target.value)}/></div><CheckboxField label="Bairro ativo para entregas" checked={ativo} onChange={e=>setAtivo(e.target.checked)}/><SecaoOpcional titulo="Regras adicionais"><div className="web-delivery__form-grid"><CampoMonetario label="Pedido mínimo (R$)" value={minimo} onValueChange={setMinimo}/><CampoMonetario label="Frete grátis acima de (R$)" value={gratis} onValueChange={setGratis}/></div><small>Zero desativa a regra.</small></SecaoOpcional>{erro&&<InlineNotice tone="danger">{erro}</InlineNotice>}</div></Modal>;
}
type EstadoMapa={fase:'localizacao'}|ProgressoMapa;
function ProgressoMapeamento({progresso,c,erro,cancelando}:{progresso:EstadoMapa;c:ConfigFrete;erro:string;cancelando:boolean}){
 const conhecido=progresso.fase==='validacao'||progresso.fase==='calculo';
 const nomes=conhecido?progresso.nomes:[],total=conhecido?progresso.total:0,feitos=conhecido?progresso.processados:0;
 const encontrados=conhecido?progresso.encontrados:0,listaRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(listaRef.current)listaRef.current.scrollTop=listaRef.current.scrollHeight;},[nomes.length]);
 const fase=progresso.fase;
 const etapas=[{texto:'Localizando o estabelecimento…',ativa:fase==='localizacao',feita:fase!=='localizacao'},
  {texto:fase==='validacao'?'Validando bairros da região…':'Consultando bairros da região…',ativa:fase==='consulta'||fase==='validacao',feita:fase==='calculo'},
  {texto:'Calculando valores e prazos de entrega…',ativa:fase==='calculo',feita:false}];
 const etapa=(e:typeof etapas[number])=><div className="web-delivery__map-step" data-state={e.feita?'done':e.ativa?(erro?'error':'active'):'waiting'}><span aria-hidden="true">{e.feita?'✓':e.ativa&&erro?'!':e.ativa?<i className={cancelando?'':'web-delivery__map-spinner'}/>: '○'}</span><span>{e.texto}</span></div>;
 return <div className="web-delivery__map-progress" role="region" aria-label="Progresso do mapeamento">
  <div className="web-delivery__map-target"><small>Área de atendimento</small><strong>Raio de {c.raio.toLocaleString('pt-BR')} km</strong></div>
  <div className="web-delivery__map-heading" role="status"><strong>{erro?'Pesquisa não concluída':cancelando?'Cancelando pesquisa…':fase==='calculo'?'Calculando fretes…':'Pesquisando bairros…'}</strong><strong className="web-delivery__map-count">{encontrados} {encontrados===1?'localizado':'localizados'}</strong></div>
  {(!erro&&!cancelando||conhecido)&&<progress className="web-delivery__map-bar" {...(conhecido?{value:feitos,max:total||1}:{})} aria-label={conhecido?'Progresso da etapa atual':'Preparando pesquisa geográfica'}/>}
  <div className="web-delivery__map-heading web-delivery__map-caption"><span>{fase==='consulta'?(progresso.local?progresso.servidor:`${progresso.servidor} · tentativa ${progresso.tentativa} de ${progresso.totalTentativas}`):fase==='localizacao'?'Consultando localização de referência':fase==='validacao'?'Registros geográficos conferidos':'Fretes calculados'}</span>{conhecido&&<strong>{feitos}/{total}</strong>}</div>
  <div className="web-delivery__map-steps">
   {etapa(etapas[0])}{etapa(etapas[1])}
   {nomes.length>0&&<div className="web-delivery__map-names" ref={listaRef} role="log" aria-label="Bairros localizados" aria-live="polite">{nomes.map(nome=><div key={nome}><span aria-hidden="true">✓</span>{nome}</div>)}</div>}
   {encontrados>100&&<small>Até 100 bairros mais próximos serão apresentados para revisão.</small>}
   {etapa(etapas[2])}
  </div>
  {erro&&<InlineNotice tone="danger">{erro} Nenhum bairro foi cadastrado.</InlineNotice>}
 </div>;
}
function Mapeamento({modo,config,bairros,fechar,salvar,real=false,enderecoLoja,enderecoOperacao,origemLoja,revisaoOrigem,resolverOrigemReal,podeConfigurar}:{real?:boolean;enderecoLoja?:string;enderecoOperacao?:EnderecoLoja|null;origemLoja?:OrigemMapa|null;revisaoOrigem?:number;resolverOrigemReal?:(signal?:AbortSignal)=>Promise<OrigemPesquisa>;podeConfigurar?:boolean;modo:'mapear'|'reajustar';config:ConfigFrete;bairros:Bairro[];fechar:()=>void;salvar:(c:ConfigFrete,b:Bairro[],ids:string[],revOrigem?:number)=>void}){
 const [r,setR]=useState(String(config.raio).replace('.',',')),[b,setB]=useState(decimal(config.base)),[inc,setInc]=useState(String(config.incluidos).replace('.',',')),[ad,setAd]=useState(decimal(config.adicional)),[free,setFree]=useState(String(config.gratisAte)),[max,setMax]=useState(config.maximo===null?'':decimal(config.maximo)),[t0,setT0]=useState(String(config.tempoMin)),[t1,setT1]=useState(String(config.tempoMax)),[tm,setTm]=useState(String(config.minutosKm)),[resultado,setResultado]=useState<Bairro[]|null>(null),[ids,setIds]=useState<string[]>([]),[erro,setErro]=useState('');
 const c:ConfigFrete={raio:numero(r),base:centavos(b),incluidos:numero(inc),adicional:centavos(ad),gratisAte:numero(free),maximo:max===''?null:centavos(max),tempoMin:numero(t0),tempoMax:numero(t1),minutosKm:numero(tm)};
 const [origens,setOrigens]=useState<OrigemMapa[]>([]),[origem,setOrigem]=useState(''),[pesquisando,setPesquisando]=useState(false),[resultadoOrigem,setResultadoOrigem]=useState<number|undefined>(undefined);
 const [progresso,setProgresso]=useState<EstadoMapa|null>(null),[cancelando,setCancelando]=useState(false),[totalLocalizados,setTotalLocalizados]=useState<number|null>(null);
 const consultaMapa=useRef<AbortController|null>(null),mapaScroll=useRef<HTMLDivElement>(null);
 const telaMapa=progresso?'progresso':resultado!==null?'resultado':'formulario';
 useEffect(()=>{if(mapaScroll.current)mapaScroll.current.scrollTop=0;},[telaMapa]);
 useEffect(()=>()=>{consultaMapa.current?.abort();consultaMapa.current=null;},[]);
 const localizar=async()=>{if(pesquisando)return;setPesquisando(true);setErro('');try{const pontos=await localizarLoja(enderecoLoja??'');setOrigens(pontos);setOrigem('');if(!pontos.length)setErro('Não foi possível localizar o estabelecimento. Confira o endereço cadastrado.');}catch(e){setErro(e instanceof Error?e.message:'Mapa indisponível.');}finally{setPesquisando(false);}};
 const voltar=()=>{setTotalLocalizados(null);setResultado(null);setProgresso(null);setResultadoOrigem(undefined);setErro('');setIds([]);};
 const cancelarPesquisa=()=>{if(!consultaMapa.current)return;setCancelando(true);consultaMapa.current.abort();};
 const pesquisar=async()=>{
  if(consultaMapa.current||pesquisando)return;
  if(!validarConfig(c)){setErro('Revise as regras de cobertura, cobrança e previsão. O raio deve ser de até 30 km.');return;}
  setErro('');setTotalLocalizados(null);setResultado(null);setIds([]);setResultadoOrigem(undefined);
  if(real&&modo==='mapear'){
   const ctrl=new AbortController();consultaMapa.current=ctrl;setPesquisando(true);setCancelando(false);setProgresso({fase:'localizacao'});
   const atual=()=>consultaMapa.current===ctrl&&!ctrl.signal.aborted;
   try{
    if(!catalogoMunicipio(enderecoOperacao))throw Error('O catálogo geográfico local ainda não cobre esse município. Cadastre os bairros manualmente até a inclusão da cidade.');
    let ponto=origemLoja===undefined?(origem===''?null:origens[Number(origem)]):origemLoja,rev=revisaoOrigem;
    if(!ponto&&resolverOrigemReal){const r=await resolverOrigemReal(ctrl.signal);ponto=r.origemLoja;rev=r.revisaoOrigem;}
    if(!atual())return;
    if(!ponto)throw Error('Não foi possível utilizar o endereço da loja. Confira o cadastro.');
    const itens=await pesquisarBairrosCatalogo(c,ponto,bairros,enderecoOperacao,{signal:ctrl.signal,progresso:p=>{if(atual()){setProgresso(p);if(p.fase!=='consulta')setTotalLocalizados(p.encontrados);}}});
    if(!atual())return;setResultadoOrigem(rev);setResultado(itens);setIds(itens.filter(x=>!bairroAmbiguoCatalogo(enderecoOperacao,x.nome)).map(x=>x.id));setProgresso(null);
   }catch(e){if(atual())setErro(e instanceof Error?e.message:'Mapa indisponível.');}
   finally{if(consultaMapa.current===ctrl){consultaMapa.current=null;setPesquisando(false);setCancelando(false);if(ctrl.signal.aborted){setProgresso(null);setErro('');}}}
   return;
  }
  const itens=modo==='mapear'?mapearBairros(c,bairros):bairros.flatMap(x=>{const s=sugerirFrete(c,x.distancia);return s?[{...x,...s}]:[]});setResultado(itens);setIds(modo==='mapear'?itens.map(x=>x.id):[]);
 };
 const resultadoVisivel=resultado!==null;
 return <Modal open title={modo==='mapear'?'Mapeamento logístico':'Reajustar fretes'} className={'mb-modal--fixed-height web-delivery__frete-modal web-delivery__mapping-modal'+(modo==='mapear'?' web-delivery__mapping-wide':'')} onRequestClose={fechar} busy={pesquisando} footer={
  progresso?<>{pesquisando?<Button variant="secondary" disabled={cancelando} onClick={cancelarPesquisa}>{cancelando?'Cancelando…':'Cancelar pesquisa'}</Button>:<><Button variant="secondary" onClick={voltar}>Voltar</Button><Button onClick={pesquisar}>Pesquisar novamente</Button></>}</>:
  <><Button variant="secondary" disabled={pesquisando} onClick={resultadoVisivel?voltar:fechar}>{resultadoVisivel?'Voltar':'Cancelar'}</Button>{resultado!==null?<Button disabled={!ids.length} onClick={()=>salvar(c,resultado.filter(x=>ids.includes(x.id)),ids,resultadoOrigem)}>{modo==='mapear'?'Importar selecionados':'Aplicar reajuste'}</Button>:<Button disabled={pesquisando||modo==='mapear'&&origemLoja===null&&!enderecoLoja} onClick={pesquisar}>{modo==='mapear'?'Pesquisar bairros':'Conferir valores'}</Button>}</>}>
  <div className="web-delivery__form web-delivery__frete-scroll" ref={mapaScroll}>{progresso?<ProgressoMapeamento progresso={progresso} c={c} erro={erro} cancelando={cancelando}/>:resultado===null?<><SectionHeader>Área de atendimento</SectionHeader>{real&&modo==='mapear'&&<><small>Endereço cadastrado: {enderecoLoja||'Não informado'}</small>{origemLoja===undefined?<><Button variant="secondary" disabled={pesquisando} onClick={localizar}>{pesquisando?'Consultando…':'Localizar estabelecimento'}</Button>{origens.length>0&&<SelectField label="Confirme a localização" value={origem} options={[{value:'',label:'Selecione o endereço'},...origens.map((o,i)=>({value:String(i),label:o.label}))]} onChange={e=>setOrigem(e.target.value)}/>}</>:origemLoja===null&&!enderecoLoja?<InlineNotice>Cadastre o endereço da loja. {podeConfigurar?<Button variant="quiet" onClick={()=>{fechar();irParaWeb(CONFIGURACOES_DADOS);}}>Dados da loja</Button>:'Solicite ao responsável pela loja.'}</InlineNotice>:null}<small>Catálogo geográfico local (piloto). Dados © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors (ODbL)</a>.</small></>}<TextField label="Raio máximo (km)" value={r} inputMode="decimal" onChange={e=>setR(e.target.value)} hint={real?'Distância em linha reta a partir da loja.':'Distância de referência a partir da loja fictícia.'}/><SectionHeader>Valores de entrega</SectionHeader><div className="web-delivery__form-grid"><CampoMonetario label="Frete inicial (R$)" value={b} onValueChange={setB}/><TextField label="Distância incluída (km)" value={inc} onChange={e=>setInc(e.target.value)} inputMode="decimal"/><CampoMonetario label="Adicional por km (R$)" value={ad} onValueChange={setAd}/></div><small>{Number.isFinite(c.base)&&Number.isFinite(c.adicional)&&Number.isFinite(c.incluidos)?moeda(c.base)+' pelos primeiros '+inc+' km + '+moeda(c.adicional)+' por km adicional.':''}</small><SectionHeader>Previsão de entrega</SectionHeader><div className="web-delivery__form-grid"><TextField label="Tempo mínimo (min)" value={t0} onChange={e=>setT0(e.target.value)} inputMode="numeric"/><TextField label="Tempo máximo (min)" value={t1} onChange={e=>setT1(e.target.value)} inputMode="numeric"/></div><SecaoOpcional titulo="Configurações opcionais"><div className="web-delivery__form-grid"><TextField label="Frete grátis até (km)" value={free} onChange={e=>setFree(e.target.value)} inputMode="decimal"/><CampoMonetario label="Frete máximo (R$)" value={max} onValueChange={setMax} placeholder="Sem limite"/><TextField label="Minutos adicionais por km" value={tm} onChange={e=>setTm(e.target.value)} inputMode="decimal"/></div></SecaoOpcional>{validarConfig(c)&&<div className="web-delivery__examples" aria-label="Prévia dos valores de entrega"><strong>Prévia dos valores de entrega</strong><div className="web-delivery__examples-grid">{exemplosFrete(c).map(x=><div className="web-delivery__example" key={x.distancia}><div><small>{x.rotulo}</small><small>{x.distancia.toLocaleString('pt-BR',{maximumFractionDigits:6})} km</small></div><div><strong>{x.valor===0?'Grátis':moeda(x.valor)}</strong><small className="web-delivery__example-time"><Icon nome="clock"/>{x.tempoMin}–{x.tempoMax} min</small></div></div>)}</div></div>}{erro&&<InlineNotice tone="danger">{erro}</InlineNotice>}</>:<>{modo==='mapear'&&<div className="web-delivery__map-result" role="status"><span className="web-delivery__map-result-icon" aria-hidden="true"><Icon nome="check"/></span><div><strong>{(totalLocalizados??resultado.length)===1?'1 bairro foi localizado':(totalLocalizados??resultado.length)+' bairros foram localizados'}</strong><small>{resultado.length===0?'Nenhum bairro novo para importar.':(totalLocalizados??resultado.length)>resultado.length?resultado.length+' disponíveis nesta importação. Pesquise novamente após salvar para localizar os restantes.':'Revise os bairros antes de importar.'}</small></div></div>}<InlineNotice>{modo==='mapear'?(real?'Base local Mobbi: distâncias em linha reta até pontos de referência. Revise a cobertura e os nomes com múltiplas referências antes de importar. Bairros existentes não serão alterados.':'Pesquisa simulada, sem consulta a mapas. Bairros existentes não serão alterados.'):'Selecione quais bairros deseja reajustar. Pedidos já registrados não são modificados.'}</InlineNotice>{resultado.length===0?<small>Nenhum bairro novo encontrado neste raio.</small>:resultado.map(x=><div className="web-delivery__selection" key={x.id}><CheckboxField label={x.nome+' · '+x.distancia.toLocaleString('pt-BR')+' km'+(real&&modo==='mapear'&&bairroAmbiguoCatalogo(enderecoOperacao,x.nome)?' · conferir referência':'')} checked={ids.includes(x.id)} onChange={e=>setIds(old=>e.target.checked?[...old,x.id]:old.filter(id=>id!==x.id))}/><div>{modo==='reajustar'&&<small>{moeda(bairros.find(b=>b.id===x.id)!.valor)} → </small>}<strong>{moeda(x.valor)}</strong><small>{x.tempoMin}–{x.tempoMax} min</small></div></div>)}<small>{ids.length} selecionados</small></>}</div>
 </Modal>;
}
