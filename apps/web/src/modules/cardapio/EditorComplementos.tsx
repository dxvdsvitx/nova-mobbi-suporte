import { memo, useEffect, useMemo, useState } from 'react';
import { Button, CheckboxField, ConfirmDialog, ContinueEditingButton, InlineNotice, Modal, SectionHeader, SelectField, TextField, ValidationSummary } from '@mobbi/ui';
import { ImagemUrlField } from './ImagemUrlField';
import { CARDAPIO_OPCOES_MAX, CARDAPIO_PERGUNTAS_MAX, CARDAPIO_UNIDADES_MAX,
  novaOpcao, novaPergunta, normalizarBusca, precoEmCentavos, mascaraMoeda, exibirPreco, limparRegrasVariacoes,
  type MetodoEscolha, type OpcaoDraft, type PerguntaDraft, type VariacaoDraft } from './cardapio.model.mjs';

const METODOS=[{value:'unica',label:'Escolha única'},{value:'multipla',label:'Múltipla escolha'},{value:'contador',label:'Contador de unidades (− 1 +)'}];
const POR_PAGINA=12;
type EditorGrupo={inicial:PerguntaDraft;atual:PerguntaDraft;nova:boolean};
type EditorOpcao={inicial:OpcaoDraft;atual:OpcaoDraft;nova:boolean};
type Exclusao={tipo:'grupo'|'opcao';id:string;nome:string};
const clonar=<T,>(v:T):T=>structuredClone(v);
/** Mínimo e máximo limitam escolhas no pedido, não o número de alternativas cadastradas. */
function ajustarLimiteCadastro(pergunta:PerguntaDraft,changes:Partial<PerguntaDraft>):PerguntaDraft {
  const p={...pergunta,...changes};
  if(p.metodo==='unica')return {...p,minimo:p.obrigatoria?1:0,maximo:1};
  const teto=CARDAPIO_UNIDADES_MAX;
  const maximo=Math.max(1,Math.min(Number.isInteger(p.maximo)?p.maximo:1,teto));
  const minimo=p.obrigatoria?Math.max(1,Math.min(Number.isInteger(p.minimo)?p.minimo:1,maximo)):0;
  return {...p,minimo,maximo};
}

/** Grupo primeiro, opções depois. Modais só alteram o rascunho do item; não gravam Firestore. */
export const EditorComplementos = memo(function EditorComplementos({perguntas,variacoes,onChange,modalidade,erros={},abrirErro=0}:{
  perguntas:PerguntaDraft[];variacoes:VariacaoDraft[];modalidade:'unico'|'variavel';onChange:(perguntas:PerguntaDraft[])=>void;
  erros?:Record<string,string>;abrirErro?:number;
}) {
  const [pasta,setPasta]=useState<string|null>(null);
  const [grupoForm,setGrupoForm]=useState<EditorGrupo|null>(null);
  const [opcaoForm,setOpcaoForm]=useState<EditorOpcao|null>(null);
  const [erro,setErro]=useState('');
  const [confirmarSaida,setConfirmarSaida]=useState(false);
  const [excluir,setExcluir]=useState<Exclusao|null>(null);
  const [menu,setMenu]=useState<string|null>(null);
  const [busca,setBusca]=useState('');
  const [pagina,setPagina]=useState(0);
  const [mensagem,setMensagem]=useState('');
  const grupo=perguntas.find(p=>p.id===pasta);
  const opcoes=grupo?.opcoes||[];
  const filtradas=useMemo(()=>opcoes.filter(o=>normalizarBusca(o.nome).includes(normalizarBusca(busca))),[opcoes,busca]);
  const ultimaPagina=Math.max(0,Math.ceil(filtradas.length/POR_PAGINA)-1);
  const exibidas=filtradas.slice(Math.min(pagina,ultimaPagina)*POR_PAGINA,(Math.min(pagina,ultimaPagina)+1)*POR_PAGINA);
  const alterado=Boolean((grupoForm&&JSON.stringify(grupoForm.inicial)!==JSON.stringify(grupoForm.atual))||
    (opcaoForm&&JSON.stringify(opcaoForm.inicial)!==JSON.stringify(opcaoForm.atual)));
  useEffect(()=>{if(pasta&&!perguntas.some(p=>p.id===pasta))setPasta(null);},[pasta,perguntas]);
  useEffect(()=>{if(!abrirErro)return;const p=perguntas.find(v=>erros[v.id]);if(p){setPasta(p.id);setBusca('');setPagina(0);}},[abrirErro]);
  useEffect(()=>{if(!menu)return;
    const fecharMenu=(event:PointerEvent)=>{if(!(event.target instanceof Element)||!event.target.closest('.web-card__folder-menu'))setMenu(null);};
    const esc=(event:KeyboardEvent)=>{if(event.key==='Escape')setMenu(null);};
    document.addEventListener('pointerdown',fecharMenu);document.addEventListener('keydown',esc);
    return ()=>{document.removeEventListener('pointerdown',fecharMenu);document.removeEventListener('keydown',esc);};
  },[menu]);

  function entrar(id:string){setPasta(id);setBusca('');setPagina(0);setMenu(null);setMensagem('');}
  function abrirGrupo(p:PerguntaDraft,nova=false){setGrupoForm({inicial:clonar(p),atual:clonar(p),nova});setErro('');setConfirmarSaida(false);setMenu(null);}
  function alterarGrupo(changes:Partial<PerguntaDraft>){setGrupoForm(f=>f?{...f,atual:ajustarLimiteCadastro(f.atual,changes)}:null);setErro('');}
  function abrirOpcao(o:OpcaoDraft,nova=false){
    if(nova&&grupo&&grupo.opcoes.length>=CARDAPIO_OPCOES_MAX){
      setMensagem(`Limite técnico de ${CARDAPIO_OPCOES_MAX} alternativas cadastradas neste complemento.`);return;
    }
    setOpcaoForm({inicial:clonar(o),atual:clonar(o),nova});setErro('');setConfirmarSaida(false);setMenu(null);
  }
  function alterarOpcao(changes:Partial<OpcaoDraft>){setOpcaoForm(f=>f?{...f,atual:{...f.atual,...changes}}:null);setErro('');}
  function atualizarGrupo(p:PerguntaDraft){onChange(limparRegrasVariacoes(perguntas.map(g=>g.id===p.id?p:g),variacoes));}
  function salvarGrupo(){if(!grupoForm)return;
    const p=grupoForm.atual;
    if(p.titulo.trim().length<2||p.titulo.trim().length>100){setErro('Informe um título de 2 a 100 caracteres.');return;}
    if((p.subtitulo||'').length>160){setErro('O subtítulo deve ter até 160 caracteres.');return;}
    if(!Number.isInteger(p.minimo)||!Number.isInteger(p.maximo)||p.minimo<0||p.maximo<1||p.maximo>CARDAPIO_UNIDADES_MAX||p.minimo>p.maximo){setErro('Revise os limites de seleção.');return;}
    if(p.obrigatoria&&p.minimo<1){setErro('Um complemento obrigatório precisa ter mínimo 1.');return;}
    if(p.metodo==='unica'&&p.maximo!==1){setErro('Escolha única deve ter máximo 1.');return;}
    const mudou=JSON.stringify(grupoForm.inicial)!==JSON.stringify(p);
    const atualizado={...p,titulo:p.titulo.trim(),subtitulo:p.subtitulo?.trim()};
    // Complemento legado compartilhado: editar faz cópia local, sem propagação inesperada.
    if(mudou&&atualizado.grupoId){delete atualizado.grupoId;delete atualizado.syncGrupo;}
    if(grupoForm.nova)onChange([...perguntas,atualizado]);else atualizarGrupo(atualizado);
    setPasta(grupoForm.nova?null:atualizado.id);setGrupoForm(null);setConfirmarSaida(false);
    setMensagem(grupoForm.nova?'Complemento criado. Abra o grupo quando quiser adicionar as opções.':'Complemento atualizado.');
  }
  function salvarOpcao(){if(!opcaoForm||!grupo)return;
    if(opcaoForm.nova&&grupo.opcoes.length>=CARDAPIO_OPCOES_MAX){
      setErro(`Limite técnico de ${CARDAPIO_OPCOES_MAX} alternativas cadastradas neste complemento.`);return;
    }
    const o=opcaoForm.atual;const nome=o.nome.trim();const imagem=(o.imagemUrl||'').trim();const descricao=(o.descricao||'').trim();
    if(nome.length<1||nome.length>80){setErro('Informe um nome de até 80 caracteres.');return;}
    if(grupo.opcoes.some(x=>x.id!==o.id&&normalizarBusca(x.nome)===normalizarBusca(nome))){setErro('Já existe uma opção com este nome neste complemento.');return;}
    if(precoEmCentavos(o.acrescimo)===null){setErro('Informe um acréscimo válido, por exemplo 3,00.');return;}
    if(descricao.length>160){setErro('A descrição deve ter até 160 caracteres.');return;}
    if(imagem&&(!/^https:\/\/[^\s]+$/i.test(imagem)||imagem.length>500)){setErro('Informe uma imagem HTTPS válida de até 500 caracteres.');return;}
    const atualizada={...o,nome,descricao,imagemUrl:imagem};
    const novas=opcaoForm.nova?[...grupo.opcoes,atualizada]:grupo.opcoes.map(x=>x.id===o.id?atualizada:x);
    let proximo=ajustarLimiteCadastro(grupo,{opcoes:novas});
    if(proximo.grupoId){proximo={...proximo};delete proximo.grupoId;delete proximo.syncGrupo;}
    atualizarGrupo(proximo);setOpcaoForm(null);setConfirmarSaida(false);setErro('');setMensagem('Opção salva no rascunho do item.');
    setBusca('');setPagina(Math.floor((novas.length-1)/POR_PAGINA));
  }
  function fechar(){setGrupoForm(null);setOpcaoForm(null);setErro('');setConfirmarSaida(false);}
  function pedirFechar(){if(confirmarSaida){setConfirmarSaida(false);return;}if(alterado){setConfirmarSaida(true);return;}fechar();}
  function confirmarExclusao(){if(!excluir)return;
    if(excluir.tipo==='grupo'){onChange(perguntas.filter(p=>p.id!==excluir.id));if(pasta===excluir.id)setPasta(null);}
    else if(grupo){const novas=grupo.opcoes.filter(o=>o.id!==excluir.id);atualizarGrupo(ajustarLimiteCadastro(grupo,{opcoes:novas}));}
    setExcluir(null);setMenu(null);
  }
  function duplicarGrupo(p:PerguntaDraft){if(perguntas.length>=CARDAPIO_PERGUNTAS_MAX)return;
    const novo={...clonar(p),id:crypto.randomUUID(),titulo:(p.titulo.slice(0,90)+' (cópia)').slice(0,100),
      opcoes:p.opcoes.map(o=>({...clonar(o),id:crypto.randomUUID()})),regrasVariacao:{}};
    delete novo.grupoId;delete novo.syncGrupo;
    onChange([...perguntas,novo]);setMenu(null);setMensagem('Complemento duplicado como cópia independente.');
  }
  const maximo=grupoForm?.atual.metodo==='unica'?1:CARDAPIO_UNIDADES_MAX;
  return <section className={`web-card__questions web-card__complements web-card__complements--padrao${modalidade==='unico'?' web-card__complements--unico':' web-card__complements--variavel'}`}>
    <SectionHeader aside={!pasta?<Button variant="secondary" disabled={perguntas.length>=CARDAPIO_PERGUNTAS_MAX}
      onClick={()=>abrirGrupo(novaPergunta(crypto.randomUUID()),true)}>+ Adicionar complemento</Button>:undefined}>Complementos</SectionHeader>
    {!pasta?<>
      {mensagem&&<p className="web-card__help" role="status">{mensagem}</p>}
      {!perguntas.length?<div className="web-card__question-empty">Sem complementos. Você pode vender este item sem adicionais.</div>:
        <div className="web-card__variation-list">{perguntas.map(p=><div key={p.id} className="web-card__variation-summary">
          <Button variant="quiet" className="web-card__folder-open web-card__folder-open--reactive" onClick={()=>entrar(p.id)} aria-label={`Abrir complemento ${p.titulo}`}>
            <span className="web-card__folder-open-content"><span className="web-card__variation-thumb web-card__variation-thumb--empty web-card__variation-thumb--symbol" aria-hidden="true">▤</span>
              <span className="web-card__variation-summary-main"><strong>{p.titulo||'Complemento sem título'}</strong>
                <span>{[p.subtitulo|| (p.obrigatoria?'Obrigatório':'Opcional'),`${p.opcoes.length} ${p.opcoes.length===1?'opção cadastrada':'opções cadastradas'}`].filter(Boolean).join(' · ')}</span></span>
              <span className="web-card__folder-mobile-cta" aria-hidden="true">Abrir <span className="web-card__folder-mobile-cta-arrow">›</span></span>
              <span className="web-card__folder-chevron" aria-hidden="true">›</span></span>
          </Button>
          <Button variant="secondary" onClick={()=>abrirGrupo(p)}>Editar</Button>
          <div className="web-card__folder-menu">
            <Button variant="quiet" className="web-card__ellipsis" aria-label={`Mais opções de ${p.titulo}`} aria-expanded={menu===p.id}
              onClick={()=>setMenu(menu===p.id?null:p.id)}>⋯</Button>
            {menu===p.id&&<div className="web-card__folder-popover" role="group"><Button variant="quiet" className="web-card__popover-action" onClick={()=>duplicarGrupo(p)}>Duplicar</Button>
              <Button variant="danger" className="web-card__popover-action" onClick={()=>{setMenu(null);setExcluir({tipo:'grupo',id:p.id,nome:p.titulo});}}>Excluir</Button></div>}
          </div>
          {erros[p.id]&&<div className="web-card__question-error"><ValidationSummary>{erros[p.id]}</ValidationSummary></div>}
        </div>)}</div>}
    </>:grupo?<div className="web-card__folder-detail">
      <div className="web-card__folder-title">
        <Button variant="quiet" onClick={()=>{setPasta(null);setBusca('');setMensagem('');}}>← Complementos</Button>
        <div className="web-card__folder-title-main">
          <div className="web-card__folder-title-name"><h3>{grupo.titulo}</h3>
            <Button variant="quiet" className="web-card__complement-pencil" aria-label={`Editar complemento ${grupo.titulo}`} title="Editar complemento" onClick={()=>abrirGrupo(grupo)}>
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4.5-1 11-11a2.83 2.83 0 0 0-4-4l-11 11L4 20Z"/></svg>
            </Button>
          </div>
          <p>{grupo.subtitulo||`${grupo.obrigatoria?'Obrigatório':'Opcional'} · ${grupo.metodo==='unica'?'Escolha única':grupo.metodo==='multipla'?'Múltipla escolha':'Contador'}`}</p>
        </div>
      </div>
      {erros[grupo.id]&&<ValidationSummary>{erros[grupo.id]}</ValidationSummary>}
      {mensagem&&<p className="web-card__help" role="status">{mensagem}</p>}
      <div className="web-card__folder-list-heading"><div><strong>Opções deste complemento</strong>
        <p className="web-card__help">{`${opcoes.length} de ${CARDAPIO_OPCOES_MAX} cadastradas · Até ${grupo.maximo} ${grupo.metodo==='contador'?'unidades':grupo.maximo===1?'opção':'opções'} por pedido`}</p></div>
        <Button disabled={opcoes.length>=CARDAPIO_OPCOES_MAX} title={opcoes.length>=CARDAPIO_OPCOES_MAX?`Limite de ${CARDAPIO_OPCOES_MAX} opções cadastradas atingido`:undefined}
          onClick={()=>abrirOpcao(novaOpcao(crypto.randomUUID()),true)}>+ Adicionar opção</Button></div>
      {opcoes.length>=CARDAPIO_OPCOES_MAX&&<p className="web-card__help web-card__complement-limit-note" role="status">Limite técnico de {CARDAPIO_OPCOES_MAX} opções cadastradas atingido. Remova uma opção para liberar novo cadastro. O máximo por pedido não altera esse limite.</p>}
      {opcoes.length>POR_PAGINA&&<TextField label="Buscar opções cadastradas" value={busca} onChange={e=>{setBusca(e.target.value);setPagina(0);}} placeholder="Ex.: Cheddar"/>}
      {!opcoes.length?<div className="web-card__question-empty">Nenhuma opção cadastrada. Clique em “Adicionar opção” para incluir uma por vez.</div>:
        <div className="web-card__folder-items">{exibidas.map(o=><div className="web-card__folder-item web-card__folder-item--compact web-card__folder-item--complement web-card__folder-item--menu-only" key={o.id}>
          {o.imagemUrl?.startsWith('https://')?<img className="web-card__variation-thumb mobbi-image-cover" loading="lazy" referrerPolicy="no-referrer" alt="" src={o.imagemUrl}/>:
            <span className="web-card__variation-thumb web-card__variation-thumb--empty" aria-hidden="true">◫</span>}
          <div className="web-card__folder-item-info"><strong>{o.nome}</strong><span>{o.descricao||'Sem descrição'}</span></div>
          <span className="web-card__folder-item-price-summary">{precoEmCentavos(o.acrescimo)===0?'Incluso':`+ ${exibirPreco(precoEmCentavos(o.acrescimo)??0)}`}</span>
          <div className="web-card__row-actions web-card__row-actions--menu-only">
            <div className="web-card__folder-menu">
              <Button variant="quiet" className="web-card__ellipsis" aria-label={`Mais opções de ${o.nome}`} aria-expanded={menu===`opcao:${o.id}`}
                aria-haspopup="true" onClick={()=>setMenu(menu===`opcao:${o.id}`?null:`opcao:${o.id}`)}>⋯</Button>
              {menu===`opcao:${o.id}`&&<div className="web-card__folder-popover" role="group" aria-label={`Ações de ${o.nome}`}>
                <Button variant="quiet" className="web-card__popover-action" onClick={()=>{setMenu(null);abrirOpcao(o);}}>Editar</Button>
                <Button variant="danger" className="web-card__popover-action" onClick={()=>{setMenu(null);setExcluir({tipo:'opcao',id:o.id,nome:o.nome});}}>Excluir</Button>
              </div>}
            </div></div>
        </div>)}</div>}
      {filtradas.length>POR_PAGINA&&<div className="web-card__options-pagination"><span>Página {Math.min(pagina,ultimaPagina)+1} de {ultimaPagina+1}</span>
        <div className="web-card__row-actions"><Button variant="secondary" disabled={pagina===0} onClick={()=>setPagina(p=>Math.max(0,p-1))}>Anterior</Button>
          <Button variant="secondary" disabled={pagina>=ultimaPagina} onClick={()=>setPagina(p=>Math.min(ultimaPagina,p+1))}>Próxima</Button></div></div>}
      <p className="web-card__help">As opções serão gravadas somente ao salvar o cadastro principal do item.</p>
    </div>:null}
    <Modal open={Boolean(grupoForm)} className="web-card__variation-modal" title={confirmarSaida?'Alterações não salvas':grupoForm?.nova?'Adicionar complemento':'Editar complemento'} onRequestClose={pedirFechar}
      footer={confirmarSaida?<><ContinueEditingButton onClick={()=>setConfirmarSaida(false)}/><Button variant="danger" onClick={fechar}>Descartar</Button><Button onClick={salvarGrupo}>Salvar complemento</Button></>:
        <><Button variant="secondary" onClick={pedirFechar}>Cancelar</Button><Button onClick={salvarGrupo}>Salvar complemento</Button></>}>
      {confirmarSaida?<InlineNotice>Salve suas alterações ou descarte o que foi modificado.</InlineNotice>:grupoForm&&<div className="web-card__variation-editor">
        {erro&&<ValidationSummary>{erro}</ValidationSummary>}
        <TextField label="Título do complemento" required autoFocus maxLength={100} value={grupoForm.atual.titulo} onChange={e=>alterarGrupo({titulo:e.target.value})} placeholder="Ex.: Escolha sua borda"/>
        <TextField label="Subtítulo (opcional)" maxLength={160} value={grupoForm.atual.subtitulo||''} onChange={e=>alterarGrupo({subtitulo:e.target.value})} placeholder="Ex.: Escolha até 2 opções"/>
        <CheckboxField label="Resposta obrigatória" checked={grupoForm.atual.obrigatoria} onChange={e=>alterarGrupo({obrigatoria:e.target.checked})}/>
        <div className="web-card__question-settings">
          <SelectField label="Método de escolha" value={grupoForm.atual.metodo} options={METODOS} onChange={e=>alterarGrupo({metodo:e.target.value as MetodoEscolha})}/>
          <SelectField label="Mínimo por pedido" value={String(grupoForm.atual.minimo)} disabled={!grupoForm.atual.obrigatoria||grupoForm.atual.metodo==='unica'}
            options={grupoForm.atual.obrigatoria?Array.from({length:Math.max(1,Math.min(grupoForm.atual.maximo,50))},(_,i)=>({value:String(i+1),label:String(i+1)})):[{value:'0',label:'0 (opcional)'}]}
            onChange={e=>alterarGrupo({minimo:Number(e.target.value)})}/>
          <SelectField label="Máximo por pedido" value={String(grupoForm.atual.maximo)} disabled={grupoForm.atual.metodo==='unica'}
            options={Array.from({length:Math.max(1,Math.min(maximo,50))},(_,i)=>({value:String(i+1),label:String(i+1)}))}
            onChange={e=>alterarGrupo({maximo:Number(e.target.value)})}/>
        </div>
        <p className="web-card__help">O máximo limita somente quantas escolhas ou unidades o cliente pode selecionar por pedido. Você pode cadastrar mais alternativas do que esse máximo (até {CARDAPIO_OPCOES_MAX} opções por complemento).</p>
        <p className="web-card__help">Depois de salvar o grupo, você poderá adicionar as opções com nome, preço e imagem opcional.</p>
      </div>}
    </Modal>
    <Modal open={Boolean(opcaoForm)} className="web-card__variation-modal" title={confirmarSaida?'Alterações não salvas':opcaoForm?.nova?'Adicionar opção':'Editar opção'} onRequestClose={pedirFechar}
      footer={confirmarSaida?<><ContinueEditingButton onClick={()=>setConfirmarSaida(false)}/><Button variant="danger" onClick={fechar}>Descartar</Button><Button onClick={salvarOpcao}>Salvar opção</Button></>:
        <><Button variant="secondary" onClick={pedirFechar}>Cancelar</Button><Button onClick={salvarOpcao}>Salvar opção</Button></>}>
      {confirmarSaida?<InlineNotice>Salve a opção ou descarte as alterações.</InlineNotice>:opcaoForm&&<div className="web-card__variation-editor">
        {erro&&<ValidationSummary>{erro}</ValidationSummary>}
        <TextField label="Nome da opção" required autoFocus maxLength={80} value={opcaoForm.atual.nome} onChange={e=>alterarOpcao({nome:e.target.value})} placeholder="Ex.: Catupiry"/>
        <TextField label="Descrição breve (opcional)" maxLength={160} value={opcaoForm.atual.descricao||''} onChange={e=>alterarOpcao({descricao:e.target.value})} placeholder="Ex.: Molho barbecue artesanal com toque defumado"/>
        <TextField label="Acréscimo (R$)" inputMode="numeric" maxLength={10} value={opcaoForm.atual.acrescimo} onFocus={e=>e.currentTarget.select()} onChange={e=>alterarOpcao({acrescimo:mascaraMoeda(e.target.value)})} placeholder="0,00"/>
        <ImagemUrlField compact value={opcaoForm.atual.imagemUrl||''} onChange={value=>alterarOpcao({imagemUrl:value})}/>
      </div>}
    </Modal>
    <ConfirmDialog open={Boolean(excluir)&&!grupoForm&&!opcaoForm} title={excluir?.tipo==='grupo'?'Excluir complemento':'Excluir opção'} destructive target={excluir?.nome}
      message={excluir?.tipo==='grupo'?'O complemento inteiro será removido deste item ao salvar o cadastro.':'A opção será removida deste complemento ao salvar o cadastro.'}
      confirmLabel={excluir?.tipo==='grupo'?'Excluir complemento':'Excluir opção'} onCancel={()=>setExcluir(null)} onConfirm={confirmarExclusao}/>
  </section>;
});
