import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Button, ConfirmDialog, ContinueEditingButton, InlineNotice, Modal, SectionHeader, SelectField, TextAreaField, TextField, ValidationSummary } from '@mobbi/ui';
import { ImagemUrlField } from './ImagemUrlField';
import { FormarPrecoModal } from './FormarPrecoModal';
import { CARDAPIO_ITENS_VARIACAO_MAX, CARDAPIO_VARIACOES_MAX, exibirPreco, mascaraMoeda,
  novaVariacao, novoItemDaVariacao, normalizarBusca, precoEmCentavos, editarItensVariacaoEmLote, buscarOcorrenciasDeItens, editarOcorrenciasDeItensEmLote, validarItensVariacao, validarVariacoes,
  type ItemInternoDraft, type VariacaoDraft, type VinculoItemDraft, type MetodoEscolha, type AcaoLoteVariacao } from './cardapio.model.mjs';

type FormularioVariacao={inicial:VariacaoDraft;atual:VariacaoDraft;nova:boolean;copia?:boolean};
type FormularioItem={inicial:ItemInternoDraft;atual:ItemInternoDraft;nova:boolean;vinculoAtual:VinculoItemDraft};
type Exclusao={tipo:'variacao'|'item';id:string;nome:string};
const POR_PAGINA=12;
const METODOS=[{value:'unica',label:'Escolha única'},{value:'multipla',label:'Múltipla escolha'},{value:'contador',label:'Contador (− 1 +)'}];
const OPCOES_PRECO=[{value:'incluso',label:'Preço base'},{value:'inteiro',label:'Preço personalizável'}];
function dinheiro(valor:string){const centavos=precoEmCentavos(valor);return centavos===null?'Valor pendente':exibirPreco(centavos);}
function copy<T>(value:T):T{return structuredClone(value);}

/** Variações = pastas; itens canônicos são criados uma vez e vinculados às pastas.
 * Nenhuma gravação acontece nos modais: o formulário principal persiste tudo junto.
 */
export const VariacoesItem = memo(function VariacoesItem({variacoes,itens,onChange,erro,tipoProduto=false}:{
  variacoes:VariacaoDraft[];itens:ItemInternoDraft[];tipoProduto?:boolean;
  onChange:(variacoes:VariacaoDraft[],itens:ItemInternoDraft[])=>void;erro?:string;
}){
  const [pasta,setPasta]=useState<string|null>(null);
  const [variacaoForm,setVariacaoForm]=useState<FormularioVariacao|null>(null);
  const [etapaVariacao,setEtapaVariacao]=useState<1|2>(1);
  const [itemForm,setItemForm]=useState<FormularioItem|null>(null);
  const [erroModal,setErroModal]=useState('');
  const [formandoPreco,setFormandoPreco]=useState(false);
  const [confirmarSaida,setConfirmarSaida]=useState(false);
  const [excluir,setExcluir]=useState<Exclusao|null>(null);
  const [menu,setMenu]=useState<string|null>(null);
  // Busca transversal por itens/sabores vinculados às pastas; cada ocorrência tem preço próprio.
  const [buscaItensVariacoes,setBuscaItensVariacoes]=useState('');
  const [selecionandoOcorrencias,setSelecionandoOcorrencias]=useState(false);
  const [selecionadasOcorrencias,setSelecionadasOcorrencias]=useState<string[]>([]);
  const [paginaOcorrencias,setPaginaOcorrencias]=useState(0);
  const [modalOcorrencias,setModalOcorrencias]=useState(false);
  const [acaoOcorrencias,setAcaoOcorrencias]=useState<'definir-preco'|'usar-preco-base'|''>('');
  const [precoOcorrencias,setPrecoOcorrencias]=useState('');
  const [erroOcorrencias,setErroOcorrencias]=useState('');
  const [confirmarSaidaOcorrencias,setConfirmarSaidaOcorrencias]=useState(false);
  const [mensagemOcorrencias,setMensagemOcorrencias]=useState('');
  const [busca,setBusca]=useState('');
  const [pagina,setPagina]=useState(0);
  const [mensagem,setMensagem]=useState('');
  const [selecionando,setSelecionando]=useState(false);
  const [selecionados,setSelecionados]=useState<string[]>([]);
  const [editarLote,setEditarLote]=useState(false);
  const [acaoLote,setAcaoLote]=useState<AcaoLoteVariacao|''>('');
  const [precoLote,setPrecoLote]=useState('');
  const [erroLote,setErroLote]=useState('');
  const anchor=useRef<HTMLDivElement>(null);
  const ativa=variacoes.find(v=>v.id===pasta);
  const links=ativa?.itens||[];
  const mapa=useMemo(()=>new Map(itens.map(o=>[o.id,o])),[itens]);
  // A mesma opção canônica pode existir em várias pastas; selecionar uma NÃO seleciona as outras.
  const ocorrencias=useMemo(()=>buscarOcorrenciasDeItens(variacoes,itens),[variacoes,itens]);
  const ocorrenciasFiltradas=useMemo(()=>buscarOcorrenciasDeItens(variacoes,itens,buscaItensVariacoes),[variacoes,itens,buscaItensVariacoes]);
  const mostrarOcorrencias=Boolean(buscaItensVariacoes.trim()||selecionandoOcorrencias);
  const maxPaginaOcorrencias=Math.max(0,Math.ceil(ocorrenciasFiltradas.length/POR_PAGINA)-1);
  const visiveisOcorrencias=ocorrenciasFiltradas.slice(Math.min(paginaOcorrencias,maxPaginaOcorrencias)*POR_PAGINA,(Math.min(paginaOcorrencias,maxPaginaOcorrencias)+1)*POR_PAGINA);
  const selecionadasParaEdicao=ocorrencias.filter(o=>selecionadasOcorrencias.includes(o.chave));
  const alterado=Boolean((variacaoForm && JSON.stringify(variacaoForm.inicial)!==JSON.stringify(variacaoForm.atual)) ||
    (itemForm && (JSON.stringify(itemForm.inicial)!==JSON.stringify(itemForm.atual) || JSON.stringify(links.find(li=>li.opcaoId===itemForm.atual.id)||{opcaoId:itemForm.atual.id,modo:'incluso'})!==JSON.stringify(itemForm.vinculoAtual))));
  const lista=useMemo(()=>links.map(li=>({link:li,item:mapa.get(li.opcaoId)})).filter(v=>v.item && normalizarBusca(v.item.nome).includes(normalizarBusca(busca))),[links,mapa,busca]);
  const maxPagina=Math.max(0,Math.ceil(lista.length/POR_PAGINA)-1);
  const visiveis=lista.slice(Math.min(pagina,maxPagina)*POR_PAGINA,(Math.min(pagina,maxPagina)+1)*POR_PAGINA);
  const idsDaBusca=lista.map(v=>v.link.opcaoId);
  const selecionadosAqui=selecionados.filter(id=>links.some(li=>li.opcaoId===id));
  const totaisSelecionados=links.filter(li=>selecionadosAqui.includes(li.opcaoId));
  const quantBase=totaisSelecionados.filter(li=>li.modo==='incluso').length;
  const quantPersonalizado=totaisSelecionados.filter(li=>li.modo==='inteiro').length;
  const quantLegado=totaisSelecionados.length-quantBase-quantPersonalizado;

  useEffect(()=>{if(pasta&&!variacoes.some(v=>v.id===pasta))setPasta(null);},[pasta,variacoes]);
  useEffect(()=>{setSelecionadasOcorrencias(atual=>atual.filter(chave=>ocorrencias.some(o=>o.chave===chave)));},[ocorrencias]);
  useEffect(()=>{
    if(!menu)return;
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(null);};
    const fora=(e:PointerEvent)=>{if(!(e.target instanceof Element)||!e.target.closest('.web-card__folder-menu'))setMenu(null);};
    document.addEventListener('keydown',esc);document.addEventListener('pointerdown',fora);
    return ()=>{document.removeEventListener('keydown',esc);document.removeEventListener('pointerdown',fora);};
  },[menu]);
  function limparSelecaoOcorrencias(){
    setSelecionandoOcorrencias(false);setSelecionadasOcorrencias([]);setModalOcorrencias(false);
    setAcaoOcorrencias('');setPrecoOcorrencias('');setErroOcorrencias('');setConfirmarSaidaOcorrencias(false);
  }
  function marcarOcorrencia(chave:string,marcada:boolean){setSelecionadasOcorrencias(atual=>marcada?[...new Set([...atual,chave])]:atual.filter(c=>c!==chave));}
  function selecionarOcorrenciasFiltradas(marcar:boolean){
    const chaves=ocorrenciasFiltradas.map(o=>o.chave);
    setSelecionadasOcorrencias(atual=>marcar?[...new Set([...atual,...chaves])]:atual.filter(c=>!chaves.includes(c)));
  }
  function abrirEdicaoOcorrencias(){
    if(!selecionadasParaEdicao.length)return;
    setAcaoOcorrencias('');setPrecoOcorrencias('');setErroOcorrencias('');
    setConfirmarSaidaOcorrencias(false);setModalOcorrencias(true);
  }
  function pedirFecharEdicaoOcorrencias(){
    if(confirmarSaidaOcorrencias){setConfirmarSaidaOcorrencias(false);return;}
    if(acaoOcorrencias||precoOcorrencias){setConfirmarSaidaOcorrencias(true);return;}
    setModalOcorrencias(false);setErroOcorrencias('');
  }
  function aplicarEdicaoOcorrencias(){
    if(!acaoOcorrencias){setErroOcorrencias('Escolha como deseja alterar os preços.');return;}
    try{
      const alvos=selecionadasParaEdicao.map(o=>({variacaoId:o.variacaoId,opcaoId:o.opcaoId}));
      const resultado=editarOcorrenciasDeItensEmLote(variacoes,itens,alvos,acaoOcorrencias,precoOcorrencias);
      onChange(resultado.variacoes,resultado.itens);
      setMensagemOcorrencias(acaoOcorrencias==='definir-preco'
        ?`Preço integral de ${dinheiro(precoOcorrencias)} aplicado a ${resultado.quantidade} ocorrência(s) no rascunho. Salve o item principal para gravar.`
        :`${resultado.quantidade} ocorrência(s) passaram a usar o preço base de suas respectivas variações. Salve o item principal para gravar.`);
      limparSelecaoOcorrencias();setMenu(null);
    }catch(e){setErroOcorrencias(e instanceof Error?e.message:'Não foi possível editar os itens selecionados.');}
  }
  function limparSelecao(){setSelecionando(false);setSelecionados([]);setEditarLote(false);setAcaoLote('');setPrecoLote('');setErroLote('');}
  function marcarItem(id:string,marcado:boolean){setSelecionados(atual=>marcado?[...new Set([...atual,id])]:atual.filter(x=>x!==id));}
  function selecionarResultados(marcado:boolean){setSelecionados(atual=>marcado?[...new Set([...atual,...idsDaBusca])]:atual.filter(id=>!idsDaBusca.includes(id)));}
  function abrirEdicaoLote(){if(!selecionadosAqui.length)return;setAcaoLote('');setPrecoLote('');setErroLote('');setEditarLote(true);}
  function aplicarLote(){if(!ativa||!selecionadosAqui.length)return;
    if(!acaoLote){setErroLote('Selecione o que deseja alterar.');return;}
    try {
      const resultado=editarItensVariacaoEmLote(variacoes,itens,ativa.id,selecionadosAqui,acaoLote,precoLote);
      onChange(resultado.variacoes,resultado.itens);
      setMensagem(acaoLote==='remover'?`${resultado.quantidade} item(ns) removidos desta variação no rascunho.`:
        acaoLote==='usar-preco-base'?`${resultado.quantidade} item(ns) agora usam o preço base desta variação.`:
        `Preço integral de ${dinheiro(precoLote)} aplicado a ${resultado.quantidade} item(ns) no rascunho.`);
      limparSelecao();setPagina(0);setMenu(null);
    } catch(e){setErroLote(e instanceof Error?e.message:'Não foi possível aplicar a edição em lote.');}
  }
  function irPasta(id:string){limparSelecao();limparSelecaoOcorrencias();setPasta(id);setBusca('');setPagina(0);setMensagem('');setMenu(null);anchor.current?.scrollIntoView({block:'start',behavior:'smooth'});}
  function abrirVariacao(v:VariacaoDraft,nova=false,etapa:1|2=1){setVariacaoForm({inicial:copy(v),atual:copy(v),nova});setEtapaVariacao(etapa);setErroModal('');setConfirmarSaida(false);setMenu(null);}
  function campoVariacao<K extends keyof VariacaoDraft>(key:K,value:VariacaoDraft[K]){setVariacaoForm(v=>v?{...v,atual:{...v.atual,[key]:value}}:null);setErroModal('');}
  function continuarCadastroVariacao(){
    if(!variacaoForm)return;
    const v=variacaoForm.atual;
    if(v.nome.trim().length<2 || v.nome.trim().length>45){setErroModal('Informe o título da variação com 2 a 45 caracteres.');return;}
    if(precoEmCentavos(v.preco)===null){setErroModal('Informe um preço base válido.');return;}
    if((v.subtitulo||'').length>120){setErroModal('O subtítulo pode ter até 120 caracteres.');return;}
    setErroModal('');setEtapaVariacao(2);
  }
  function mudarMetodoEscolha(metodo:MetodoEscolha){
    setVariacaoForm(v=>{
      if(!v || (v.atual.combinacaoAtiva && metodo==='unica'))return v;
      if(v.atual.combinacaoAtiva){
        const maximo=v.atual.maximoCombinacao||2;
        return {...v,atual:{...v.atual,metodo,minimo:1,maximo}};
      }
      const teto=metodo==='contador'?50:Math.max(1,v.atual.itens?.length||1);
      const maximo=metodo==='unica'?1:Math.min(Math.max(1,v.atual.maximo??1),teto);
      const minimo=metodo==='unica'?1:Math.min(v.atual.minimo??1,maximo);
      return {...v,atual:{...v.atual,metodo,minimo,maximo}};
    });
    setErroModal('');
  }
  function mudarCombinacao(ativo:boolean){
    setVariacaoForm(v=>{
      if(!v)return null;
      if(ativo){
        const maximo=v.atual.maximoCombinacao||2;
        const metodo=v.atual.metodo==='contador'?'contador':'multipla';
        return {...v,atual:{...v.atual,combinacaoAtiva:true,maximoCombinacao:maximo,metodo,minimo:1,maximo}};
      }
      return {...v,atual:{...v.atual,combinacaoAtiva:false,maximoCombinacao:undefined,minimo:1,maximo:1}};
    });
    setErroModal('');
  }
  function mudarMaximoCombinacao(n:number){
    setVariacaoForm(v=>v?{...v,atual:{...v.atual,combinacaoAtiva:true,maximoCombinacao:n,minimo:1,maximo:n}}:null);
    setErroModal('');
  }
  function salvarVariacao(){if(!variacaoForm)return;
    const novas=variacaoForm.nova?[...variacoes,variacaoForm.atual]:variacoes.map(v=>v.id===variacaoForm.atual.id?variacaoForm.atual:v);
    const falhas=[...validarVariacoes(novas),...validarItensVariacao(itens,novas)];
    if(falhas.length){setErroModal(falhas[0]);return;}
    onChange(novas,itens);setEtapaVariacao(1);if(variacaoForm.copia)setMensagem('Cópia criada no rascunho. Os preços desta variação são independentes.');setVariacaoForm(null);setConfirmarSaida(false);
  }
  function modoAutomatico(linksAtuais:VinculoItemDraft[]):'fixo'|'composicao'{
    return linksAtuais.some(li=>li.modo!=='incluso')?'composicao':'fixo';
  }
  function abrirItem(item:ItemInternoDraft,nova=false){
    const vinculo=links.find(li=>li.opcaoId===item.id) || {opcaoId:item.id,modo:'incluso' as const};
    setItemForm({inicial:copy(item),atual:copy(item),nova,vinculoAtual:copy(vinculo)});
    setErroModal('');setConfirmarSaida(false);
  }
  function campoPrecoItem(patch:Partial<VinculoItemDraft>){setItemForm(v=>v?{...v,vinculoAtual:{...v.vinculoAtual,...patch}}:null);setErroModal('');}
  function campoItem<K extends keyof ItemInternoDraft>(key:K,value:ItemInternoDraft[K]){setItemForm(v=>v?{...v,atual:{...v.atual,[key]:value}}:null);setErroModal('');}
  function salvarItem(){if(!itemForm||!ativa)return;
    if(['acrescimo','fracao'].includes(itemForm.vinculoAtual.modo)){
      setErroModal('Este item usa um preço antigo. Selecione Preço base ou informe o preço inteiro atualizado para continuar.');return;
    }
    if(itemForm.nova&&itens.some(o=>normalizarBusca(o.nome)===normalizarBusca(itemForm.atual.nome)&&o.nome.trim())){
      setErroModal('Já existe um item interno com esse nome. Para reaproveitar todos os itens, duplique uma variação pelo menu ⋯.');return;
    }
    const novos=itemForm.nova?[...itens,itemForm.atual]:itens.map(o=>o.id===itemForm.atual.id?itemForm.atual:o);
    const novasVariacoes=variacoes.map(v=>v.id===ativa.id?{
      ...v,itens:itemForm.nova?[...(v.itens||[]),itemForm.vinculoAtual]:(v.itens||[]).map(li=>li.opcaoId===itemForm.atual.id?itemForm.vinculoAtual:li),
    }:v);
    // O modo do grupo é derivado do preço de cada sabor; não existe seletor duplicado na pasta.
    novasVariacoes.forEach(v=>{if(v.id===ativa.id)v.precoModo=modoAutomatico(v.itens||[]);});
    const falhas=validarItensVariacao(novos,novasVariacoes);
    if(falhas.length){setErroModal(falhas[0]);return;}
    onChange(novasVariacoes,novos);setItemForm(null);setConfirmarSaida(false);setMensagem('Item atualizado.');
  }
  function pedirFechamento(){if(confirmarSaida){setConfirmarSaida(false);return;}if(alterado){setConfirmarSaida(true);return;}setVariacaoForm(null);setItemForm(null);setErroModal('');}
  function descartarModal(){setVariacaoForm(null);setEtapaVariacao(1);setItemForm(null);setConfirmarSaida(false);setErroModal('');}
  function confirmarExclusao(){if(!excluir)return;
    if(excluir.tipo==='variacao'){const novas=variacoes.filter(v=>v.id!==excluir.id);onChange(novas,itens.filter(o=>novas.some(v=>v.itens?.some(li=>li.opcaoId===o.id))));}
    else { // Remove apenas desta pasta; o cadastro permanece nas demais variações.
      if(!ativa)return;
      const novas=variacoes.map(v=>{
        if(v.id!==ativa.id)return v;
        const proximos=(v.itens||[]).filter(li=>li.opcaoId!==excluir.id);
        return {...v,itens:proximos,precoModo:modoAutomatico(proximos)};
      });
      onChange(novas,itens.filter(o=>novas.some(v=>v.itens?.some(li=>li.opcaoId===o.id))));
      setMensagem(`${excluir.nome} removido desta variação.`);
    }
    setExcluir(null);
  }
  function duplicar(v:VariacaoDraft){if(variacoes.length>=CARDAPIO_VARIACOES_MAX)return;
    const base=v.nome+' (cópia)';const nome=base.length<=45?base:'Cópia de '+v.nome.slice(0,35);
    const novo={...copy(v),id:crypto.randomUUID(),nome,itens:(v.itens||[]).map(o=>({...o}))};
    setVariacaoForm({inicial:copy(novo),atual:novo,nova:true,copia:true});
    setEtapaVariacao(1);setErroModal('');setConfirmarSaida(false);setMenu(null);
  }
  const header=<div ref={anchor} className="web-card__folder-anchor"><SectionHeader aside={pasta?undefined:<Button variant="secondary" disabled={variacoes.length>=CARDAPIO_VARIACOES_MAX}
    onClick={()=>abrirVariacao({...novaVariacao(crypto.randomUUID()),preco:''},true)}>+ Adicionar variação</Button>}>Variações do item</SectionHeader></div>;
  return <section className="web-card__variations">
    {header}
    {!ativa? <>
      <p className="web-card__help">Cada variação funciona como uma pasta. Abra para cadastrar sabores, cortes ou outros itens internos.</p>
      {ocorrencias.length>0&&<>
        <div className="web-card__variations-bulk-tools">
          <div className="web-card__variations-search"><TextField label="Buscar itens nas variações" value={buscaItensVariacoes}
            onChange={e=>{setBuscaItensVariacoes(e.target.value);setPaginaOcorrencias(0);}} placeholder="Ex.: Calabresa, Camarão"/></div>
          <Button variant="secondary" onClick={()=>{
            if(selecionandoOcorrencias)limparSelecaoOcorrencias();
            else {setSelecionandoOcorrencias(true);setMensagemOcorrencias('');setMenu(null);}
          }}>{selecionandoOcorrencias?'Cancelar seleção':'Selecionar itens'}</Button>
        </div>
        {selecionandoOcorrencias&&<div className="web-card__bulk-toolbar">
          <label className="web-card__bulk-all"><input type="checkbox" disabled={!ocorrenciasFiltradas.length}
            checked={ocorrenciasFiltradas.length>0&&ocorrenciasFiltradas.every(o=>selecionadasOcorrencias.includes(o.chave))}
            onChange={e=>selecionarOcorrenciasFiltradas(e.target.checked)}/>
            <span>{buscaItensVariacoes?'Selecionar resultados da busca':'Selecionar todos os itens das variações'}</span></label>
          <span className="web-card__bulk-count" role="status">{selecionadasParaEdicao.length} ocorrência(s) selecionada(s)</span>
          <Button variant="secondary" disabled={!selecionadasParaEdicao.length} onClick={()=>setSelecionadasOcorrencias([])}>Limpar seleção</Button>
          <Button disabled={!selecionadasParaEdicao.length} onClick={abrirEdicaoOcorrencias}>Editar selecionados</Button>
        </div>}
        {mostrarOcorrencias&&<div className="web-card__variation-results">
          <div className="web-card__variation-results-heading"><strong>Itens encontrados</strong>
            <span>{ocorrenciasFiltradas.length} ocorrência(s) em {new Set(ocorrenciasFiltradas.map(o=>o.variacaoId)).size} variação(ões)</span></div>
          {!ocorrenciasFiltradas.length?<p className="web-card__help">Nenhum item encontrado nas variações. Busque pelo nome do sabor ou do item interno.</p>:
            <div className="web-card__variation-result-list">{visiveisOcorrencias.map(o=><div key={o.chave}
              className={`web-card__variation-result${selecionandoOcorrencias&&selecionadasOcorrencias.includes(o.chave)?' web-card__variation-result--selected':''}`}>
              {selecionandoOcorrencias&&<label className="web-card__bulk-row-check"><input type="checkbox"
                aria-label={`Selecionar ${o.itemNome} em ${o.variacaoNome}`}
                checked={selecionadasOcorrencias.includes(o.chave)} onChange={e=>marcarOcorrencia(o.chave,e.target.checked)}/></label>}
              <div className="web-card__variation-result-name"><strong>{o.itemNome}</strong><span>{o.variacaoNome}</span></div>
              <span className="web-card__variation-result-price">{o.link.modo==='incluso'?`Preço base: ${dinheiro(o.variacaoPreco)}`:
                o.link.modo==='inteiro'?`Preço integral: ${dinheiro(o.link.valor||'')}`:'Preço antigo · revisar'}</span>
              {!selecionandoOcorrencias&&<Button variant="secondary" onClick={()=>irPasta(o.variacaoId)}>Abrir pasta</Button>}
            </div>)}</div>}
          {ocorrenciasFiltradas.length>POR_PAGINA&&<div className="web-card__options-pagination">
            <span>Página {Math.min(paginaOcorrencias,maxPaginaOcorrencias)+1} de {maxPaginaOcorrencias+1}</span>
            <div className="web-card__row-actions"><Button variant="secondary" disabled={paginaOcorrencias===0} onClick={()=>setPaginaOcorrencias(p=>Math.max(0,p-1))}>Anterior</Button>
              <Button variant="secondary" disabled={paginaOcorrencias>=maxPaginaOcorrencias} onClick={()=>setPaginaOcorrencias(p=>Math.min(maxPaginaOcorrencias,p+1))}>Próxima</Button></div>
          </div>}
        </div>}
      </>}
      {mensagemOcorrencias&&<p className="web-card__help" role="status">{mensagemOcorrencias}</p>}
      {!variacoes.length?<div className="web-card__question-empty">Nenhuma variação cadastrada. Adicione uma variação para definir preço base e itens internos.</div>:
        <div className="web-card__variation-list">{variacoes.map(v=><div className="web-card__variation-summary" key={v.id}>
          <Button variant="quiet" className="web-card__folder-open web-card__folder-open--reactive"
            onClick={()=>irPasta(v.id)} aria-label={`Abrir variação ${v.nome}`}><span className="web-card__folder-open-content">
            {v.imagemUrl?.startsWith('https://')?<img src={v.imagemUrl} loading="lazy" referrerPolicy="no-referrer" alt="" className="web-card__variation-thumb mobbi-image-cover"/>:
              <span className="web-card__variation-thumb web-card__variation-thumb--empty web-card__variation-thumb--symbol" aria-hidden="true">▤</span>}
            <span className="web-card__variation-summary-main"><strong>{v.nome}</strong><span>{[v.subtitulo,`${v.itens?.length||0} ${(v.itens?.length||0)===1?'opção cadastrada':'opções cadastradas'}`].filter(Boolean).join(' · ')}</span></span>
            <span className="web-card__folder-mobile-cta" aria-hidden="true">Abrir <span className="web-card__folder-mobile-cta-arrow">›</span></span>
              <span className="web-card__folder-chevron" aria-hidden="true">›</span></span>
          </Button>
          <span className="web-card__variation-price-inline"><strong>{dinheiro(v.preco)}</strong><small>Preço base</small></span>
          <Button variant="secondary" onClick={()=>abrirVariacao(v)}>Editar</Button>
          <div className="web-card__folder-menu">
            <Button variant="quiet" className="web-card__ellipsis" aria-label={`Mais opções de ${v.nome}`} aria-expanded={menu===v.id}
              onClick={()=>setMenu(menu===v.id?null:v.id)}>⋯</Button>
            {menu===v.id&&<div className="web-card__folder-popover" role="group" aria-label={`Ações de ${v.nome}`}>
              <Button variant="quiet" className="web-card__popover-action" onClick={()=>duplicar(v)} disabled={variacoes.length>=CARDAPIO_VARIACOES_MAX}>Duplicar</Button>
              <Button variant="danger" className="web-card__popover-action" onClick={()=>{setMenu(null);setExcluir({tipo:'variacao',id:v.id,nome:v.nome});}}>Excluir</Button>
            </div>}
          </div>
        </div>)}</div>}
    </> : <div className="web-card__folder-detail">
      <div className="web-card__folder-title">
        <Button variant="quiet" onClick={()=>{limparSelecao();setPasta(null);setMensagem('');}}>← Variações</Button>
        <div className="web-card__folder-title-main">
          <div className="web-card__folder-title-name"><h3>{ativa.nome}</h3>
            <Button variant="quiet" className="web-card__complement-pencil" aria-label={`Editar variação ${ativa.nome}`} title="Editar variação" onClick={()=>abrirVariacao(ativa)}>
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4.5-1 11-11a2.83 2.83 0 0 0-4-4l-11 11L4 20Z"/></svg>
            </Button>
          </div>
          <p>{ativa.subtitulo||'Itens desta variação'}</p>
        </div>
        <span className="web-card__variation-price-inline"><strong>{dinheiro(ativa.preco)}</strong><small>Preço base</small></span>
      </div>
      <div className="web-card__folder-config web-card__folder-config--compact">
        <div className="web-card__folder-config-head"><strong>Configuração de venda</strong>
          <span>{ativa.combinacaoAtiva
            ?`${METODOS.find(m=>m.value===(ativa.metodo||'multipla'))?.label||'Múltipla escolha'} · Combinação de até ${ativa.maximoCombinacao} opções por pedido`
            :`${METODOS.find(m=>m.value===(ativa.metodo||'unica'))?.label||'Escolha única'} · Mín. ${ativa.minimo??1} / Máx. ${ativa.maximo??1}`}</span>
        </div>

      </div>
      <div className="web-card__folder-list-heading">
        <div><strong>Itens desta variação</strong><p className="web-card__help">{links.length} {links.length===1?'item cadastrado':'itens cadastrados'}</p></div>
        <div className="web-card__bulk-heading-actions">
          {links.length>0&&<Button variant="secondary" onClick={()=>{
            if(selecionando)limparSelecao();else {setSelecionando(true);setMensagem('');setMenu(null);}
          }}>{selecionando?'Cancelar seleção':'Selecionar itens'}</Button>}
          {!selecionando&&<Button disabled={links.length>=CARDAPIO_ITENS_VARIACAO_MAX} onClick={()=>abrirItem(novoItemDaVariacao(crypto.randomUUID()),true)}>+ Adicionar item</Button>}
        </div>
      </div>
      {selecionando&&<div className="web-card__bulk-toolbar">
        <label className="web-card__bulk-all"><input type="checkbox" checked={idsDaBusca.length>0&&idsDaBusca.every(id=>selecionadosAqui.includes(id))}
          onChange={e=>selecionarResultados(e.target.checked)}/>
          <span>{busca?'Selecionar resultados da busca':'Selecionar todos os itens'}</span></label>
        <span className="web-card__bulk-count" role="status">{selecionadosAqui.length} selecionado(s)</span>
        <Button variant="secondary" disabled={!selecionadosAqui.length} onClick={()=>setSelecionados([])}>Limpar seleção</Button>
        <Button disabled={!selecionadosAqui.length} onClick={abrirEdicaoLote}>Editar selecionados</Button>
      </div>}
      {links.length>POR_PAGINA && <TextField label="Buscar itens cadastrados" value={busca} onChange={e=>{setBusca(e.target.value);setPagina(0);}} placeholder="Ex.: Camarão"/>}
      {mensagem&&<p className="web-card__help" role="status">{mensagem}</p>}
      {!links.length?<div className="web-card__question-empty">Nenhum item interno cadastrado. Clique em “Adicionar item” para começar com sabores, cortes ou outras opções.</div>:
        <div className="web-card__folder-items">{visiveis.map(({link,item})=><div key={link.opcaoId} className={`web-card__folder-item web-card__folder-item--compact${!selecionando?' web-card__folder-item--menu-only':''}${selecionando?' web-card__folder-item--selecting':''}${selecionando&&selecionadosAqui.includes(link.opcaoId)?' web-card__folder-item--selected':''}`}>
          {selecionando&&<label className="web-card__bulk-row-check"><input type="checkbox" checked={selecionadosAqui.includes(link.opcaoId)}
            aria-label={`Selecionar ${item!.nome}`} onChange={e=>marcarItem(link.opcaoId,e.target.checked)}/></label>}
          {item!.imagemUrl?<img src={item!.imagemUrl} referrerPolicy="no-referrer" loading="lazy" alt="" className="web-card__variation-thumb mobbi-image-cover"/>:
            <span className="web-card__variation-thumb web-card__variation-thumb--empty" aria-hidden="true">◫</span>}
          <div className="web-card__folder-item-info"><strong>{item!.nome}</strong><span>{item!.descricao||'Sem descrição'}</span></div>
          <span className="web-card__folder-item-price-summary">{link.modo==='incluso'?'Preço base':
            link.modo==='inteiro'?`Preço inteiro: ${dinheiro(link.valor||'')}`:'Preço antigo · revisar'}</span>
          {!selecionando&&<div className="web-card__row-actions web-card__row-actions--menu-only">
            <div className="web-card__folder-menu">
              <Button variant="quiet" className="web-card__ellipsis" aria-label={`Mais opções de ${item!.nome}`} aria-expanded={menu===`item:${link.opcaoId}`}
                aria-haspopup="true" onClick={()=>setMenu(menu===`item:${link.opcaoId}`?null:`item:${link.opcaoId}`)}>⋯</Button>
              {menu===`item:${link.opcaoId}`&&<div className="web-card__folder-popover" role="group" aria-label={`Ações de ${item!.nome}`}>
                <Button variant="quiet" className="web-card__popover-action" onClick={()=>{setMenu(null);abrirItem(item!);}}>Editar</Button>
                <Button variant="danger" className="web-card__popover-action" onClick={()=>{setMenu(null);setExcluir({tipo:'item',id:item!.id,nome:item!.nome});}}>Excluir</Button>
              </div>}
            </div></div>}
        </div>)}</div>}
      {lista.length>POR_PAGINA&&<div className="web-card__options-pagination"><span>{lista.length} itens · Página {Math.min(pagina,maxPagina)+1} de {maxPagina+1}</span>
        <div className="web-card__row-actions"><Button variant="secondary" disabled={pagina===0} onClick={()=>setPagina(p=>Math.max(0,p-1))}>Anterior</Button>
          <Button variant="secondary" disabled={pagina>=maxPagina} onClick={()=>setPagina(p=>Math.min(maxPagina,p+1))}>Próxima</Button></div></div>}
    </div>}
    {erro&&<ValidationSummary>{erro}</ValidationSummary>}
    <Modal open={modalOcorrencias&&!Boolean(ativa)} className="web-card__variation-modal web-card__variation-modal--bulk-compact"
      title={confirmarSaidaOcorrencias?'Alterações não aplicadas':'Editar preços dos itens selecionados'}
      onRequestClose={pedirFecharEdicaoOcorrencias}
      footer={confirmarSaidaOcorrencias?<><ContinueEditingButton onClick={()=>setConfirmarSaidaOcorrencias(false)}/>
        <Button variant="danger" onClick={()=>{setModalOcorrencias(false);setConfirmarSaidaOcorrencias(false);setErroOcorrencias('');}}>Descartar</Button></>:
        <><Button variant="secondary" onClick={pedirFecharEdicaoOcorrencias}>Cancelar</Button>
          <Button onClick={aplicarEdicaoOcorrencias} disabled={!acaoOcorrencias||(acaoOcorrencias==='definir-preco'&&(precoEmCentavos(precoOcorrencias)??0)<=0)}>Aplicar alterações</Button></>}
    >{confirmarSaidaOcorrencias?<InlineNotice>Há uma edição ainda não aplicada. Continue editando ou descarte apenas as alterações deste modal.</InlineNotice>:
      <div className="web-card__bulk-modal">
        {erroOcorrencias&&<ValidationSummary>{erroOcorrencias}</ValidationSummary>}
        <p className="web-card__bulk-summary"><strong>{selecionadasParaEdicao.length} ocorrência(s) selecionada(s)</strong> em {new Set(selecionadasParaEdicao.map(o=>o.variacaoId)).size} variação(ões). Apenas os preços dos itens escolhidos serão modificados.</p>
        <div className="web-card__variation-selected-list" aria-label="Itens e variações escolhidos">
          {selecionadasParaEdicao.slice(0,5).map(o=><span key={o.chave}>{o.itemNome} · {o.variacaoNome}</span>)}
          {selecionadasParaEdicao.length>5&&<span>e mais {selecionadasParaEdicao.length-5} ocorrência(s)</span>}
        </div>
        <SelectField label="O que deseja alterar?" value={acaoOcorrencias}
          options={[{value:'',label:'Selecione uma ação'},{value:'definir-preco',label:'Definir o mesmo preço integral para os selecionados'},
            {value:'usar-preco-base',label:'Usar preço base de cada variação'}]}
          onChange={e=>{setAcaoOcorrencias(e.target.value as 'definir-preco'|'usar-preco-base'|'');setErroOcorrencias('');}}/>
        {acaoOcorrencias==='definir-preco'&&<><TextField label="Preço integral de cada item (R$)" inputMode="numeric"
          maxLength={10} value={precoOcorrencias} onFocus={e=>e.currentTarget.select()}
          onChange={e=>{setPrecoOcorrencias(mascaraMoeda(e.target.value));setErroOcorrencias('');}} placeholder="Ex.: 100,00"/>
          <p className="web-card__help">Este valor é do item completo, não da fração. A Mobbi faz o cálculo proporcional na venda.</p></>}
        {acaoOcorrencias==='usar-preco-base'&&<InlineNotice>Cada ocorrência selecionada passará a usar o preço base de sua própria variação (M, G, F etc.).</InlineNotice>}
        <p className="web-card__help">As alterações entram no rascunho. Para gravar, salve o cadastro do item principal.</p>
      </div>}
    </Modal>
    <Modal open={editarLote&&Boolean(ativa)} className="web-card__variation-modal" title="Editar itens selecionados"
      onRequestClose={()=>{setEditarLote(false);setErroLote('');}}
      footer={<><Button variant="secondary" onClick={()=>setEditarLote(false)}>Cancelar</Button>
        <Button variant={acaoLote==='remover'?'danger':'primary'} onClick={aplicarLote} disabled={!acaoLote|| (acaoLote==='definir-preco'&&(precoEmCentavos(precoLote)??0)<=0)}>
          {acaoLote==='remover'?'Remover selecionados':'Aplicar alterações'}</Button></>}>
      <div className="web-card__bulk-modal">
        {erroLote&&<ValidationSummary>{erroLote}</ValidationSummary>}
        <p className="web-card__bulk-summary"><strong>{selecionadosAqui.length} itens selecionados</strong> · {quantBase} no preço base · {quantPersonalizado} personalizados{quantLegado?` · ${quantLegado} antigos`:''}</p>
        <SelectField label="O que deseja alterar?" value={acaoLote}
          options={[{value:'',label:'Selecione uma ação'},{value:'definir-preco',label:'Definir preço'},{value:'usar-preco-base',label:'Usar preço base'},{value:'remover',label:'Remover da variação'}]}
          onChange={e=>{setAcaoLote(e.target.value as AcaoLoteVariacao|'');setErroLote('');}}/>
        {acaoLote==='definir-preco'&&<>
          <TextField label="Preço inteiro para cada item (R$)" required autoFocus inputMode="numeric" maxLength={10}
            value={precoLote} onFocus={e=>e.currentTarget.select()}
            onChange={e=>{setPrecoLote(mascaraMoeda(e.target.value));setErroLote('');}} placeholder="Ex.: 70,00"/>
          <p className="web-card__help">Todos os {selecionadosAqui.length} itens receberão o mesmo preço integral, mesmo que hoje tenham preços diferentes ou usem o preço base.</p>
        </>}
        {acaoLote==='usar-preco-base'&&<InlineNotice>Os {selecionadosAqui.length} itens selecionados passarão a usar o preço base de {ativa?.nome}, sem preço individual.</InlineNotice>}
        {acaoLote==='remover'&&<InlineNotice>Os {selecionadosAqui.length} itens serão removidos apenas desta variação. Itens presentes em outras variações permanecerão disponíveis.</InlineNotice>}
        <p className="web-card__help">As alterações entram somente no rascunho e serão gravadas quando você salvar o cadastro principal.</p>
      </div>
    </Modal>
    <Modal open={Boolean(variacaoForm)&&!formandoPreco} className="web-card__variation-modal web-card__variation-modal--steps"
      title={confirmarSaida?'Alterações não salvas':variacaoForm?.copia?'Duplicar variação':variacaoForm?.nova?'Adicionar variação':'Editar variação'} onRequestClose={pedirFechamento}
      footer={confirmarSaida?<><ContinueEditingButton onClick={()=>setConfirmarSaida(false)}/><Button variant="danger" onClick={descartarModal}>Descartar</Button>{(etapaVariacao===2||!variacaoForm?.nova)&&<Button onClick={salvarVariacao}>{variacaoForm?.copia?'Salvar cópia':variacaoForm?.nova?'Salvar variação':'Salvar alterações'}</Button>}</>:
        !variacaoForm?.nova?<><Button variant="secondary" onClick={pedirFechamento}>Cancelar</Button><Button onClick={salvarVariacao}>Salvar alterações</Button></>:
        etapaVariacao===1?<><Button variant="secondary" onClick={pedirFechamento}>Cancelar</Button><Button onClick={continuarCadastroVariacao}>Continuar</Button></>:
        <><Button variant="secondary" onClick={()=>{setEtapaVariacao(1);setErroModal('');}}>Voltar</Button><Button onClick={salvarVariacao}>{variacaoForm?.copia?'Salvar cópia':'Salvar variação'}</Button></>}>
      {confirmarSaida?<InlineNotice>Salve a variação ou descarte as alterações do modal.</InlineNotice>:variacaoForm&&<div className="web-card__variation-editor">
        <div className="web-card__variation-steps" aria-label={variacaoForm.nova?'Etapas do cadastro da variação':'Abas de edição da variação'}
          role={variacaoForm.nova?undefined:'tablist'}>
          {variacaoForm.nova? <>
            <span className={etapaVariacao===1?'web-card__variation-step--current':'web-card__variation-step--done'} aria-current={etapaVariacao===1?'step':undefined}>1. Dados cadastrais</span>
            <span className={etapaVariacao===2?'web-card__variation-step--current':''} aria-current={etapaVariacao===2?'step':undefined}>2. Configuração de venda</span>
          </>:<>
            <button type="button" role="tab" aria-selected={etapaVariacao===1} aria-controls="mobbi-variacao-dados"
              className={etapaVariacao===1?'web-card__variation-step--current':''}
              onClick={()=>{setEtapaVariacao(1);setErroModal('');}}>Dados cadastrais</button>
            <button type="button" role="tab" aria-selected={etapaVariacao===2} aria-controls="mobbi-variacao-venda"
              className={etapaVariacao===2?'web-card__variation-step--current':''}
              onClick={()=>{setEtapaVariacao(2);setErroModal('');}}>Configuração de venda</button>
          </>}
        </div>
        {erroModal&&<ValidationSummary>{erroModal}</ValidationSummary>}
        {etapaVariacao===1?<div id="mobbi-variacao-dados" role={variacaoForm.nova?undefined:'tabpanel'} className="web-card__variation-fields">
          <TextField label="Título da variação" required autoFocus maxLength={45} value={variacaoForm.atual.nome} onChange={e=>campoVariacao('nome',e.target.value)} placeholder="Ex.: Grande"/>
          <TextField label="Subtítulo (opcional)" maxLength={120} value={variacaoForm.atual.subtitulo||''} onChange={e=>campoVariacao('subtitulo',e.target.value)} placeholder="Ex.: 8 fatias"/>
          <div className="web-card__price-field-with-button">
            <TextField label="Preço base (R$)" required inputMode="decimal" maxLength={10} value={variacaoForm.atual.preco} onFocus={e=>e.currentTarget.select()} onChange={e=>campoVariacao('preco',mascaraMoeda(e.target.value))} placeholder="80,00"/>
            {tipoProduto&&<Button variant="secondary" onClick={()=>setFormandoPreco(true)}>Formar preço</Button>}
          </div>
          {variacaoForm.copia&&<p className="web-card__help">Os itens internos serão copiados, preservando seus preços e vínculos.</p>}
        </div>:<div id="mobbi-variacao-venda" role={variacaoForm.nova?undefined:'tabpanel'} className="web-card__variation-fields">
          <p className="web-card__help">Defina como o cliente escolhe os itens desta variação. Os itens internos continuam sendo cadastrados dentro da pasta.</p>
          <div className="web-card__variation-sale-fields">
            <label className="web-card__combination-toggle"><input type="checkbox" checked={Boolean(variacaoForm.atual.combinacaoAtiva)} onChange={e=>mudarCombinacao(e.target.checked)}/><span>Permitir combinação de itens</span></label>
            <SelectField label="Método de escolha" value={variacaoForm.atual.metodo||'unica'}
              options={variacaoForm.atual.combinacaoAtiva?METODOS.filter(m=>m.value!=='unica'):METODOS}
              onChange={e=>mudarMetodoEscolha(e.target.value as MetodoEscolha)}/>
            {variacaoForm.atual.combinacaoAtiva?<>
              <SelectField label="Máximo de opções por combinação" value={String(variacaoForm.atual.maximoCombinacao||2)}
                options={Array.from({length:7},(_,i)=>({value:String(i+2),label:`${i+2} opções`}))}
                onChange={e=>mudarMaximoCombinacao(Number(e.target.value))}/>
              <p className="web-card__help">{variacaoForm.atual.metodo==='contador'
                ?'O cliente poderá repetir uma opção usando +/−. Cada unidade conta para o limite e para a divisão proporcional do preço.'
                :'O cliente marca opções diferentes. O valor integral de cada uma será dividido pela quantidade escolhida.'}</p>
            </>:<>
              <div className="web-card__variation-sale-limits">
                <SelectField label="Mínimo" value={String(variacaoForm.atual.minimo??1)}
                  options={Array.from({length:(variacaoForm.atual.maximo??1)+1},(_,i)=>({value:String(i),label:i===0?'0 (opcional)':String(i)}))}
                  onChange={e=>campoVariacao('minimo',Number(e.target.value))}/>
                <SelectField label="Máximo" value={String(variacaoForm.atual.maximo??1)}
                  disabled={(variacaoForm.atual.metodo||'unica')==='unica'}
                  options={Array.from({length:(variacaoForm.atual.metodo==='contador'?50:Math.max(1,variacaoForm.atual.itens?.length||1))},(_,i)=>({value:String(i+1),label:String(i+1)}))}
                  onChange={e=>setVariacaoForm(v=>v?{...v,atual:{...v.atual,maximo:Number(e.target.value),minimo:Math.min(v.atual.minimo??1,Number(e.target.value))}}:null)}/>
              </div>
              {!variacaoForm.atual.itens?.length&&<p className="web-card__help">Após cadastrar opções na pasta, você poderá aumentar o máximo de escolhas editando esta configuração.</p>}
            </>}
          </div>
        </div>}
      </div>}
    </Modal>
    <FormarPrecoModal open={formandoPreco&&Boolean(variacaoForm)} inicial={variacaoForm?.atual.formacaoPreco} onClose={()=>setFormandoPreco(false)}
      onApply={(preco,dados)=>{setVariacaoForm(v=>v?{...v,atual:{...v.atual,preco,formacaoPreco:dados}}:null);setFormandoPreco(false);}}/>
    <Modal open={Boolean(itemForm)} className="web-card__variation-modal" title={confirmarSaida?'Alterações não salvas':itemForm?.nova?'Adicionar item à variação':'Editar item interno'} onRequestClose={pedirFechamento}
      footer={confirmarSaida?<><ContinueEditingButton onClick={()=>setConfirmarSaida(false)}/><Button variant="danger" onClick={descartarModal}>Descartar</Button><Button onClick={salvarItem}>Salvar item</Button></>:
        <><Button variant="secondary" onClick={pedirFechamento}>Cancelar</Button><Button onClick={salvarItem}>Salvar item</Button></>}>
      {confirmarSaida?<InlineNotice>Salve o item interno ou descarte as alterações.</InlineNotice>:itemForm&&<div className="web-card__variation-editor">
        {erroModal&&<ValidationSummary>{erroModal}</ValidationSummary>}
        {!itemForm.nova&&<InlineNotice>Nome, descrição e imagem são compartilhados entre as variações que usam este item. Os preços são configurados separadamente em cada pasta.</InlineNotice>}
        <div className="web-card__folder-price-editor">
          <SelectField label="Preço deste item" value={['incluso','inteiro'].includes(itemForm.vinculoAtual.modo)?itemForm.vinculoAtual.modo:''}
            options={[...(!['incluso','inteiro'].includes(itemForm.vinculoAtual.modo)?[{value:'',label:'Selecione o novo formato de preço'}]:[]),...OPCOES_PRECO]}
            onChange={e=>campoPrecoItem(e.target.value==='incluso'?{modo:'incluso',valor:undefined}:{modo:'inteiro',valor:''})}/>
          {['acrescimo','fracao'].includes(itemForm.vinculoAtual.modo)&&<InlineNotice>Este item possui um preço cadastrado no formato antigo. Para evitar conversão incorreta, escolha Preço base ou informe o valor inteiro atualizado antes de salvar.</InlineNotice>}
          {itemForm.vinculoAtual.modo==='inteiro'&&<>
            <TextField label="Preço inteiro deste item (R$)" required inputMode="numeric" maxLength={10}
              value={itemForm.vinculoAtual.valor||''} onFocus={e=>e.currentTarget.select()}
              onChange={e=>campoPrecoItem({valor:mascaraMoeda(e.target.value)})} placeholder="Ex.: 100,00"/>
            <p className="web-card__help">Informe o preço total desta opção. Quando a venda permitir combinar opções, a Mobbi calculará os valores proporcionais automaticamente.</p>
          </>}
        </div>
        <TextField label="Título do item" required maxLength={80} value={itemForm.atual.nome} onChange={e=>campoItem('nome',e.target.value)} placeholder="Ex.: Camarão"/>
        <TextAreaField label="Descrição (opcional)" maxLength={350} rows={3} value={itemForm.atual.descricao} onChange={e=>campoItem('descricao',e.target.value)} placeholder="Ex.: camarão, queijo e temperos"/>
        <ImagemUrlField compact label="URL HTTPS da imagem (opcional)" value={itemForm.atual.imagemUrl} onChange={value=>campoItem('imagemUrl',value)}/>
      </div>}
    </Modal>
    <ConfirmDialog open={Boolean(excluir)&&!itemForm&&!variacaoForm} title={excluir?.tipo==='item'?'Excluir item':'Excluir variação'} destructive target={excluir?.nome}
      message={excluir?.tipo==='item'?'O item será removido somente desta variação ao salvar o cadastro. Em outras variações, continuará disponível.':'A variação será excluída ao salvar o cadastro. Itens compartilhados em outras variações serão preservados.'}
      confirmLabel={excluir?.tipo==='item'?'Excluir item':'Excluir variação'} onCancel={()=>setExcluir(null)} onConfirm={confirmarExclusao}/>
  </section>;
});
