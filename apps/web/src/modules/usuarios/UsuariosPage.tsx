import {carPersistidoAtivo} from '../financeiro/car-local.service';
import { MobbiAqua } from '@mobbi/ui';
import {cadastrosAtivos} from '../financeiro/cadastros.service';
import {financeiroAtivo} from '../financeiro/recebimentos.service';
import {deliveryAtivo} from '../delivery/delivery.service';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Button,IconButton,TextField,SelectField,StatusBadge,Modal,InlineNotice,ValidationSummary} from '@mobbi/ui';
import {PERFIS,STATUS,criarPrevia,filtrarUsuarios,ocupacao,validarNovoUsuario,podeGerenciarUsuarios,type UsuarioUx,type Perfil} from './usuarios.model.mjs';
import {consultarEquipe,alterarConvite,salvarPermissoesColaborador,alterarAcessoColaborador,salvarCadastroColaborador,revogarAcessoDefinitivo,type Equipe} from './usuarios.service';
import {PreferenciasOperacionaisModal} from './PreferenciasOperacionaisModal';
import {preferenciasAtivas} from './preferenciasOperacionais.service';
import {PreferenciasNotificacoesCampos,useRascunhoNotificacoes} from './PreferenciasNotificacoesCampos';
import {preferenciasNotificacoesAtivas,salvarPreferenciasNotificacoes} from '../notificacoes/preferenciasNotificacoes.service';
import {PermissoesModuloCampos} from './PermissoesModuloCampos';
import './usuarios.css';
const LIMITE_DEMO=5;
const TONS={ativo:'success',pendente:'warning',bloqueado:'danger',revogado:'neutral'} as const;
const opcoes=[{value:'todos',label:'Todos'},...Object.entries(STATUS).map(([value,label])=>({value,label}))];
const perfis=[{value:'personalizado',label:'Personalizado'},{value:'atendimento',label:'Atendimento'},{value:'cozinha',label:'Cozinha'}];
const inicial=()=>({nome:'',email:'',funcao:'',permissoes:[] as string[]});
const iniciais=(nome:string)=>nome.trim().split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0].toUpperCase()).join('')||'?';
export function UsuariosPage({papel,uid,nome,email,estabelecimentoId,nomeEstabelecimento}:{papel:string;uid:string;nome:string;email:string;estabelecimentoId:string;nomeEstabelecimento:string}){
  const autorizado=podeGerenciarUsuarios(papel);
  const [preferenciasAbertas,setPreferenciasAbertas]=useState(false);
  const [previa,setPrevia]=useState<UsuarioUx[]|null>(null);
  const [busca,setBusca]=useState('');const [filtro,setFiltro]=useState('todos');
  const [modal,setModal]=useState<'novo'|'editar'|null>(null);
  const [modo,setModo]=useState<'consulta'|'edicao'>('consulta');
  const [menu,setMenu]=useState<string|null>(null);
  const menuRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!menu)return;const fecharFora=(e:PointerEvent)=>{if(e.target instanceof Node&&!menuRef.current?.contains(e.target))setMenu(null);};const fecharEscape=(e:KeyboardEvent)=>{if(e.key==='Escape'){menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus();setMenu(null);}};document.addEventListener('pointerdown',fecharFora);document.addEventListener('keydown',fecharEscape);return()=>{document.removeEventListener('pointerdown',fecharFora);document.removeEventListener('keydown',fecharEscape);};},[menu]);
  const [selecionado,setSelecionado]=useState<string|null>(null);
  const [draft,setDraft]=useState(inicial);const [perfil,setPerfil]=useState<Perfil>('personalizado');
  const [etapa,setEtapa]=useState<1|2|3>(1);const [erro,setErro]=useState('');
  const [aviso,setAviso]=useState('');
  const [confirmar,setConfirmar]=useState<'bloquear'|'reativar'|'revogar'|null>(null);
  const habilitado=import.meta.env.VITE_MOBBI_USUARIOS_REAL_ATIVO==='1';
  const [equipe,setEquipe]=useState<Equipe|null>(null);const [carregando,setCarregando]=useState(false);const [erroConsulta,setErroConsulta]=useState('');const [ocupado,setOcupado]=useState(false);const trava=useRef(false);const revisao=useRef(0);
  async function carregar(forcar=true){const r=++revisao.current;setCarregando(true);setErroConsulta('');try{const nova=await consultarEquipe(estabelecimentoId,forcar);if(r===revisao.current)setEquipe(nova);}catch{if(r===revisao.current){setEquipe(null);setErroConsulta('Não foi possível consultar a equipe. Confira a integração e tente novamente.');}}finally{if(r===revisao.current)setCarregando(false);}}
  useEffect(()=>{if(!autorizado||!habilitado||previa!==null)return;void carregar(false);return()=>{++revisao.current;};},[autorizado,habilitado,estabelecimentoId,previa===null]);
  function fechar(forcar=false){if(trava.current&&!forcar)return;setModal(null);setModo('consulta');setMenu(null);setSelecionado(null);setConfirmar(null);setErro('');setDraft(inicial());}
  useEffect(()=>{
    if(!import.meta.env.DEV||!autorizado)return;
    const evento=(e:Event)=>{if(!(e instanceof CustomEvent)||trava.current)return;
      if(e.detail==='iniciar'){setPrevia(criarPrevia());setBusca('');setFiltro('todos');setAviso('');fechar();}
      if(e.detail==='encerrar'){setPrevia(null);setBusca('');setFiltro('todos');setAviso('');fechar();}
    };
    window.addEventListener('mobbi:usuarios-preview-v1',evento);
    return()=>window.removeEventListener('mobbi:usuarios-preview-v1',evento);
  },[autorizado]);
  const notifAtivas=preferenciasNotificacoesAtivas(estabelecimentoId);
  const alvoNotificacoes=modal==='editar'&&previa===null?equipe?.usuarios.find(u=>u.id===selecionado&&u.papel==='colaborador'&&u.gestaoWeb===true&&u.situacao==='ativo'):undefined;
  const notificacoes=useRascunhoNotificacoes(estabelecimentoId,alvoNotificacoes,autorizado&&notifAtivas);
  if(!autorizado)return <section className="web-usuarios"><h1>Usuários</h1><InlineNotice tone="danger">Somente o responsável principal pode acessar este módulo.</InlineNotice></section>;
  const simulando=import.meta.env.DEV&&previa!==null;
  const usuarios:UsuarioUx[]=simulando?previa!:equipe?.usuarios??[{id:uid,nome:nome||email,email,papel:'responsavel',funcao:'Responsável principal',situacao:'ativo',permissoes:[]}];
  const vagas=simulando?ocupacao(usuarios,LIMITE_DEMO):equipe?.pronto&&equipe.limite!==null?{usado:equipe.emails.length,limite:equipe.limite,livre:Math.max(0,equipe.limite-equipe.emails.length)}:null;
  const real=habilitado&&!simulando&&!!equipe?.pronto&&!carregando&&!erroConsulta;
  const lista=filtrarUsuarios(usuarios,busca,filtro);
  const atual=usuarios.find(u=>u.id===selecionado&&u.papel==='colaborador');
  const ativoGerenciavel=(u:UsuarioUx|undefined)=>!!u&&u.papel==='colaborador'&&['pendente','ativo','bloqueado'].includes(u.situacao);
  const podeEditarPermissoesUsuario=(u:UsuarioUx|undefined)=>ativoGerenciavel(u)&&(simulando||real&&import.meta.env.VITE_MOBBI_USUARIOS_PERMISSOES_ATIVAS==='1'&&u?.gestaoWeb===true);
  const podeEditarDadosUsuario=(u:UsuarioUx|undefined)=>ativoGerenciavel(u)&&(simulando||real&&import.meta.env.VITE_MOBBI_USUARIOS_CADASTRO_REVOGACAO_ATIVA==='1'&&u?.gestaoWeb===true);
  const podeRevogarDefinitivoUsuario=(u:UsuarioUx|undefined)=>!!u&&u.papel==='colaborador'&&['ativo','bloqueado'].includes(u.situacao)&&(simulando||real&&import.meta.env.VITE_MOBBI_USUARIOS_CADASTRO_REVOGACAO_ATIVA==='1'&&u.gestaoWeb===true);
  const podeExcluirUsuario=(u:UsuarioUx)=>u.papel==='colaborador'&&(simulando||real)&&(u.situacao==='pendente'||podeRevogarDefinitivoUsuario(u));
  const editarPermissoes=podeEditarPermissoesUsuario(atual);
  const gerenciarAcesso=real&&import.meta.env.VITE_MOBBI_USUARIOS_GESTAO_ACESSO_ATIVA==='1'&&atual?.gestaoWeb===true&&['ativo','bloqueado'].includes(atual.situacao);
  const editarDados=podeEditarDadosUsuario(atual);
  const revogarDefinitivo=podeRevogarDefinitivoUsuario(atual);
  const somenteConsulta=modal==='editar'&&modo==='consulta';
  const editarNotificacoes=!!alvoNotificacoes&&real&&notifAtivas;
  const podeEditar=editarDados||editarPermissoes||editarNotificacoes;
  const somenteLeituraDados=modal==='editar'&&(somenteConsulta||!editarDados);
  const somenteLeituraPermissoes=modal==='editar'&&(somenteConsulta||!editarPermissoes);
  const alvoEdicaoLista=(u:UsuarioUx)=>podeEditarDadosUsuario(u)||podeEditarPermissoesUsuario(u)||(real&&notifAtivas&&u.situacao==='ativo'&&u.papel==='colaborador'&&u.gestaoWeb===true);
  function restaurar(){notificacoes.restaurar();if(atual)setDraft({nome:atual.nome,email:atual.email,funcao:atual.funcao,permissoes:[...atual.permissoes]});setPerfil('personalizado');setErro('');}
  function iniciarEdicao(){if(!podeEditar||ocupado)return;restaurar();setModo('edicao');setEtapa(1);setMenu(null);}
  function cancelarEdicao(){if(trava.current)return;restaurar();setModo('consulta');setEtapa(1);setMenu(null);}
  function confirmarAcao(acao:'bloquear'|'reativar'|'revogar'){setMenu(null);setErro('');setConfirmar(acao);}
  function novo(){if((!simulando&&!real)||!vagas?.livre||ocupado)return;setMenu(null);setDraft(inicial());setPerfil('personalizado');setEtapa(1);setErro('');setModal('novo');}
  function editar(u:UsuarioUx,acao:'consulta'|'edicao'|'revogar'='consulta'){
    if((!simulando&&!real)||u.papel!=='colaborador'||ocupado)return;
    if(acao==='edicao'&&!alvoEdicaoLista(u)||acao==='revogar'&&!podeExcluirUsuario(u))return;
    setSelecionado(u.id);setDraft({nome:u.nome,email:u.email,funcao:u.funcao,permissoes:[...u.permissoes]});setPerfil('personalizado');setEtapa(1);setErro('');setModo(acao==='revogar'?'consulta':acao);setConfirmar(acao==='revogar'?'revogar':null);setMenu(null);setModal('editar');
  }
  function validar(){if(modal==='novo')return validarNovoUsuario(usuarios.filter(u=>u.situacao!=='revogado'||u.revogacaoDefinitiva===true),draft,simulando?LIMITE_DEMO:vagas?.limite??0);return draft.nome.trim().length<2||draft.nome.trim().length>80?'Informe um nome de 2 a 80 caracteres.':draft.funcao.trim().length>60?'Informe uma função de até 60 caracteres.':'';}
  function avancar(e:FormEvent){e.preventDefault();if((!simulando&&!real)||!modal||ocupado||(!simulando&&modal!=='novo'&&!editarPermissoes))return;const erroDados=validar();setErro(erroDados);if(!erroDados)setEtapa(2);}
  async function salvar(){if((!simulando&&!real)||!modal||trava.current||somenteConsulta)return;
    const dados={...draft,nome:draft.nome.trim(),email:draft.email.trim().toLowerCase(),funcao:draft.funcao.trim()};
    const mudouDados=!!atual&&(dados.nome!==atual.nome||dados.funcao!==atual.funcao);
    const mudouPermissoes=!!atual&&(dados.permissoes.length!==atual.permissoes.length||dados.permissoes.some(p=>!atual.permissoes.includes(p)));
    if(modal==='editar'&&(!atual||!podeEditar||(mudouDados&&!editarDados)||(mudouPermissoes&&!editarPermissoes)))return;
    const e=modal==='novo'||mudouDados?validar():'';if(e){setErro(e);setEtapa(1);return;}
    if(modal==='editar'&&!mudouDados&&!mudouPermissoes&&!notificacoes.mudou){cancelarEdicao();return;}
    if(!simulando){
      if(modal==='editar'&&atual){
        trava.current=true;setOcupado(true);setErro('');let cadastroSalvo=false,permissoesSalvas=false;
        try{
          // As Rules homologadas autorizam dois tipos de escrita distintos. Não mesclar os campos no convite.
          if(mudouDados){
            await salvarCadastroColaborador({id:estabelecimentoId,alvoUid:atual.id,email:atual.email,nome:dados.nome,funcao:dados.funcao});
            cadastroSalvo=true;
            // Atualiza a base da edição para que nova tentativa não repita o cadastro já confirmado.
            setEquipe(old=>old?{...old,usuarios:old.usuarios.map(u=>u.id===atual.id?{...u,nome:dados.nome,funcao:dados.funcao}:u)}:old);
          }
          if(mudouPermissoes){await salvarPermissoesColaborador({id:estabelecimentoId,uid,email:atual.email,permissoes:dados.permissoes});permissoesSalvas=true;setEquipe(old=>old?{...old,usuarios:old.usuarios.map(u=>u.id===atual.id?{...u,permissoes:dados.permissoes}:u)}:old);}
          if(notificacoes.mudou&&notificacoes.draft&&editarNotificacoes)await salvarPreferenciasNotificacoes(estabelecimentoId,atual.id,uid,notificacoes.draft);
          setAviso('Alterações salvas.');fechar(true);await carregar();
        }catch{
          if(notificacoes.mudou&&(!mudouDados||cadastroSalvo)&&(!mudouPermissoes||permissoesSalvas)){setEtapa(3);setErro('Não foi possível salvar as notificações. As alterações cadastrais e de permissões já confirmadas foram preservadas. Tente novamente.');}
          else if(cadastroSalvo){setEtapa(2);setErro('Dados cadastrais salvos. Não foi possível salvar as permissões. Tente novamente ou cancele apenas as alterações pendentes.');}
          else {setEtapa(mudouDados?1:2);setErro('Não foi possível salvar as alterações. Tente novamente ou atualize a equipe.');}
        }finally{trava.current=false;setOcupado(false);}return;
      }
      if(modal!=='novo')return;
      trava.current=true;setOcupado(true);setErro('');
      try{await alterarConvite({id:estabelecimentoId,uid,nomeEstabelecimento,...dados,operacao:'autorizar',reautorizar:usuarios.some(u=>u.email===dados.email&&u.situacao==='revogado'&&!u.revogacaoDefinitiva)});setAviso('Primeiro acesso autorizado. As permissões operacionais ainda não estão ativas.');fechar(true);await carregar();}
      catch{setErro('Não foi possível autorizar. O e-mail pode já estar vinculado ou a vaga pode ter sido ocupada. Atualize a equipe antes de tentar novamente.');}
      finally{trava.current=false;setOcupado(false);}return;
    }
    if(modal==='novo')setPrevia(old=>{if(!old)return old;const anterior=old.find(u=>u.email===dados.email&&u.situacao==='revogado'&&!u.revogacaoDefinitiva);return anterior?old.map(u=>u.id===anterior.id?{...u,...dados,situacao:'pendente'}:u):[...old,{...dados,id:`demo-${crypto.randomUUID()}`,papel:'colaborador',situacao:'pendente'}];});
    else if(atual)setPrevia(old=>old?.map(u=>u.id===atual.id?{...u,...(mudouDados?{nome:dados.nome,funcao:dados.funcao}:{}),...(mudouPermissoes?{permissoes:dados.permissoes}:{})}:u)??null);
    setAviso(modal==='novo'?'Primeiro acesso solicitado na prévia.':'Alterações salvas na prévia.');fechar();
  }
  async function alterarSituacao(){if((!simulando&&!real)||!atual||!confirmar||trava.current)return;
    if(!simulando){if(confirmar!=='revogar'){if(!gerenciarAcesso||atual.situacao!==(confirmar==='bloquear'?'ativo':'bloqueado'))return;trava.current=true;setOcupado(true);setErro('');try{await alterarAcessoColaborador({id:estabelecimentoId,uid,alvoUid:atual.id,email:atual.email,ativo:confirmar==='reativar'});setAviso(confirmar==='reativar'?'Acesso reativado. O funcionário pode entrar novamente.':'Acesso bloqueado. A vaga permanece reservada.');fechar(true);await carregar();}catch{setErro('Não foi possível alterar o acesso. Atualize a equipe e tente novamente.');}finally{trava.current=false;setOcupado(false);}return;}if(atual.situacao!=='pendente'&&(!revogarDefinitivo||!['ativo','bloqueado'].includes(atual.situacao)))return;trava.current=true;setOcupado(true);setErro('');try{if(atual.situacao!=='pendente')await revogarAcessoDefinitivo({id:estabelecimentoId,uid,alvoUid:atual.id,email:atual.email});else await alterarConvite({id:estabelecimentoId,uid,nomeEstabelecimento,email:atual.email,nome:atual.nome,funcao:atual.funcao,permissoes:atual.permissoes,operacao:'revogar'});setAviso('Acesso revogado. Vaga liberada.');fechar(true);await carregar();}catch{setErro('Não foi possível revogar. O vínculo pode ter mudado. Atualize a equipe.');}finally{trava.current=false;setOcupado(false);}return;}
    const situacao=confirmar==='bloquear'?'bloqueado':confirmar==='reativar'?'ativo':'revogado';
    setPrevia(old=>old?.map(u=>u.id===atual.id?{...u,situacao,revogacaoDefinitiva:situacao==='revogado'&&u.situacao!=='pendente'}:u)??null);setAviso('Situação atualizada na prévia.');fechar();
  }
  return <section className="web-usuarios">
    <header className="web-usuarios__header"><div><h1>Usuários</h1><p>Gerencie a equipe e as permissões de acesso do estabelecimento.</p></div><Button onClick={novo} disabled={(!simulando&&!real)||!vagas?.livre||ocupado}>+ Novo usuário</Button></header>
    {simulando?<div className="web-usuarios__preview"><span>Prévia de interface · dados fictícios</span><Button variant="quiet" disabled={ocupado} onClick={()=>{setPrevia(null);setBusca('');setFiltro('todos');setAviso('');fechar();}}>Sair da prévia</Button></div>:!habilitado?<InlineNotice>Cadastro, permissões e consulta da equipe serão habilitados após a integração segura com o Core. Nesta etapa, apenas seu próprio vínculo é exibido.</InlineNotice>:<><Button variant="quiet" className="web-usuarios__refresh-mobile" loading={carregando} disabled={carregando||ocupado||!!modal} onClick={()=>void carregar()}>Atualizar equipe</Button>{erroConsulta?<ValidationSummary>{erroConsulta}</ValidationSummary>:!equipe?.pronto?<InlineNotice>O Core precisa preparar a gestão da equipe antes de autorizar colaboradores.</InlineNotice>:<InlineNotice>Primeiro acesso disponível. Permissões operacionais serão habilitadas após homologação da próxima etapa.</InlineNotice>}</>}
    <section className="web-usuarios__capacidade" aria-label="Limite de colaboradores"><div><span className="web-usuarios__eyebrow">Equipe</span><h2>Colaboradores</h2><p>{vagas?'Responsável principal não utiliza vaga de colaborador.':'Limite contratado: indisponível no momento.'}</p></div><div className="web-usuarios__vagas">{vagas?<><strong>{vagas.usado} <small>de {vagas.limite} vagas</small></strong><div className="web-usuarios__meter" role="progressbar" aria-label="Vagas utilizadas" aria-valuenow={Math.min(vagas.usado,vagas.limite)} aria-valuemin={0} aria-valuemax={vagas.limite}><span style={{width:`${vagas.limite===0?0:Math.min(100,vagas.usado/vagas.limite*100)}%`}}/></div><span>{vagas.livre===0?'Limite atingido':`${vagas.livre} ${vagas.livre===1?'vaga disponível':'vagas disponíveis'}`}</span></>:<span>Não consultado</span>}</div></section>
    <section className="web-usuarios__lista"><div className="web-usuarios__toolbar"><div><span className="web-usuarios__eyebrow">Acessos</span><h2>Equipe do estabelecimento</h2></div><div className={`web-usuarios__filters${!simulando&&habilitado?' web-usuarios__filters--refresh':''}`}><TextField label="Buscar" placeholder="Nome, e-mail ou função" type="search" value={busca} onChange={e=>setBusca(e.currentTarget.value)} maxLength={120}/><SelectField label="Situação" value={filtro} onChange={e=>setFiltro(e.currentTarget.value)} options={opcoes}/>{!simulando&&habilitado&&<Button variant="secondary" className="web-usuarios__refresh-desktop" loading={carregando} disabled={carregando||ocupado||!!modal} onClick={()=>void carregar()}>Atualizar equipe</Button>}</div></div>
    <MobbiAqua ativo={carregando&&!simulando} duracaoMinimaMs={500} interromper={!!erroConsulta||simulando}/>{aviso&&<p className="web-usuarios__aviso" role="status">{aviso}</p>}
    <div className="web-usuarios__table-head" aria-hidden="true"><span>Usuário</span><span>Função</span><span>Situação</span><span>Acesso</span></div>
    <div className="web-usuarios__rows">{lista.map(u=><article className="web-usuarios__row" key={u.id}><div className="web-usuarios__identity"><span className="web-usuarios__avatar" aria-hidden="true">{iniciais(u.nome)}</span><div><strong>{u.nome}</strong><small>{u.email}</small></div></div><span className="web-usuarios__funcao">{u.funcao||'Colaborador'}</span><div className="web-usuarios__status"><StatusBadge tone={TONS[u.situacao]}>{STATUS[u.situacao]}</StatusBadge></div><div className="web-usuarios__action">{u.papel==='responsavel'?((preferenciasAtivas()||notifAtivas)&&!simulando&&u.id===uid?<Button variant="secondary" disabled={ocupado||!!modal} onClick={()=>setPreferenciasAbertas(true)}>Gerenciar</Button>:<span className="web-usuarios__principal">Administrador</span>):<>{(alvoEdicaoLista(u)||podeExcluirUsuario(u))&&<div className="web-usuarios__menu" ref={menu===u.id?menuRef:undefined}>
          <IconButton label={`Ações do usuário: ${u.nome}`} aria-expanded={menu===u.id} disabled={ocupado} onClick={()=>setMenu(v=>v===u.id?null:u.id)}><svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></IconButton>
          {menu===u.id&&<div className="web-usuarios__menu-panel" role="group" aria-label="Ações do usuário">
            {alvoEdicaoLista(u)&&<button type="button" onClick={()=>editar(u,'edicao')}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m16.9 4.6 2.5 2.5M4 20l4.4-.9L19 7.5a1.8 1.8 0 0 0-2.5-2.5L5 16.7 4 20Z"/></svg>Editar</button>}
            {podeExcluirUsuario(u)&&<button type="button" className="web-usuarios__menu-danger" onClick={()=>editar(u,'revogar')}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>Excluir</button>}
          </div>}
        </div>}<Button variant="secondary" disabled={(!simulando&&!real)||ocupado} onClick={()=>editar(u)}>Gerenciar</Button></>}</div></article>)}</div>
    {!carregando&&!lista.length&&<div className="web-usuarios__empty"><strong>Nenhum usuário encontrado</strong><p>Tente outro nome ou situação.</p><Button variant="quiet" onClick={()=>{setBusca('');setFiltro('todos');}}>Limpar filtros</Button></div>}
    <p className="web-usuarios__count" role="status">{lista.length} {lista.length===1?'usuário exibido':'usuários exibidos'}</p></section>
    {preferenciasAbertas&&!simulando&&(preferenciasAtivas()||notifAtivas)&&<PreferenciasOperacionaisModal id={estabelecimentoId} uid={uid} nome={nome||email} email={email} onClose={()=>setPreferenciasAbertas(false)}/>}
    {(simulando||habilitado)&&modal&&<Modal open className="mb-modal--fixed-height" busy={ocupado} title={modal==='novo'?'Novo usuário':'Gerenciar usuário'} onRequestClose={()=>{if(trava.current)return;if(menu){setMenu(null);return;}if(modal==='editar'&&modo!=='consulta'&&!confirmar)cancelarEdicao();else fechar();}}
      footer={confirmar?<><Button variant="secondary" disabled={ocupado} onClick={()=>{setConfirmar(null);setErro('');}}>Voltar</Button><Button variant={confirmar==='reativar'?'primary':'danger'} loading={ocupado} onClick={()=>void alterarSituacao()}>Confirmar</Button></>:modal==='novo'?<><Button variant="secondary" disabled={ocupado} onClick={etapa===2?()=>{setEtapa(1);setErro('');}:()=>fechar()}>{etapa===2?'Voltar':'Fechar'}</Button>{etapa===1?<Button type="submit" form="usuarios-dados">Continuar</Button>:<Button loading={ocupado} onClick={()=>void salvar()}>Liberar primeiro acesso</Button>}</>:somenteConsulta?<>
        {podeEditar&&<Button onClick={iniciarEdicao}>Editar</Button>}
        <Button variant="secondary" onClick={()=>fechar()}>Fechar</Button></>:<><Button variant="secondary" disabled={ocupado} onClick={cancelarEdicao}>Cancelar</Button><Button loading={ocupado} onClick={()=>void salvar()}>Salvar alterações</Button></>}>
      {confirmar?<div className="web-usuarios__modal-body"><div className="web-usuarios__modal-conteudo" key="confirmar"><h3>{confirmar==='bloquear'?'Bloquear acesso':confirmar==='reativar'?'Reativar acesso':atual?.situacao==='pendente'?'Revogar primeiro acesso':'Revogar acesso definitivo'}</h3><p>{atual?.nome} · {atual?.email}</p><InlineNotice>{simulando?'Esta ação é simulada. ':''}{confirmar==='revogar'?(atual?.situacao==='pendente'?'O convite não poderá ser ativado enquanto revogado. ':'O funcionário perderá o acesso definitivamente. O e-mail não poderá ser reautorizado por este fluxo. O histórico será preservado. '):confirmar==='bloquear'?'O funcionário perderá acesso ao sistema. ':'O funcionário poderá entrar novamente. '}{confirmar==='revogar'?'A vaga será liberada.':'A vaga permanece reservada.'}</InlineNotice>{erro&&<ValidationSummary>{erro}</ValidationSummary>}</div></div>:<div className="web-usuarios__modal-body">
      <div className={`web-usuarios__steps${modal==='editar'&&editarNotificacoes?' web-usuarios__steps--tres':''}`}>{modal==='novo'?<><span data-active={etapa===1}>1. Dados cadastrais</span><span data-active={etapa===2}>2. Permissões</span></>:<>{(editarNotificacoes?[1,2,3] as const:[1,2] as const).map(n=><button key={n} type="button" data-active={etapa===n} aria-current={etapa===n?'page':undefined} disabled={ocupado} onClick={()=>{setMenu(null);setEtapa(n);}}>{n===1?'Dados cadastrais':n===2?'Permissões':'Notificações'}</button>)}</>}</div><div className="web-usuarios__modal-conteudo" key={etapa}>{erro&&<ValidationSummary>{erro}</ValidationSummary>}
      {etapa===3&&atual?<PreferenciasNotificacoesCampos acessoFinanceiro={financeiroAtivo(estabelecimentoId)&&(somenteConsulta?atual.permissoes:draft.permissoes).includes('financeiro.consultar')} acessoDelivery={deliveryAtivo(estabelecimentoId)&&(somenteConsulta?atual.permissoes:draft.permissoes).includes('delivery.acessar')} papel={atual.papel} acesso={(somenteConsulta?atual.permissoes:draft.permissoes).includes('pedidos.consultar')} draft={notificacoes.draft} erro={notificacoes.erro} disabled={somenteConsulta||ocupado||!editarNotificacoes} onChange={notificacoes.alterar}/>:etapa===1?(somenteLeituraDados&&atual?<><dl className="web-usuarios__read"><div><dt>Nome</dt><dd>{atual.nome}</dd></div><div><dt>E-mail</dt><dd>{atual.email}</dd></div><div><dt>Função</dt><dd>{atual.funcao||'—'}</dd></div><div><dt>Situação</dt><dd className="web-usuarios__status-actions"><StatusBadge tone={TONS[atual.situacao]}>{STATUS[atual.situacao]}</StatusBadge>{somenteConsulta&&(simulando||gerenciarAcesso)&&atual.situacao==='ativo'&&<Button variant="danger" className="web-usuarios__block-access" disabled={ocupado} onClick={()=>confirmarAcao('bloquear')}>Bloquear acesso</Button>}{somenteConsulta&&(simulando||gerenciarAcesso)&&atual.situacao==='bloqueado'&&<Button variant="secondary" disabled={ocupado} onClick={()=>confirmarAcao('reativar')}>Reativar acesso</Button>}</dd></div></dl>{atual.revogacaoDefinitiva&&<InlineNotice>Acesso encerrado definitivamente. Histórico preservado.</InlineNotice>}</>:<form id="usuarios-dados" onSubmit={modal==='novo'?avancar:e=>{e.preventDefault();void salvar();}} className="web-usuarios__form"><TextField label="Nome" value={draft.nome} required maxLength={80} disabled={ocupado} onChange={e=>{const value=e.currentTarget.value;setDraft(d=>({...d,nome:value}));}}/>{modal==='novo'?<TextField label="E-mail" type="email" value={draft.email} required maxLength={160} onChange={e=>{const value=e.currentTarget.value;setDraft(d=>({...d,email:value}));}}/>:<dl className="web-usuarios__read"><div><dt>E-mail de acesso</dt><dd>{draft.email}</dd></div></dl>}<TextField label="Função" value={draft.funcao} maxLength={60} placeholder="Ex.: Atendimento" disabled={ocupado} onChange={e=>{const value=e.currentTarget.value;setDraft(d=>({...d,funcao:value}));}}/>{modal==='novo'&&<p className="web-usuarios__hint">O funcionário informará este e-mail em Primeiro acesso e escolherá sua própria senha. Nenhum e-mail será enviado.</p>}</form>):<>{!somenteLeituraPermissoes&&<SelectField disabled={ocupado} label="Perfil de referência" value={perfil} options={perfis} onChange={e=>{const p=e.currentTarget.value as Perfil;setPerfil(p);if(p!=='personalizado')setDraft(d=>({...d,permissoes:[...PERFIS[p]]}));}}/>}<PermissoesModuloCampos carManualHabilitado={carPersistidoAtivo(estabelecimentoId)} cadastrosHabilitados={cadastrosAtivos(estabelecimentoId)} financeiroHabilitado={financeiroAtivo(estabelecimentoId)} permissoes={somenteLeituraPermissoes?atual?.permissoes??[]:draft.permissoes} somenteLeitura={somenteLeituraPermissoes} ocupado={ocupado} onChange={alterar=>{setPerfil('personalizado');setDraft(d=>({...d,permissoes:alterar(d.permissoes)}));}}/></>}
      </div></div>}
    </Modal>}
  </section>;
}
