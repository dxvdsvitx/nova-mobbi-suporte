import { MobbiAqua } from '@mobbi/ui';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button, ConfirmDialog, ContinueEditingButton, IconButton, InlineNotice, Modal, SectionHeader, SelectField, TabNav, TextAreaField, TextField, UnsavedChangesDialog, ValidationSummary, useToast } from '@mobbi/ui';
import { FormarPrecoModal } from './FormarPrecoModal';
import type { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { getWebFirebaseApp } from '../../services/firebase-auth';
import {
  CARDAPIO_HOME, CARDAPIO_NOVO, CARDAPIO_CATEGORIAS, CARDAPIO_PAGINA, CARDAPIO_INICIO,
  cadastroVazio, modalidadeDoItem, statusDisponibilidade, exibirPreco, precoParaCampo, mascaraMoeda, variacoesParaEdicao, itensVariacaoParaEdicao, limparRegrasVariacoes, validarPerguntas, rotaDetalheItem, validarItem, type ItemDraft, type ModalidadeItem, type PerguntaDraft, type VariacaoDraft, type ItemInternoDraft,
} from './cardapio.model.mjs';
import { irParaWeb, instalarGuardaWeb } from './web-routes.mjs';
import { criarCategoria, editarCategoria, excluirCategoria, exclusaoCategoriasConfigurada, listarCategorias, listarItens, consultarItem, salvarItem,
  resolverGruposDoItem, listarGrupos, type Categoria, type Item, type FiltrosItens } from './cardapio.service';
import { EditorComplementos } from './EditorComplementos';
import { VariacoesItem } from './VariacoesItem';
import { ImagemUrlField } from './ImagemUrlField';
import { PreviaCardapioModal } from './PreviaCardapioModal';
import { prepararPreviaRascunho } from './previaCardapio.model.mjs';
import { CardapioAcoesItem } from './CardapioAcoesItem';
import { useViradaDisponibilidade } from './useViradaDisponibilidade';
import { chaveRascunhoCardapio, codificarRascunhoCardapio, lerRascunhoCardapio } from './rascunhoCardapio.mjs';
import './cardapio.css';

const ABAS = [{href:CARDAPIO_HOME,label:'Itens'},{href:CARDAPIO_CATEGORIAS,label:'Categorias'}];
function mensagemErro(err:unknown) {
  const code=typeof err==='object' && err!==null && 'code' in err ? String(err.code):'';
  if (code==='permission-denied') return 'Acesso ao Cardápio não confirmado. Seu rascunho permanece nesta aba.';
  if (code==='failed-precondition') return 'A consulta requer um índice do Firestore. Revise os índices propostos da Etapa 3.1.';
  if (code==='unavailable') return 'Sem conexão com o servidor. Verifique a rede e tente novamente.';
  return err instanceof Error && !code ? err.message : 'Não foi possível concluir a operação. Tente novamente.';
}
function Cabecalho({titulo,descricao,acao}:{titulo:string;descricao:string;acao?:ReactNode}) {
  return <header className="web-card__header"><div><h1>{titulo}</h1><p>{descricao}</p></div>{acao && <div className="web-card__header-actions">{acao}</div>}</header>;
}
function Abas({ativa}:{ativa:string}) {return <TabNav items={ABAS} activeHref={ativa} onNavigate={irParaWeb} ariaLabel="Abas do Cardápio"/>;}

function MiniaturaItem({url}:{url:string}) {
  const [falhou,setFalhou]=useState(false);
  useEffect(()=>setFalhou(false),[url]);
  return <div className="web-card__item-thumb" aria-hidden="true">{url && !falhou?
    <img className="mobbi-image-cover" src={url} alt="" loading="lazy" onError={()=>setFalhou(true)}/>:
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 5-5 4 4 3-3 4 4"/></svg>}</div>;
}

export function ListaCardapio({estabelecimentoId,podeExcluir}:{estabelecimentoId:string;podeExcluir:boolean}) {
  const toast=useToast();
  const [categorias,setCategorias]=useState<Categoria[]>([]);
  const [limiteCategorias,setLimiteCategorias]=useState(false);
  const [textoBusca,setTextoBusca]=useState('');
  const [filtros,setFiltros]=useState<FiltrosItens>({busca:'',tipo:'',categoriaId:''});
  const [tipo,setTipo]=useState(''); const [categoriaId,setCategoriaId]=useState('');
  const [filtrosAbertos,setFiltrosAbertos]=useState(false);
  const idPainelFiltros=useId();
  const filtrosAtivos=Number(Boolean(filtros.tipo))+Number(Boolean(filtros.categoriaId));
  const [itens,setItens]=useState<Item[]>([]);
  const [page,setPage]=useState(1); const [temProxima,setTemProxima]=useState(false);
  const [carregando,setCarregando]=useState(true);const [erro,setErro]=useState('');
  const cursores=useRef(new Map<number,QueryDocumentSnapshot<DocumentData>>());
  useEffect(()=>{
    let live=true;
    void listarCategorias(estabelecimentoId).then(r=>{if(live){setCategorias(r.categorias);setLimiteCategorias(r.limiteAtingido);}})
      .catch(e=>{if(live) toast.error(mensagemErro(e));});
    return ()=>{live=false;};
  },[estabelecimentoId,toast]);
  useEffect(()=>{
    let live=true;
    const cursor=page>1?cursores.current.get(page):undefined;
    if (page>1 && !cursor) {setPage(1);return;}
    setCarregando(true);setErro('');
    void listarItens(estabelecimentoId,filtros,cursor).then(r=>{
      if(!live)return;
      setItens(r.itens);setTemProxima(Boolean(r.proximo));
      if(r.proximo)cursores.current.set(page+1,r.proximo);
    }).catch(e=>{if(live){setItens([]);setTemProxima(false);setErro(mensagemErro(e));}})
      .finally(()=>{if(live)setCarregando(false);});
    return ()=>{live=false;};
  },[estabelecimentoId,filtros,page]);
  function aplicarFiltros(){
    cursores.current.clear(); setPage(1);
    setFiltros({busca:textoBusca.trim().slice(0,120),tipo,categoriaId});
    setFiltrosAbertos(false);
  }
  function buscar(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); aplicarFiltros();
  }
  function limparFiltros(){
    setTipo('');setCategoriaId('');cursores.current.clear();setPage(1);
    // Limpar os filtros avançados não apaga a pesquisa do usuário.
    setFiltros(atuais=>({...atuais,tipo:'',categoriaId:''}));
  }
  const nomes=new Map(categorias.map(c=>[c.id,c.nome]));
  const agora=useViradaDisponibilidade(itens.map(item=>item.disponibilidade));
  return <div className="web-card">
    <Cabecalho titulo="Cardápio" descricao="Cadastre e organize os itens de venda do estabelecimento."
      acao={<Button onClick={()=>irParaWeb(CARDAPIO_NOVO)}>+ Novo item</Button>}/>
    <Abas ativa={CARDAPIO_HOME}/>
    <section className="web-card__panel">
      <SectionHeader>Itens do cardápio</SectionHeader>
      <form className="web-card__filters" role="search" onSubmit={buscar}>
        <div className="web-card__filter-bar">
          <div className="web-card__search"><TextField label="Buscar pelo início do nome" type="search" enterKeyHint="search"
            value={textoBusca} maxLength={120} onChange={e=>setTextoBusca(e.target.value)} placeholder="Ex.: Pizza, Coca-Cola"
            trailing={<IconButton className="web-card__search-submit" type="submit" label="Buscar itens" title="Buscar itens">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>
              </svg>
            </IconButton>}/></div>
          <Button className="web-card__filter-toggle" variant="quiet" type="button"
            aria-expanded={filtrosAbertos} aria-controls={idPainelFiltros}
            onClick={()=>setFiltrosAbertos(aberto=>!aberto)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M7 12h10M10 17h4"/>
            </svg>
            Filtros{filtrosAtivos>0?<span className="web-card__filter-count">{filtrosAtivos}</span>:null}
          </Button>
        </div>
        <div id={idPainelFiltros} className="web-card__filter-panel" data-mobile-open={filtrosAbertos}>
          <SelectField label="Tipo" value={tipo} onChange={e=>setTipo(e.target.value)} options={[
            {value:'',label:'Todos'},{value:'menu',label:'Item Menu'},{value:'produto',label:'Item Produto'}]}/>
          <SelectField label="Categoria" value={categoriaId} onChange={e=>setCategoriaId(e.target.value)}
            options={[{value:'',label:'Todas'},...categorias.map(c=>({value:c.id,label:c.nome}))]}/>
          <div className="web-card__filter-actions">
            <Button className="web-card__filter-clear" type="button" variant="secondary" onClick={limparFiltros}>Limpar filtros</Button>
            <Button className="web-card__filter-apply" type="submit" variant="secondary">
              <span className="web-card__filter-label--desktop">Filtrar</span>
              <span className="web-card__filter-label--mobile">Aplicar filtros</span>
            </Button>
          </div>
        </div>
      </form>
      {limiteCategorias && <InlineNotice>Existem mais de 200 categorias. Esta primeira versão mostra as 200 primeiras; a paginação ampliada será tratada futuramente.</InlineNotice>}
      {erro && <ValidationSummary>{erro}</ValidationSummary>}
      <MobbiAqua ativo={carregando} duracaoMinimaMs={500} interromper={!!erro}/>
      {carregando ? null
        : !erro && itens.length===0 ? <div className="web-card__empty"><strong>Nenhum item encontrado.</strong>
          <p>{filtros.busca || filtros.tipo || filtros.categoriaId ? 'Ajuste os filtros ou cadastre um novo item.' : 'Use “Novo item” para iniciar o seu Cardápio.'}</p></div>
        : !erro && <div className="web-card__item-list" role="list" aria-label="Itens do Cardápio">
          {itens.map(item=>{
            const variacoes=item.variacoes?.length||0;
            const complementos=item.perguntas?.length||0;
            const preco=variacoes>0?Math.min(...item.variacoes!.map(v=>v.precoCentavos)):item.precoCentavos;
            const href=rotaDetalheItem(item.id);
            return <article className="web-card__item-row" role="listitem" key={item.id}>
              <a className="web-card__item-link" href={href} aria-label={`Ver detalhes de ${item.nome}`}
                onClick={event=>{if(event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){event.preventDefault();irParaWeb(href);}}}>
                <MiniaturaItem url={item.imagemUrl}/>
                <div className="web-card__item-content"><div className="web-card__title-with-status"><h3>{item.nome}</h3><span className={`web-card__availability-label${statusDisponibilidade(item.disponibilidade,{tipo:'item'},agora).proprio?' web-card__availability-label--active':''}`}>{statusDisponibilidade(item.disponibilidade,{tipo:'item'},agora).proprio?'Ativo':'Desativado'}</span></div>
                  {item.descricao && <p>{item.descricao}</p>}
                  <span className="web-card__item-meta"><span className="web-card__item-meta-pill">{item.tipo==='menu'?'Item Menu':'Item Produto'}</span><span className="web-card__item-meta-pill web-card__item-meta-pill--category">{nomes.get(item.categoriaId)||(item.categoriaId?'Categoria não carregada':'Sem categoria')}</span>
                    {variacoes>0 && <span className="web-card__item-meta-pill">{variacoes} {variacoes===1?'variação':'variações'}</span>}
                    {complementos>0 && <span className="web-card__item-meta-pill">{complementos} {complementos===1?'complemento':'complementos'}</span>}
                  </span>
                  <span className="web-card__item-mobile-identity"><span className={`web-card__availability-label${statusDisponibilidade(item.disponibilidade,{tipo:'item'},agora).proprio?' web-card__availability-label--active':''}`}>{statusDisponibilidade(item.disponibilidade,{tipo:'item'},agora).proprio?'Ativo':'Desativado'}</span><span className="web-card__item-category-mobile">{nomes.get(item.categoriaId)||(item.categoriaId?'Categoria não carregada':'Sem categoria')}</span></span>
                </div>
                {item.descricao && <p className="web-card__item-description-mobile">{item.descricao}</p>}
                <div className="web-card__item-bottom-mobile">
                  {(variacoes>0 || complementos>0) && <span className="web-card__item-meta-mobile">
                    {variacoes>0 && <span className="web-card__item-meta-pill">{variacoes} {variacoes===1?'variação':'variações'}</span>}
                    {complementos>0 && <span className="web-card__item-meta-pill">{complementos} {complementos===1?'complemento':'complementos'}</span>}
                  </span>}
                  <span className="web-card__item-value-mobile"><small>{variacoes>0?'A partir de':'Preço'}</small><strong>{exibirPreco(preco)}</strong></span>
                </div>
                <div className="web-card__item-value"><small>{variacoes>0?'A partir de':'Preço'}</small><strong>{exibirPreco(preco)}</strong></div>
                <span className="web-card__item-chevron" aria-hidden="true">›</span>
              </a>
              <CardapioAcoesItem estabelecimentoId={estabelecimentoId} id={item.id} nome={item.nome} podeExcluir={podeExcluir} mobileMenuEdit
                ativo={statusDisponibilidade(item.disponibilidade,{tipo:'item'},agora).proprio} onAlterado={atualizado=>setItens(atuais=>atuais.map(v=>v.id===atualizado.id?atualizado:v))}
                onExcluido={()=>setItens(atuais=>atuais.filter(v=>v.id!==item.id))}/>
            </article>;
          })}
        </div>}
      {!erro && !carregando && (page>1 || temProxima) && <div className="web-card__pagination">
        <span>Página {page} · até {CARDAPIO_PAGINA} itens por página</span>
        <div><Button variant="secondary" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Anterior</Button>
          <Button variant="secondary" disabled={!temProxima} onClick={()=>setPage(p=>p+1)}>Próxima</Button></div>
      </div>}
    </section>
  </div>;
}

export function CategoriasCardapio({estabelecimentoId,podeExcluir}:{estabelecimentoId:string;podeExcluir:boolean}) {
  const toast=useToast();const [categorias,setCategorias]=useState<Categoria[]>([]);
  const [loading,setLoading]=useState(true);const [erro,setErro]=useState('');const [limite,setLimite]=useState(false);
  const [edit,setEdit]=useState<Categoria|null|undefined>(undefined);const [nome,setNome]=useState('');const [saving,setSaving]=useState(false);const [erroModal,setErroModal]=useState('');const [confirmExit,setConfirmExit]=useState(false);
  const [menu,setMenu]=useState<string|null>(null);const menuRef=useRef<HTMLDivElement>(null);
  const excluirOrigemRef=useRef<HTMLButtonElement|null>(null);
  const [excluir,setExcluir]=useState<Categoria|null>(null);const [excluindo,setExcluindo]=useState(false);const [erroExcluir,setErroExcluir]=useState('');const exclusaoPendente=useRef(false);
  useEffect(()=>{if(!menu)return;const fora=(e:PointerEvent)=>{if(e.target instanceof Node&&!menuRef.current?.contains(e.target))setMenu(null);};const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(null);};document.addEventListener('pointerdown',fora);document.addEventListener('keydown',esc);return ()=>{document.removeEventListener('pointerdown',fora);document.removeEventListener('keydown',esc);};},[menu]);
  async function confirmarExclusao(){
    if(!excluir||!podeExcluir||!exclusaoCategoriasConfigurada()||exclusaoPendente.current)return;
    exclusaoPendente.current=true;setExcluindo(true);setErroExcluir('');
    try{await excluirCategoria(estabelecimentoId,excluir.id);setCategorias(atuais=>atuais.filter(c=>c.id!==excluir.id));setExcluir(null);toast.success('Categoria excluída.');}
    catch(e){setErroExcluir(mensagemErro(e));}finally{exclusaoPendente.current=false;setExcluindo(false);}
  }
  async function recarregar(){const r=await listarCategorias(estabelecimentoId);setCategorias(r.categorias);setLimite(r.limiteAtingido);}
  useEffect(()=>{let live=true;void listarCategorias(estabelecimentoId).then(r=>{if(live){setCategorias(r.categorias);setLimite(r.limiteAtingido);}})
    .catch(e=>{if(live)setErro(mensagemErro(e));}).finally(()=>{if(live)setLoading(false);});return ()=>{live=false;};},[estabelecimentoId]);
  function abrir(categoria:Categoria|null){setEdit(categoria);setNome(categoria?.nome||'');setErroModal('');setConfirmExit(false);}
  function pedirFechamento(){if(saving)return;if(confirmExit){setConfirmExit(false);return;}
    if(nome.trim()!==(edit?.nome||'')){setConfirmExit(true);return;}setEdit(undefined);}
  function descartar(){setConfirmExit(false);setEdit(undefined);}
  async function salvar(){if(saving)return;setSaving(true);setErroModal('');
    try {if(edit)await editarCategoria(estabelecimentoId,edit.id,nome);else await criarCategoria(estabelecimentoId,nome);
      await recarregar();setEdit(undefined);setConfirmExit(false);toast.success(edit?'Categoria atualizada.':'Categoria cadastrada.');}
    catch(e){setErroModal(mensagemErro(e));}finally{setSaving(false);}}
  return <div className="web-card">
    <Cabecalho titulo="Categorias" descricao="Organize refeições, bebidas e outros itens do Cardápio." acao={<Button onClick={()=>abrir(null)}>+ Nova categoria</Button>}/>
    <Abas ativa={CARDAPIO_CATEGORIAS}/>
    <section className="web-card__panel"><SectionHeader>Categorias cadastradas</SectionHeader>
      {limite && <InlineNotice>Mais de 200 categorias cadastradas; o carregamento desta versão é limitado às 200 primeiras.</InlineNotice>}
      {erro && <ValidationSummary>{erro}</ValidationSummary>}
      <MobbiAqua ativo={loading} duracaoMinimaMs={500} interromper={!!erro}/>
      {loading?null:!erro && categorias.length===0?
        <div className="web-card__empty"><strong>Nenhuma categoria cadastrada.</strong><p>Crie uma categoria aqui ou diretamente no formulário de item.</p></div>:
        !erro && <div className="web-card__category-list" aria-label="Categorias do Cardápio" role="list">
          {categorias.map(c=><div key={c.id} className="web-card__category-row" role="listitem"><strong>{c.nome}</strong><div className="web-card__item-menu-wrap" ref={menu===c.id?menuRef:undefined}>
            <button type="button" className="web-card__item-more" aria-label={`Mais ações para ${c.nome}`} aria-haspopup="menu" aria-expanded={menu===c.id} onClick={()=>setMenu(m=>m===c.id?null:c.id)}><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>
            {menu===c.id&&<div className="web-card__item-menu" role="menu" aria-label={`Ações para ${c.nome}`}><button type="button" role="menuitem" onClick={()=>{setMenu(null);abrir(c);}}>Renomear</button>{podeExcluir&&<button type="button" role="menuitem" className="web-card__item-menu-danger" onClick={()=>{excluirOrigemRef.current=menuRef.current?.querySelector<HTMLButtonElement>('.web-card__item-more') ?? null;setMenu(null);setErroExcluir('');setExcluir(c);}}>Excluir</button>}</div>}
          </div></div>)}
        </div>}
    </section>
    <ConfirmDialog open={excluir!==null} title="Excluir categoria" target={excluir?.nome} destructive
      confirmLabel="Excluir" confirmDisabled={!exclusaoCategoriasConfigurada()} errorMessage={erroExcluir}
      returnFocusRef={excluirOrigemRef} onCancel={()=>{if(!exclusaoPendente.current)setExcluir(null);}} onConfirm={confirmarExclusao}
      message={exclusaoCategoriasConfigurada()
        ? 'A exclusão é definitiva e só será realizada se não houver nenhum item vinculado, inclusive desativado.'
        : 'A exclusão ainda não está habilitada pelo administrador.'}/>
    <Modal open={edit!==undefined} title={confirmExit?'Alterações não salvas':edit?'Renomear categoria':'Nova categoria'} onRequestClose={pedirFechamento} busy={saving}
      footer={confirmExit?<><ContinueEditingButton disabled={saving} onClick={()=>setConfirmExit(false)}/>
        <Button variant="danger" disabled={saving} onClick={descartar}>Descartar</Button>
        <Button loading={saving} loadingLabel="Salvando..." onClick={()=>void salvar()}>Salvar</Button></>
        :<><Button variant="secondary" disabled={saving} onClick={pedirFechamento}>Cancelar</Button>
        <Button loading={saving} loadingLabel="Salvando..." onClick={()=>void salvar()}>Salvar</Button></>}>
      {erroModal && <ValidationSummary>{erroModal}</ValidationSummary>}
      {confirmExit?<InlineNotice>Você fez alterações não salvas nesta categoria.</InlineNotice>
        :<form id="web-card-category-form" onSubmit={e=>{e.preventDefault();void salvar();}}><TextField label="Nome da categoria" required autoFocus maxLength={60} value={nome} onChange={e=>setNome(e.target.value)} placeholder="Ex.: Bebidas"/></form>}
    </Modal>
  </div>;
}

export function FormularioItemCardapio({estabelecimentoId,uid,itemId}:{estabelecimentoId:string;uid:string;itemId?:string}) {
  const duplicarId=!itemId?new URLSearchParams(window.location.search).get('duplicar'):null;
  const toast=useToast();const [draft,setDraft]=useState<ItemDraft>(cadastroVazio());
  const [modalidade,setModalidade]=useState<ModalidadeItem|null>(null);
  const [confirmarTrocaModalidade,setConfirmarTrocaModalidade]=useState(false);
  const [salvo,setSalvo]=useState<ItemDraft>(cadastroVazio());const [erros,setErros]=useState<Partial<Record<keyof ItemDraft,string>>>({});
  const [tentouSalvar,setTentouSalvar]=useState(false);
  const [tentativasInvalidas,setTentativasInvalidas]=useState(0);
  const perguntasErros=useMemo(()=>tentouSalvar?validarPerguntas(draft.perguntas,modalidade||undefined):{},[tentouSalvar,draft.perguntas,modalidade]);
  const [serverError,setServerError]=useState('');const [carregando,setCarregando]=useState(Boolean(itemId||duplicarId));const [loadFailed,setLoadFailed]=useState(false);
  const [saving,setSaving]=useState(false);
  const [formandoPrecoUnico,setFormandoPrecoUnico]=useState(false);
  const [previaAberta,setPreviaAberta]=useState(false);
  const [disponibilidadeOriginal,setDisponibilidadeOriginal]=useState<Item['disponibilidade']>();const [categorias,setCategorias]=useState<Categoria[]>([]);
  const [erroCategorias,setErroCategorias]=useState('');
  const [revalidandoCategorias,setRevalidandoCategorias]=useState(false);
  const [gruposAusentes,setGruposAusentes]=useState(false);
  const [categoriaModal,setCategoriaModal]=useState(false);const [nomeCategoria,setNomeCategoria]=useState('');
  const [categoriaSaving,setCategoriaSaving]=useState(false);const [categoriaError,setCategoriaError]=useState('');const [categoriaConfirmExit,setCategoriaConfirmExit]=useState(false);
  const [mostrarSaida,setMostrarSaida]=useState(false);const [destino,setDestino]=useState(CARDAPIO_HOME);
  const liberado=useRef(false);
  const chaveRascunho=chaveRascunhoCardapio(uid,estabelecimentoId,itemId||duplicarId||'novo');
  const [rascunhoPendente,setRascunhoPendente]=useState<{modalidade:ModalidadeItem;draft:ItemDraft}|null>(null);
  const [rascunhoVerificado,setRascunhoVerificado]=useState(false);
  const verificacaoRef=useRef(false);
  const dirty=JSON.stringify(draft)!==JSON.stringify(salvo);
  // Editores grandes são memoizados; digitar nome/descrição não reprocessa dezenas de sabores.
  const aoAlterarVariacoes=useCallback((value:VariacaoDraft[],opcoes:ItemInternoDraft[])=>{
    setDraft(d=>({...d,variacoes:value,opcoesVariacao:opcoes,perguntas:limparRegrasVariacoes(d.perguntas,value)}));
    setErros(d=>({...d,variacoes:undefined}));
  },[]);
  const aoAlterarComplementos=useCallback((value:PerguntaDraft[])=>{
    setDraft(d=>({...d,perguntas:value}));setErros(d=>({...d,perguntas:undefined}));setServerError('');
  },[]);
  // A consulta de categorias pode falhar temporariamente mesmo com a sessao valida.
  // Revalidacao no proprio formulario, sem recarregar a pagina ou tocar no rascunho.
  const consultarCategoriasComSessao=useCallback(async(forcar=false)=>{
    try { return await listarCategorias(estabelecimentoId,forcar); }
    catch(erroInicial){
      const codigo=typeof erroInicial==='object' && erroInicial!==null && 'code' in erroInicial ? String(erroInicial.code) : '';
      if(!['permission-denied','unavailable','deadline-exceeded'].includes(codigo)) throw erroInicial;
      const auth=getAuth(getWebFirebaseApp());
      await auth.authStateReady();
      if(codigo==='permission-denied' && auth.currentUser) await auth.currentUser.getIdToken(true);
      return listarCategorias(estabelecimentoId,true);
    }
  },[estabelecimentoId]);
  async function revalidarCategoriasSemRecarregar(){
    if(revalidandoCategorias)return;
    setRevalidandoCategorias(true);
    try {
      const r=await consultarCategoriasComSessao(true);
      setCategorias(r.categorias);
      setErroCategorias('');
    }catch(err){
      const codigo=typeof err==='object' && err!==null && 'code' in err ? String(err.code) : 'sem-codigo';
      console.warn('[Mobbi/Cardapio] Revalidacao da leitura de categorias:',codigo);
      setErroCategorias(mensagemErro(err));
    }finally{setRevalidandoCategorias(false);}
  }
  useEffect(()=>{
    let live=true;
    void consultarCategoriasComSessao().then(r=>{
      if(live){setCategorias(r.categorias);setErroCategorias('');}
    }).catch(err=>{
      if(!live)return;
      const codigo=typeof err==='object' && err!==null && 'code' in err ? String(err.code) : 'sem-codigo';
      console.warn('[Mobbi/Cardapio] Leitura inicial de categorias:',codigo);
      setErroCategorias(mensagemErro(err));
    });
    if(itemId||duplicarId){setCarregando(true);void consultarItem(estabelecimentoId,itemId||duplicarId!,true).then(async item=>{
      if(!live)return;
      if(!item){setServerError('Item não encontrado.');setLoadFailed(true);return;}
      const resolvidas=await resolverGruposDoItem(estabelecimentoId,item.perguntas||[]);
      if(!live)return;
      const value:ItemDraft={tipo:item.tipo,nome:itemId?item.nome:`Cópia de ${item.nome}`.slice(0,120),
        categoriaId:item.categoriaId||'',descricao:item.descricao||'',preco:precoParaCampo(item.precoCentavos),
        codigoBarras:item.codigoBarras||'',imagemUrl:item.imagemUrl||'',...(item.formacaoPreco?{formacaoPreco:item.formacaoPreco}:{}),
        perguntas:resolvidas.perguntas,variacoes:variacoesParaEdicao(item.variacoes),opcoesVariacao:itensVariacaoParaEdicao(item.opcoesVariacao)};
      setDraft(value);setSalvo(itemId?value:cadastroVazio());setModalidade(modalidadeDoItem(item));
      setDisponibilidadeOriginal(itemId?item.disponibilidade:undefined);
      if(resolvidas.ausentes.length){setGruposAusentes(true);setServerError('Uma pergunta vinculada não existe mais na biblioteca. Não é seguro salvar este item antes de corrigir a referência.');}
    }).catch(e=>{if(live){setServerError(mensagemErro(e));setLoadFailed(true);}}).finally(()=>{if(live)setCarregando(false);});}
    return ()=>{live=false;};
  },[estabelecimentoId,itemId,duplicarId,consultarCategoriasComSessao]);
  useEffect(()=>instalarGuardaWeb((target:string)=>{
    if(!dirty || liberado.current)return true;
    setDestino(target);setMostrarSaida(true);return false;
  }),[dirty]);
  // Um único exame do rascunho, após carregar o item original, sem sobrescrever o Firestore.
  useEffect(()=>{
    if(carregando || loadFailed || verificacaoRef.current)return;
    verificacaoRef.current=true;
    try {
      const anterior=lerRascunhoCardapio(window.sessionStorage.getItem(chaveRascunho));
      if(anterior){setRascunhoPendente(anterior);return;}
      window.sessionStorage.removeItem(chaveRascunho);
    }catch{/* Storage indisponível: editor continua funcional. */}
    setRascunhoVerificado(true);
  },[carregando,loadFailed,chaveRascunho]);
  // Salva somente nesta aba, com debounce: nenhuma escrita de rede a cada digitação.
  useEffect(()=>{
    if(!rascunhoVerificado || rascunhoPendente || !dirty || !modalidade || liberado.current)return;
    const timer=window.setTimeout(()=>{
      try {const texto=codificarRascunhoCardapio(modalidade,draft);if(texto)window.sessionStorage.setItem(chaveRascunho,texto);}catch{/* Sem quota ou storage bloqueado */}
    },700);
    return ()=>window.clearTimeout(timer);
  },[rascunhoVerificado,rascunhoPendente,dirty,draft,modalidade,chaveRascunho]);
  useEffect(()=>{
    if(!dirty || !rascunhoVerificado || !modalidade || liberado.current)return;
    const handler=(event:BeforeUnloadEvent)=>{
      // Grava imediatamente se o Vite, o navegador ou o usuário recarregar a aba.
      try {const texto=codificarRascunhoCardapio(modalidade,draft);if(texto)window.sessionStorage.setItem(chaveRascunho,texto);}catch{}
      event.preventDefault();event.returnValue='';
    };
    window.addEventListener('beforeunload',handler);return ()=>window.removeEventListener('beforeunload',handler);
  },[dirty,rascunhoVerificado,modalidade,draft,chaveRascunho]);
  function descartarRascunhoLocal(){try{window.sessionStorage.removeItem(chaveRascunho);}catch{}}
  function recuperarRascunho(){
    if(!rascunhoPendente)return;
    setDraft(rascunhoPendente.draft);setModalidade(rascunhoPendente.modalidade);
    setRascunhoPendente(null);setRascunhoVerificado(true);
  }
  function ignorarRascunho(){descartarRascunhoLocal();setRascunhoPendente(null);setRascunhoVerificado(true);}

  function set<K extends keyof ItemDraft>(key:K,value:ItemDraft[K]){setDraft(d=>({...d,[key]:value}));setErros(d=>({...d,[key]:undefined}));
    setServerError('');}
  async function salvar(apos?:string) {
    if(saving)return;
    if(gruposAusentes){setServerError('Há uma pergunta vinculada ausente. Procure suporte para reconciliar a biblioteca antes de salvar.');return;}
    if(!modalidade){setServerError('Selecione Item único ou Item variável antes de salvar.');return;}
    const validation=validarItem(draft,modalidade);
    if(Object.keys(validation).length){setErros(validation);
      setTentouSalvar(true);setTentativasInvalidas(v=>v+1);setServerError('Revise os campos destacados.');return;}
    if(draft.categoriaId && !categorias.some(c=>c.id===draft.categoriaId)) {setServerError('A categoria selecionada não está disponível. Escolha outra.');return;}
    setSaving(true);setServerError('');
    try {await salvarItem(estabelecimentoId,draft,uid,itemId,modalidade);
      setSalvo(draft);liberado.current=true;descartarRascunhoLocal();toast.success(itemId?'Item atualizado.':'Item cadastrado.');
      irParaWeb(apos || CARDAPIO_HOME);
    }catch(e){setServerError(mensagemErro(e));setMostrarSaida(false);}finally{setSaving(false);}
  }
  const dadosPrevia=useMemo(()=>{
    if(!previaAberta)return {item:null,erro:''};
    try{return {item:prepararPreviaRascunho(draft,modalidade,disponibilidadeOriginal),erro:''};}
    catch(e){return {item:null,erro:e instanceof Error?e.message:'Não foi possível preparar a prévia.'};}
  },[previaAberta,draft,modalidade,disponibilidadeOriginal]);
  function reiniciarEscolha(){
    descartarRascunhoLocal();setDraft(cadastroVazio());setSalvo(cadastroVazio());setModalidade(null);
    setErros({});setTentouSalvar(false);setTentativasInvalidas(0);setServerError('');setConfirmarTrocaModalidade(false);
  }
  function mudarEscolha(){
    if(dirty){setConfirmarTrocaModalidade(true);return;}
    reiniciarEscolha();
  }
  function descartar(){descartarRascunhoLocal();liberado.current=true;setMostrarSaida(false);irParaWeb(destino);}
  async function criarCategoriaAqui(){if(categoriaSaving)return;setCategoriaSaving(true);setCategoriaError('');
    try {const categoria=await criarCategoria(estabelecimentoId,nomeCategoria);
      setCategorias(p=>[...p,categoria].sort((a,b)=>a.nomeBusca.localeCompare(b.nomeBusca)));
      set('categoriaId',categoria.id);setCategoriaModal(false);setCategoriaConfirmExit(false);setNomeCategoria('');toast.success('Categoria criada.');}
    catch(e){setCategoriaError(mensagemErro(e));}finally{setCategoriaSaving(false);}}
  function pedirFechamentoCategoria(){if(categoriaSaving)return;if(categoriaConfirmExit){setCategoriaConfirmExit(false);return;}
    if(nomeCategoria.trim()){setCategoriaConfirmExit(true);return;}setCategoriaModal(false);}
  function descartarCategoria(){setCategoriaConfirmExit(false);setCategoriaModal(false);setNomeCategoria('');}
  return <div className="web-card">
    <Cabecalho titulo={itemId?'Editar item':'Novo item'}
      descricao={!modalidade&&!carregando&&!loadFailed?'Escolha como o item será vendido.':modalidade==='variavel'?'Cadastre o item e organize suas variações e complementos.':'Cadastre o item e, se precisar, acrescente complementos.'}
      acao={<>{!itemId&&modalidade&&!carregando&&<Button variant="quiet" onClick={mudarEscolha}>Alterar formato</Button>}<Button variant="secondary" onClick={()=>irParaWeb(CARDAPIO_HOME)}>Voltar</Button></>}/>

    <section className={`web-card__panel web-card__panel--form${!modalidade&&!carregando&&!loadFailed?' web-card__panel--choose':''}`}>
      <MobbiAqua ativo={carregando} duracaoMinimaMs={500} interromper={loadFailed}/>
      {carregando ? null : loadFailed ? <ValidationSummary>{serverError}</ValidationSummary> : !modalidade ? <div className="web-card__mode-select">
        <div className="web-card__mode-heading"><SectionHeader>Formato de venda</SectionHeader><p>Escolha a estrutura que melhor representa seu produto. Você poderá definir se ele é preparado ou de revenda no próximo passo.</p></div>
        {erroCategorias && <><ValidationSummary>{erroCategorias}</ValidationSummary><Button variant="secondary" loading={revalidandoCategorias} loadingLabel="Consultando..." onClick={()=>void revalidarCategoriasSemRecarregar()}>Revalidar acesso sem recarregar</Button></>}
        {serverError && <ValidationSummary>{serverError}</ValidationSummary>}
        <div className="web-card__mode-options">
          <Button variant="secondary" className="web-card__mode-choice" onClick={()=>setModalidade('unico')}>
            <span className="web-card__mode-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8 9h8M8 13h8"/></svg></span>
            <span className="web-card__mode-copy"><strong>Item único</strong><small>Um preço de venda, sem variações.</small><span className="web-card__mode-example">Coca-Cola · Prato feito</span></span>
            <span className="web-card__mode-arrow" aria-hidden="true">›</span>
          </Button>
          <Button variant="secondary" className="web-card__mode-choice" onClick={()=>setModalidade('variavel')}>
            <span className="web-card__mode-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="6" rx="1.5"/><rect x="3" y="11" width="18" height="10" rx="1.5"/><path d="M8 14h8M8 17h8"/></svg></span>
            <span className="web-card__mode-copy"><strong>Item variável</strong><small>Pastas para tamanhos, sabores ou versões, cada uma com seu preço base.</small><span className="web-card__mode-example">Pizza P/M/G · Whey com sabores</span></span>
            <span className="web-card__mode-arrow" aria-hidden="true">›</span>
          </Button>
        </div>
      </div> : <form className="web-card__form" onSubmit={e=>{e.preventDefault();void salvar();}}>
        <div className="web-card__form-mode"><span className="web-card__form-mode-label">{modalidade==='unico'?'Item único':'Item variável'}</span><span className="web-card__form-mode-subtitle">{modalidade==='unico'?'Preço definido no próprio item.':'Preço base definido em cada variação.'}</span></div>
        <section className={modalidade==='unico'?'web-card__identity-panel web-card__identity-panel--unico':'web-card__identity-panel--variavel'}>
          <SectionHeader>Identificação</SectionHeader>
          {erroCategorias && <div className="web-card__category-recovery"><ValidationSummary>{erroCategorias}</ValidationSummary><Button variant="secondary" loading={revalidandoCategorias} loadingLabel="Consultando..." onClick={()=>void revalidarCategoriasSemRecarregar()}>Revalidar acesso sem recarregar</Button></div>}
          {serverError && <ValidationSummary>{serverError}</ValidationSummary>}
          <div className="web-card__identity-layout">
          <div className="web-card__identity-fields">
            <div className="web-card__fields">
              <SelectField label="Tipo de item" required value={draft.tipo} onChange={e=>{const t=e.target.value as ItemDraft['tipo'];setDraft(d=>({...d,tipo:t,...(t==='menu'?{formacaoPreco:undefined}:{})}));setServerError('');}}
                options={[{value:'menu',label:'Item Menu — preparado'},{value:'produto',label:'Item Produto — revenda'}]} />
              <TextField label="Nome do item" required maxLength={120} value={draft.nome} onChange={e=>set('nome',e.target.value)}
                error={erros.nome} placeholder="Ex.: Prato de almôndegas"/>
              <div className="web-card__category-field">
                <SelectField label="Categoria" value={draft.categoriaId} onChange={e=>set('categoriaId',e.target.value)} error={erros.categoriaId}
                  options={[{value:'',label:'Sem categoria'},...categorias.map(c=>({value:c.id,label:c.nome}))]}/>
                <Button variant="secondary" onClick={()=>{setNomeCategoria('');setCategoriaError('');setCategoriaConfirmExit(false);setCategoriaModal(true);}}>+ Criar</Button>
              </div>
              {modalidade==='unico' && <div className="web-card__price-field-with-button">
                <TextField label="Preço de venda (R$)" inputMode="decimal" required value={draft.preco} maxLength={10}
                  onFocus={e=>e.currentTarget.select()} onChange={e=>set('preco',mascaraMoeda(e.target.value))} error={erros.preco} placeholder="0,00"/>
                {draft.tipo==='produto'&&<Button variant="secondary" onClick={()=>setFormandoPrecoUnico(true)}>Formar preço</Button>}
              </div>}
            </div>
            <div className="web-card__identity-description">
              <TextAreaField label="Descrição (opcional)" rows={6} maxLength={500} value={draft.descricao} onChange={e=>set('descricao',e.target.value)}
                error={erros.descricao} placeholder="Ex.: acompanha arroz, feijão e salada"/>
            </div>
          </div>
          <aside className="web-card__identity-media" aria-label="Apresentação da imagem do item">
            <div className="web-card__identity-media-title"><strong>Foto de apresentação</strong><span>Opcional</span></div>
            <ImagemUrlField value={draft.imagemUrl} onChange={value=>set('imagemUrl',value)} error={erros.imagemUrl}/>
          </aside>
          </div>
        </section>
        {modalidade==='variavel' && <VariacoesItem variacoes={draft.variacoes} itens={draft.opcoesVariacao} tipoProduto={draft.tipo==='produto'} erro={erros.variacoes} onChange={aoAlterarVariacoes}/>}

        <EditorComplementos perguntas={draft.perguntas} modalidade={modalidade} variacoes={draft.variacoes}
          onChange={aoAlterarComplementos} erros={perguntasErros} abrirErro={tentativasInvalidas}/>

        <div className="web-card__form-actions">
          <Button variant="secondary" onClick={()=>setPreviaAberta(true)}>Visualizar prévia</Button>
          <Button variant="secondary" onClick={()=>irParaWeb(CARDAPIO_HOME)}>Cancelar</Button>
          <Button type="submit" loading={saving} loadingLabel="Salvando...">{itemId?'Salvar alterações':'Cadastrar item'}</Button>
        </div>
      </form>}
    </section>
    <PreviaCardapioModal open={previaAberta} item={dadosPrevia.item} erro={dadosPrevia.erro} rascunho onClose={()=>setPreviaAberta(false)}/>
    <FormarPrecoModal open={formandoPrecoUnico&&draft.tipo==='produto'&&modalidade==='unico'} inicial={draft.formacaoPreco}
      onClose={()=>setFormandoPrecoUnico(false)} onApply={(preco,dados)=>{setDraft(d=>({...d,preco,formacaoPreco:dados}));setErros(d=>({...d,preco:undefined}));setFormandoPrecoUnico(false);}}/>
    <Modal open={Boolean(rascunhoPendente)} title="Recuperar cadastro" className="web-card__draft-modal"
      onRequestClose={recuperarRascunho}
      footer={<><Button variant="secondary" onClick={ignorarRascunho}>Descartar</Button>
        <Button onClick={recuperarRascunho}>Recuperar rascunho</Button></>}>
      <div className="web-card__draft-content">
        <p className="web-card__draft-message">Encontramos alterações ainda não salvas. Deseja continuar de onde parou?</p>
        <p className="web-card__draft-note">O rascunho está salvo temporariamente nesta aba.</p>
      </div>
    </Modal>
    <Modal open={confirmarTrocaModalidade} title="Trocar formato de venda" onRequestClose={()=>setConfirmarTrocaModalidade(false)}
      footer={<><ContinueEditingButton onClick={()=>setConfirmarTrocaModalidade(false)}/>
        <Button variant="danger" onClick={reiniciarEscolha}>Descartar e trocar</Button></>}>
      <InlineNotice>Você possui alterações não salvas. Para trocar o formato de venda, será necessário descartá-las.</InlineNotice>
    </Modal>
    <Modal open={categoriaModal} title={categoriaConfirmExit?'Alterações não salvas':'Nova categoria'} busy={categoriaSaving} onRequestClose={pedirFechamentoCategoria}
      footer={categoriaConfirmExit?<><ContinueEditingButton disabled={categoriaSaving} onClick={()=>setCategoriaConfirmExit(false)}/>
        <Button variant="danger" disabled={categoriaSaving} onClick={descartarCategoria}>Descartar</Button>
        <Button loading={categoriaSaving} loadingLabel="Salvando..." onClick={()=>void criarCategoriaAqui()}>Salvar</Button></>
        :<><Button variant="secondary" disabled={categoriaSaving} onClick={pedirFechamentoCategoria}>Cancelar</Button>
        <Button loading={categoriaSaving} loadingLabel="Salvando..." onClick={()=>void criarCategoriaAqui()}>Criar categoria</Button></>}>
      {categoriaError && <ValidationSummary>{categoriaError}</ValidationSummary>}
      {categoriaConfirmExit?<InlineNotice>Você digitou uma categoria e ainda não a salvou.</InlineNotice>
        :<form onSubmit={e=>{e.preventDefault();void criarCategoriaAqui();}}><TextField label="Nome da categoria" required autoFocus maxLength={60} value={nomeCategoria} onChange={e=>setNomeCategoria(e.target.value)} placeholder="Ex.: Refeições"/></form>}
    </Modal>
    <UnsavedChangesDialog open={mostrarSaida} saving={saving} error={serverError || undefined}
      onContinue={()=>setMostrarSaida(false)} onDiscard={descartar} onSave={()=>void salvar(destino)}/>
  </div>;
}

export function CardapioNaoEncontrado(){return <div className="web-card"><Cabecalho titulo="Página não encontrada" descricao="Esta rota não existe no Web." acao={<Button onClick={()=>irParaWeb(CARDAPIO_INICIO)}>Voltar ao Início</Button>}/></div>;}
