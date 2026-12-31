import { MobbiAqua } from '@mobbi/ui';
import { useEffect, useMemo, useState } from 'react';
import { Button, InlineNotice, TextField, ValidationSummary, useToast } from '@mobbi/ui';
import { consultarItem, listarCategorias, resolverGruposDoItem, atualizarDisponibilidadeItem, type Item, type Categoria } from './cardapio.service';
import { CARDAPIO_HOME, exibirPreco, modalidadeDoItem, normalizarBusca, perguntasParaSalvar, statusDisponibilidade, type AlvoDisponibilidade, type DisponibilidadeCardapio, type PerguntaSalva, type VariacaoSalva } from './cardapio.model.mjs';
import { CardapioAcoesItem } from './CardapioAcoesItem';
import { MenuDisponibilidade } from './MenuDisponibilidade';
import { ModalDesativacao } from './ModalDesativacao';
import { useViradaDisponibilidade } from './useViradaDisponibilidade';
import { PreviaCardapioModal } from './PreviaCardapioModal';
import { useComanda } from '../comanda/ComandaContext';
import { irParaWeb } from './web-routes.mjs';

type Props={estabelecimentoId:string;itemId:string;podeExcluir:boolean};
function plural(qtd:number,singular:string,pluralForma:string){return `${qtd} ${qtd===1?singular:pluralForma}`;}
function tipoMetodo(metodo:string){return metodo==='unica'?'Escolha única':metodo==='multipla'?'Múltipla escolha':'Quantidade por opção';}
function valorLink(link:{modo:string;valorCentavos?:number},base:number){
  if(link.modo==='inteiro')return `Preço inteiro: ${exibirPreco(link.valorCentavos??base)}`;
  if(link.modo==='acrescimo')return `Acréscimo: ${exibirPreco(link.valorCentavos??0)}`;
  if(link.modo==='fracao')return `Fração: ${exibirPreco(link.valorCentavos??0)}`;
  return `Preço base: ${exibirPreco(base)}`;
}
function precoInicial(item:Item){return item.variacoes?.length?Math.min(...item.variacoes.map(v=>v.precoCentavos)):item.precoCentavos;}

function FotoItem({url,nome,classe=''}:{url:string;nome:string;classe?:string}){
  const [falhou,setFalhou]=useState(false);
  useEffect(()=>setFalhou(false),[url]);
  if(!url || falhou)return <div className={`web-card__detail-no-photo ${classe}`} role="img" aria-label="Item sem foto"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 5-5 4 4 3-3 4 4"/></svg><span>Sem foto</span></div>;
  return <img className={`web-card__detail-photo mobbi-image-cover ${classe}`} src={url} alt={`Foto de ${nome}`} loading="lazy" onError={()=>setFalhou(true)}/>;
}

type Alternar=(alvos:AlvoDisponibilidade[],ativo:boolean,modo?:'manual'|'hoje',fuso?:string)=>Promise<void>;
function Situacao({estado,alvo,mostrarAtivo=false,agora}:{estado:DisponibilidadeCardapio|undefined;alvo:AlvoDisponibilidade;mostrarAtivo?:boolean;agora?:Date}){
  const status=statusDisponibilidade(estado,alvo,agora);
  if(status.efetivo)return mostrarAtivo?<span className="web-card__availability-label web-card__availability-label--active">Ativo</span>:null;
  const motivo=estado?.item===false?'pelo item':alvo.tipo==='sabor'?'pela variação':'pelo complemento';
  return <span className="web-card__availability-label" title={status.herdado?'Disponibilidade herdada; o estado próprio foi preservado.':'Desativado individualmente'}>
    {status.herdado?`Indisponível ${motivo}`:'Desativado'}
  </span>;
}
function Variacao({variacao,opcoes,indice,estado,ocupado,onAlternar,estabelecimentoId,agora}:{variacao:VariacaoSalva;opcoes:Item['opcoesVariacao'];indice:number;estado:DisponibilidadeCardapio|undefined;ocupado:boolean;onAlternar:Alternar;estabelecimentoId:string;agora:Date}){
  const sabores=(variacao.itens||[]).map(v=>({v,item:(opcoes||[]).find(o=>o.id===v.opcaoId)}));
  const alvo:AlvoDisponibilidade={tipo:'variacao',id:variacao.id};
  const disponivel=statusDisponibilidade(estado,alvo,agora).proprio;
  return <details className="web-card__detail-accordion" open={indice===0}>
    <summary className="web-card__detail-accordion-title">
      <span className="web-card__detail-accordion-arrow" aria-hidden="true"><svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 8 5 5 5-5"/></svg></span>
      <span className="web-card__detail-accordion-main"><span className="web-card__title-with-status"><strong>{variacao.nome}</strong><Situacao estado={estado} alvo={alvo} agora={agora}/></span>
        <small>{variacao.combinacaoAtiva?`Combinação de até ${variacao.maximoCombinacao||variacao.maximo||2} sabores`:(variacao.metodo==='multipla'?`Até ${variacao.maximo||1} opções`:variacao.metodo==='contador'?'Escolha por quantidade':'Escolha individual')} · {plural(sabores.length,'sabor','sabores')}</small></span>
      <span className="web-card__detail-variation-price">{exibirPreco(variacao.precoCentavos)}</span>
      <MenuDisponibilidade nome={variacao.nome} ativo={disponivel} estabelecimentoId={estabelecimentoId} desabilitado={ocupado} onAlternar={(modo,fuso)=>onAlternar([alvo],!disponivel,modo,fuso)}/>
    </summary>
    {variacao.subtitulo && <p className="web-card__detail-subtitle">{variacao.subtitulo}</p>}
    {sabores.length?<div className="web-card__detail-options" role="list" aria-label={`Sabores da variação ${variacao.nome}`}>
      {sabores.map(({v,item})=>{
        const sabor:AlvoDisponibilidade={tipo:'sabor',paiId:variacao.id,id:v.opcaoId};
        const ativo=statusDisponibilidade(estado,sabor,agora).proprio;
        return <div className="web-card__detail-option" role="listitem" key={v.opcaoId}>
          <div className="web-card__detail-option-text"><span className="web-card__title-with-status"><strong>{item?.nome||'Sabor não encontrado'}</strong><Situacao estado={estado} alvo={sabor} agora={agora}/></span>{item?.descricao&&<small>{item.descricao}</small>}</div>
          <div className="web-card__availability-option-actions"><span className="web-card__detail-option-price">{valorLink(v,variacao.precoCentavos)}</span>
            <MenuDisponibilidade nome={`${item?.nome||'Sabor'} (${variacao.nome})`} ativo={ativo} estabelecimentoId={estabelecimentoId} desabilitado={ocupado} onAlternar={(modo,fuso)=>onAlternar([sabor],!ativo,modo,fuso)}/>
          </div>
        </div>;
      })}
    </div>:<p className="web-card__detail-empty">Nenhum sabor interno cadastrado nesta variação.</p>}
  </details>;
}

function Complemento({pergunta,variacoes,estado,ocupado,onAlternar,estabelecimentoId,agora}:{pergunta:PerguntaSalva;variacoes:VariacaoSalva[];estado:DisponibilidadeCardapio|undefined;ocupado:boolean;onAlternar:Alternar;estabelecimentoId:string;agora:Date}){
  const regras=Object.entries(pergunta.regrasVariacao||{});
  const alvo:AlvoDisponibilidade={tipo:'complemento',id:pergunta.id};
  const disponivel=statusDisponibilidade(estado,alvo,agora).proprio;
  return <details className="web-card__detail-accordion" open>
    <summary className="web-card__detail-accordion-title">
      <span className="web-card__detail-accordion-arrow" aria-hidden="true"><svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 8 5 5 5-5"/></svg></span>
      <span className="web-card__detail-accordion-main"><span className="web-card__title-with-status"><strong>{pergunta.titulo}</strong><Situacao estado={estado} alvo={alvo} agora={agora}/></span>
        <small>{pergunta.obrigatoria?'Obrigatório':'Opcional'} · {tipoMetodo(pergunta.metodo)} · Mín. {pergunta.minimo} / Máx. {pergunta.maximo}</small></span>
      <span className="web-card__detail-count">{plural(pergunta.opcoes.length,'opção','opções')}</span>
      <MenuDisponibilidade nome={pergunta.titulo} ativo={disponivel} estabelecimentoId={estabelecimentoId} desabilitado={ocupado} onAlternar={(modo,fuso)=>onAlternar([alvo],!disponivel,modo,fuso)}/>
    </summary>
    {pergunta.subtitulo && <p className="web-card__detail-subtitle">{pergunta.subtitulo}</p>}
    <div className="web-card__detail-options" role="list" aria-label={`Opções de ${pergunta.titulo}`}>
      {pergunta.opcoes.map(o=>{
        const opcao:AlvoDisponibilidade={tipo:'opcaoComplemento',paiId:pergunta.id,id:o.id};
        const ativa=statusDisponibilidade(estado,opcao,agora).proprio;
        return <div className="web-card__detail-option" role="listitem" key={o.id}>
          {o.imagemUrl?.startsWith('https://')&&<img className="web-card__detail-option-thumb" src={o.imagemUrl} loading="lazy" referrerPolicy="no-referrer" alt=""/>}
          <div className="web-card__detail-option-text"><span className="web-card__title-with-status"><strong>{o.nome}</strong><Situacao estado={estado} alvo={opcao} agora={agora}/></span>{o.descricao&&<small>{o.descricao}</small>}</div>
          <div className="web-card__availability-option-actions"><span className="web-card__detail-option-price">{o.acrescimoCentavos>0?`+ ${exibirPreco(o.acrescimoCentavos)}`:'Sem acréscimo'}</span>
            <MenuDisponibilidade nome={o.nome} ativo={ativa} estabelecimentoId={estabelecimentoId} desabilitado={ocupado} onAlternar={(modo,fuso)=>onAlternar([opcao],!ativa,modo,fuso)}/>
          </div>
        </div>;
      })}
    </div>
    {regras.length>0 && <details className="web-card__detail-overrides">
      <summary>Regras específicas por variação ({regras.length})</summary>
      <div className="web-card__detail-overrides-content">{regras.map(([id,regra])=><div key={id}>
        <strong>{variacoes.find(v=>v.id===id)?.nome||'Variação não encontrada'}</strong>
        <small>{regra.maximo===undefined?'Máximo padrão':`Máximo: ${regra.maximo}`}</small>
        {Object.entries(regra.opcoes||{}).map(([opcaoId,ajuste])=><p key={opcaoId}>{pergunta.opcoes.find(o=>o.id===opcaoId)?.nome||'Opção não encontrada'}: {ajuste.modo==='indisponivel'?'Indisponível':ajuste.modo==='incluso'?'Incluso':ajuste.modo==='padrao'?'Padrão':ajuste.modo==='acrescimo'?`+ ${exibirPreco(ajuste.valorCentavos||0)}`:ajuste.modo==='fracao'?`Fração ${exibirPreco(ajuste.valorCentavos||0)}`:ajuste.modo}</p>)}
      </div>)}</div>
    </details>}
  </details>;
}

export function CardapioItemDetalhe({estabelecimentoId,itemId,podeExcluir}:Props){
  const toast=useToast();
  const [buscaSabor,setBuscaSabor]=useState('');
  const [modalModo,setModalModo]=useState<'previa'|'comanda'|null>(null);
  const comanda=useComanda();
  const [alterando,setAlterando]=useState(false);
  const [alvosDesativacao,setAlvosDesativacao]=useState<AlvoDisponibilidade[]>([]);
  const [item,setItem]=useState<Item|null>(null);
  const [categorias,setCategorias]=useState<Categoria[]>([]);
  const [perguntas,setPerguntas]=useState<PerguntaSalva[]>([]);
  const [avisoGrupos,setAvisoGrupos]=useState('');
  const [carregando,setCarregando]=useState(true);
  const [erro,setErro]=useState('');
  useEffect(()=>{
    let live=true;setCarregando(true);setErro('');setAvisoGrupos('');setItem(null);
    void (async()=>{
      try{
        const registro=await consultarItem(estabelecimentoId,itemId);
        if(!live)return;
        if(!registro){setErro('Item não encontrado.');return;}
        setItem(registro);
        setPerguntas(registro.perguntas||[]);
        // Falha na biblioteca nunca impede visualizar os dados que já estão gravados no item.
        if(registro.perguntas?.some(p=>p.grupoId)){
          try{
            const resolvidas=await resolverGruposDoItem(estabelecimentoId,registro.perguntas);
            if(live){setPerguntas(perguntasParaSalvar(resolvidas.perguntas,modalidadeDoItem(registro)));
            if(resolvidas.ausentes.length)setAvisoGrupos('Um complemento compartilhado não foi encontrado. Exibindo dados disponíveis.');}
          }catch{if(live)setAvisoGrupos('Não foi possível atualizar os complementos compartilhados. Exibindo os dados salvos no item.');}
        }
      }catch(e){if(live)setErro(e instanceof Error?e.message:'Falha ao consultar o item.');}
      finally{if(live)setCarregando(false);}
    })();
    void listarCategorias(estabelecimentoId).then(r=>{if(live)setCategorias(r.categorias);}).catch(()=>undefined);
    return ()=>{live=false;};
  },[estabelecimentoId,itemId]);
  const itemPrevia=useMemo(()=>item?{...item,perguntas}:null,[item,perguntas]);
  const categoria=useMemo(()=>categorias.find(c=>c.id===item?.categoriaId)?.nome|| (item?.categoriaId?'Categoria não carregada':'Sem categoria'),[categorias,item?.categoriaId]);
  const resultados=useMemo(()=>{
    if(!item||!buscaSabor.trim())return [];
    const termo=normalizarBusca(buscaSabor);
    return (item.variacoes||[]).flatMap(v=>(v.itens||[]).flatMap(link=>{
      const sabor=item.opcoesVariacao?.find(o=>o.id===link.opcaoId);
      if(!normalizarBusca(`${v.nome} ${sabor?.nome||''}`).includes(termo))return [];
      return [{variacao:v,sabor,link,alvo:{tipo:'sabor',paiId:v.id,id:link.opcaoId} as AlvoDisponibilidade}];
    }));
  },[item,buscaSabor]);
  const agora=useViradaDisponibilidade([item?.disponibilidade]);
  async function alternar(alvos:AlvoDisponibilidade[],ativo:boolean,modo:'manual'|'hoje'='manual',fuso=''){
    if(alterando||!alvos.length)return;
    setAlterando(true);
    try{
      const novo=await atualizarDisponibilidadeItem(estabelecimentoId,itemId,alvos,ativo,modo,fuso);
      setItem(novo);
      toast.success(alvos.length>1?`${alvos.length} ocorrências ${ativo?'reativadas':'desativadas'}.`:`${ativo?'Reativado':'Desativado'} com sucesso.`);
    }catch(e){
      const codigo=typeof e==='object'&&e!==null&&'code' in e?String(e.code):'';
      const mensagem=codigo==='permission-denied'?'As Rules não autorizaram a alteração de disponibilidade.':e instanceof Error?e.message:'Não foi possível salvar a disponibilidade.';
      toast.error(mensagem);throw new Error(mensagem);
    }finally{setAlterando(false);}
  }
  const preco=item?precoInicial(item):0;
  return <div className="web-card web-card__detail-page">
    <div className="web-card__detail-topbar">
      <nav className="web-card__detail-breadcrumb" aria-label="Caminho da página"><button type="button" onClick={()=>irParaWeb(CARDAPIO_HOME)}>Cardápio</button><span aria-hidden="true">/</span><span>{item?.nome||'Detalhes'}</span></nav>
      <Button variant="secondary" onClick={()=>irParaWeb(CARDAPIO_HOME)}>Voltar</Button>
    </div>
    <MobbiAqua ativo={carregando} duracaoMinimaMs={500} interromper={!!erro}/>
    {carregando?<div className="web-card__panel" aria-busy="true"/>
    :erro || !item?<div className="web-card__panel"><ValidationSummary>{erro||'Item não encontrado.'}</ValidationSummary></div>
    :<>
      <header className="web-card__detail-hero">
        <FotoItem url={item.imagemUrl} nome={item.nome} classe="web-card__detail-hero-photo"/>
        <div className="web-card__detail-hero-text"><div className="web-card__title-with-status"><h1>{item.nome}</h1><Situacao estado={item.disponibilidade} alvo={{tipo:'item'}} mostrarAtivo agora={agora}/></div><p>{item.tipo==='menu'?'Item Menu':'Item Produto'} · {categoria}</p>
          <div className="web-card__detail-price"><span>{item.variacoes?.length?'A partir de':'Preço'}</span><strong>{exibirPreco(preco)}</strong></div>
        </div>
        <div className="web-card__detail-hero-actions">
          <CardapioAcoesItem estabelecimentoId={estabelecimentoId} id={item.id} nome={item.nome} podeExcluir={podeExcluir} mobileMenuEdit ativo={statusDisponibilidade(item.disponibilidade,{tipo:'item'},agora).proprio} bloqueado={alterando} onAlterado={setItem} onExcluido={()=>irParaWeb(CARDAPIO_HOME)}/>
          <div className="web-card__detail-preview-button">
            <Button onClick={()=>setModalModo('comanda')} disabled={!statusDisponibilidade(item.disponibilidade,{tipo:'item'},agora).efetivo}>+ Adicionar</Button>
            <Button variant="secondary" onClick={()=>setModalModo('previa')}>Visualizar prévia</Button>
          </div>
        </div>
      </header>
      <PreviaCardapioModal open={modalModo!==null} modo={modalModo||'previa'} item={itemPrevia} onClose={()=>setModalModo(null)}
        onAdicionar={linha=>{
          try{
            comanda.adicionar({itemId:item.id,quantidade:linha.quantidade,variacaoId:linha.variacaoId,
              sabores:linha.sabores,selecao:linha.selecao,nome:item.nome,imagemUrl:item.imagemUrl,
              variacaoNome:linha.variacaoNome,resumo:linha.resumo,unitarioCentavos:linha.unitarioCentavos});
            setModalModo(null);toast.success('Produto adicionado ao pedido.');
          }catch(e){toast.error(e instanceof Error?e.message:'Não foi possível adicionar ao pedido.');}
        }}/>

      <ModalDesativacao open={alvosDesativacao.length>0} nome="Resultados da pesquisa" quantidade={alvosDesativacao.length} estabelecimentoId={estabelecimentoId}
        onCancel={()=>setAlvosDesativacao([])} onConfirm={async(modo,fuso)=>{await alternar(alvosDesativacao,false,modo,fuso);setAlvosDesativacao([]);}}/>
      <div className="web-card__detail-layout">
        <main className="web-card__detail-main">
          <section className="web-card__detail-section"><h2>Descrição</h2><p className="web-card__detail-description">{item.descricao||'Sem descrição cadastrada.'}</p></section>
          <section className="web-card__detail-section"><div className="web-card__detail-title-row"><h2>Variações e sabores</h2><span>{plural(item.variacoes?.length||0,'variação','variações')}</span></div>
            {Boolean(item.variacoes?.length) && <div className="web-card__availability-search">
              <TextField label="Pesquisar sabores ou variações" value={buscaSabor} maxLength={100} onChange={e=>setBuscaSabor(e.target.value)} placeholder="Ex.: Camarão, Grande"/>
              {buscaSabor.trim() && <div className="web-card__availability-results">
                <div className="web-card__availability-results-header"><span>{plural(resultados.length,'ocorrência encontrada','ocorrências encontradas')}</span>
                  {resultados.length>0&&<div className="web-card__availability-batch">
                    <Button variant="secondary" disabled={alterando||resultados.every(r=>!statusDisponibilidade(item.disponibilidade,r.alvo,agora).proprio)} onClick={()=>setAlvosDesativacao(resultados.map(r=>r.alvo))}>Desativar resultados</Button>
                    <Button variant="secondary" disabled={alterando||resultados.every(r=>statusDisponibilidade(item.disponibilidade,r.alvo,agora).proprio)} onClick={()=>void alternar(resultados.map(r=>r.alvo),true).catch(()=>undefined)}>Reativar resultados</Button>
                  </div>}
                </div>
                {resultados.map(r=>{
                  const ativo=statusDisponibilidade(item.disponibilidade,r.alvo,agora).proprio;
                  return <div className="web-card__availability-result" key={`${r.variacao.id}:${r.link.opcaoId}`}>
                    <span className="web-card__title-with-status"><strong>{r.sabor?.nome||'Sabor não encontrado'} · {r.variacao.nome}</strong><Situacao estado={item.disponibilidade} alvo={r.alvo} agora={agora}/></span>
                    <MenuDisponibilidade nome={`${r.sabor?.nome||'Sabor'} (${r.variacao.nome})`} ativo={ativo} estabelecimentoId={estabelecimentoId} desabilitado={alterando} onAlternar={(modo,fuso)=>alternar([r.alvo],!ativo,modo,fuso)}/>
                  </div>;
                })}
              </div>}
            </div>}
            {item.variacoes?.length?item.variacoes.map((v,i)=><Variacao key={v.id} variacao={v} opcoes={item.opcoesVariacao} indice={i} estado={item.disponibilidade} ocupado={alterando} onAlternar={alternar} estabelecimentoId={estabelecimentoId} agora={agora}/>)
              :<div className="web-card__detail-single-price">Item único · <strong>{exibirPreco(item.precoCentavos)}</strong></div>}
          </section>
          <section className="web-card__detail-section"><div className="web-card__detail-title-row"><h2>Complementos</h2><span>{plural(perguntas.length,'grupo','grupos')}</span></div>
            {avisoGrupos && <InlineNotice>{avisoGrupos}</InlineNotice>}
            {perguntas.length?perguntas.map(p=><Complemento key={p.id} pergunta={p} variacoes={item.variacoes||[]} estado={item.disponibilidade} ocupado={alterando} onAlternar={alternar} estabelecimentoId={estabelecimentoId} agora={agora}/>)
              :<p className="web-card__detail-empty">Este item não possui complementos.</p>}
          </section>
        </main>
        <aside className="web-card__detail-aside"><h2>Resumo comercial</h2>
          <div className="web-card__detail-primary"><small>{item.variacoes?.length?'Preço inicial':'Preço do item'}</small><strong>{exibirPreco(preco)}</strong></div>
          <dl><div><dt>Tipo</dt><dd>{item.tipo==='menu'?'Item Menu':'Item Produto'}</dd></div><div><dt>Categoria</dt><dd>{categoria}</dd></div>
            <div><dt>Variações</dt><dd>{item.variacoes?.length||0}</dd></div><div><dt>Sabores</dt><dd>{item.opcoesVariacao?.length||0}</dd></div>
            <div><dt>Complementos</dt><dd>{perguntas.length}</dd></div></dl>
          <p className="web-card__detail-help">O valor da venda depende da variação, dos sabores e dos complementos escolhidos. Os totais serão calculados no módulo de Pedidos.</p>
        </aside>
      </div>
    </>}
  </div>;
}
