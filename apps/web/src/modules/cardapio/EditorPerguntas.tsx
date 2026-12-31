import { MobbiSkeleton } from '@mobbi/ui';
import { useEffect, useState } from 'react';
import { Button, CheckboxField, ConfirmDialog, ContinueEditingButton, InlineNotice, Modal, SectionHeader, SelectField, StatusBadge, TextAreaField, TextField, ValidationSummary } from '@mobbi/ui';
import { ajustarRegrasPergunta, CARDAPIO_OPCOES_MAX, CARDAPIO_PERGUNTAS_MAX, CARDAPIO_UNIDADES_MAX,
  novaOpcao, novaPergunta, incluirOpcoesEmLote, normalizarBusca, precoEmCentavos, validarPerguntas, perguntasParaEdicao, basePergunta, copiarPerguntaReutilizavel,
  limparRegrasVariacoes, type MetodoEscolha, type PerguntaDraft, type VariacaoDraft, type ModoVariacao } from './cardapio.model.mjs';

const OPCOES_POR_PAGINA=10;
const METODOS=[{value:'unica',label:'Escolha única'},{value:'multipla',label:'Múltipla escolha'},{value:'contador',label:'Contador (− 1 +)'}];
type Edicao={inicial:PerguntaDraft;valor:PerguntaDraft;nova:boolean};
type Exclusao={id:string;nome:string};
type Grupo={id:string;pergunta:{id:string;titulo:string;obrigatoria:boolean;metodo:MetodoEscolha;minimo:number;maximo:number;opcoes:{id:string;nome:string;acrescimoCentavos:number}[]}};
const PRECOS=[{value:'padrao',label:'Padrão da pergunta'},{value:'incluso',label:'Incluso no preço base'},
  {value:'acrescimo',label:'Acréscimo próprio'},{value:'fracao',label:'Preço da fração'},{value:'indisponivel',label:'Indisponível'}];
function copiarPergunta(p:PerguntaDraft):PerguntaDraft {return structuredClone(p);}
function mover<T>(dados:T[],indice:number,delta:number):T[] {
  const destino=indice+delta;
  if(destino<0 || destino>=dados.length)return dados;
  const atualizado=[...dados];[atualizado[indice],atualizado[destino]]=[atualizado[destino],atualizado[indice]];
  return atualizado;
}

/** 3.2 UX: a lista permanece compacta. O modal possui rascunho independente até "Salvar pergunta". */
export function EditorPerguntas({perguntas,onChange,variacoes=[],carregarGrupos,erros={},abrirErro=0}:{
  perguntas:PerguntaDraft[];onChange:(value:PerguntaDraft[])=>void;variacoes?:VariacaoDraft[];
  carregarGrupos?:()=>Promise<{grupos:Grupo[];limiteAtingido:boolean}>;erros?:Record<string,string>;abrirErro?:number}) {
  const [edicao,setEdicao]=useState<Edicao|null>(null);
  const [confirmarSaida,setConfirmarSaida]=useState(false);
  const [excluirOpcao,setExcluirOpcao]=useState<string|null>(null);
  const [exclusao,setExclusao]=useState<Exclusao|null>(null);
  const [erroModal,setErroModal]=useState('');
  const [validarAoEditar,setValidarAoEditar]=useState(false);
  const [modoEdicao,setModoEdicao]=useState<'pergunta'|'variacoes'>('pergunta');
  const [variacaoAtiva,setVariacaoAtiva]=useState('');
  const [variacaoOrigem,setVariacaoOrigem]=useState('');
  const [confirmarCopia,setConfirmarCopia]=useState(false);
  const [biblioteca,setBiblioteca]=useState<Grupo[]|null>(null);
  const [erroBiblioteca,setErroBiblioteca]=useState('');
  const [limiteBiblioteca,setLimiteBiblioteca]=useState(false);
  const [carregandoBiblioteca,setCarregandoBiblioteca]=useState(false);
  const [reuso,setReuso]=useState<'vinculada'|'copia'>('vinculada');
  const [origem,setOrigem]=useState('');
  const [publicar,setPublicar]=useState(false);
  const [atualizarCompartilhada,setAtualizarCompartilhada]=useState(false);
  const [buscaOpcoes,setBuscaOpcoes]=useState('');
  const [paginaOpcoes,setPaginaOpcoes]=useState(0);
  const [opcaoEmEdicao,setOpcaoEmEdicao]=useState<string|null>(null);
  const [mostrarLote,setMostrarLote]=useState(false);
  const [textoLote,setTextoLote]=useState('');
  const [mensagemLote,setMensagemLote]=useState('');
  const [selecionadas,setSelecionadas]=useState<string[]>([]);
  const [modoLote,setModoLote]=useState<ModoVariacao>('incluso');
  const [precoLote,setPrecoLote]=useState('0,00');
  const [confirmarLote,setConfirmarLote]=useState(false);
  const [alvoLote,setAlvoLote]=useState<'selecionadas'|'todas'>('selecionadas');
  const alterada=Boolean(edicao && (JSON.stringify(edicao.inicial)!==JSON.stringify(edicao.valor) || publicar || atualizarCompartilhada));
  const valor=edicao?.valor;

  function iniciar(p:PerguntaDraft,nova=false){
    const inicial=copiarPergunta(p);
    setEdicao({inicial,valor:copiarPergunta(p),nova});
    setErroModal('');setValidarAoEditar(false);setConfirmarSaida(false);setExcluirOpcao(null);
    setBuscaOpcoes('');setPaginaOpcoes(0);setOpcaoEmEdicao(null);setMostrarLote(false);setTextoLote('');setMensagemLote('');setSelecionadas([]);setConfirmarLote(false);setAlvoLote('selecionadas');
    setModoEdicao('pergunta');setVariacaoAtiva(variacoes[0]?.id||'');setVariacaoOrigem('');setConfirmarCopia(false);setPublicar(false);setAtualizarCompartilhada(false);
  }
  useEffect(()=>{
    if(!abrirErro)return;
    const first=perguntas.find(p=>erros[p.id]);
    if(first)iniciar(first);
    // Abre somente quando o usuário tenta salvar o item, sem reabrir enquanto digita.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[abrirErro]);
  async function abrirBiblioteca(){
    if(!carregarGrupos)return;
    setBiblioteca([]);setCarregandoBiblioteca(true);setErroBiblioteca('');setOrigem('');
    try {const r=await carregarGrupos();setBiblioteca(r.grupos);setLimiteBiblioteca(r.limiteAtingido);}
    catch{setErroBiblioteca('Não foi possível carregar as perguntas compartilhadas. Tente novamente.');}
    finally {setCarregandoBiblioteca(false);}
  }
  function inserirDaBiblioteca(){
    const grupo=biblioteca?.find(g=>g.id===origem);if(!grupo||perguntas.length>=CARDAPIO_PERGUNTAS_MAX)return;
    if(reuso==='vinculada'&&perguntas.some(p=>p.grupoId===grupo.id)){
      setErroBiblioteca('Esta pergunta já está vinculada ao item.');return;
    }
    const fonte=perguntasParaEdicao([grupo.pergunta])[0];
    onChange([...perguntas,copiarPerguntaReutilizavel(fonte,crypto.randomUUID(),reuso==='vinculada',grupo.id)]);
    setBiblioteca(null);setOrigem('');
  }
  function adicionarPergunta(){
    if(perguntas.length>=CARDAPIO_PERGUNTAS_MAX)return;
    const pergunta={...novaPergunta(crypto.randomUUID()),opcoes:[novaOpcao(crypto.randomUUID())]};
    iniciar(pergunta,true);
  }
  function alterar(patch:Partial<PerguntaDraft>){
    setEdicao(atual=>atual?{...atual,valor:ajustarRegrasPergunta(atual.valor,patch)}:null);
    setErroModal('');
  }
  function alterarOpcao(id:string,patch:Partial<PerguntaDraft['opcoes'][number]>){
    if(!valor)return;
    alterar({opcoes:valor.opcoes.map(o=>o.id===id?{...o,...patch}:o)});
  }
  function adicionarEmLote(){
    if(!valor)return;
    try {
      // Descartar somente a opção vazia padrão criada ao abrir uma pergunta nova.
      const atuais=valor.opcoes.filter(o=>o.nome.trim() || o.acrescimo!=='0,00');
      const resultado=incluirOpcoesEmLote(atuais,textoLote,()=>crypto.randomUUID());
      alterar({opcoes:resultado.opcoes});
      setMensagemLote(`${resultado.adicionadas} adicionada(s). ${resultado.ignoradas} nome(s) repetido(s) ignorado(s).`);
      setTextoLote('');setMostrarLote(false);setPaginaOpcoes(0);setBuscaOpcoes('');
    }catch(e){setMensagemLote(e instanceof Error?e.message:'Não foi possível adicionar as opções.');}
  }
  function marcarOpcao(id:string,marcado:boolean){
    setSelecionadas(ant=>marcado?[...new Set([...ant,id])]:ant.filter(x=>x!==id));
    setConfirmarLote(false);
  }
  function aplicarLote(){
    if(!valor || !variacaoAtiva)return;
    const ids=alvoLote==='todas'?valor.opcoes.map(o=>o.id):selecionadas;
    if(!ids.length)return;
    if(['acrescimo','fracao'].includes(modoLote) && precoEmCentavos(precoLote)===null){
      setErroModal('Informe um valor válido para aplicar a regra em lote.');setConfirmarLote(false);return;
    }
    const base=valor.regrasVariacao?.[variacaoAtiva]||{opcoes:{}};
    const opcoes={...base.opcoes};
    for(const id of ids){
      if(modoLote==='padrao')delete opcoes[id];
      else opcoes[id]={modo:modoLote,...(['acrescimo','fracao'].includes(modoLote)?{valor:precoLote}:{})};
    }
    alterar({regrasVariacao:{...valor.regrasVariacao,[variacaoAtiva]:{...base,opcoes}}});
    setConfirmarLote(false);setSelecionadas([]);setErroModal('');
    setMensagemLote(`${ids.length} opção(ões) atualizada(s) nesta variação.`);
  }
  function pedirFechamento(){
    if(confirmarSaida){setConfirmarSaida(false);return;}
    if(alterada){setConfirmarSaida(true);setExcluirOpcao(null);return;}
    fechar();
  }
  function fechar(){setEdicao(null);setSelecionadas([]);setMensagemLote('');setConfirmarSaida(false);setExcluirOpcao(null);setErroModal('');setValidarAoEditar(false);setModoEdicao('pergunta');setConfirmarCopia(false);}
  function salvarPergunta(){
    if(!edicao)return;
    const falhas=validarPerguntas([edicao.valor]);
    if(Object.keys(falhas).length){
      setErroModal(falhas[edicao.valor.id] || falhas.geral || 'Revise os campos da pergunta.');
      setValidarAoEditar(true);setConfirmarSaida(false);
      return;
    }
    let atual=copiarPergunta(edicao.valor);
    if(publicar&&!atual.grupoId){atual.grupoId=crypto.randomUUID();atual.syncGrupo='novo';}
    if(atual.grupoId && !edicao.nova) {
      const alterouBase=JSON.stringify(basePergunta(edicao.inicial))!==JSON.stringify(basePergunta(atual));
      if(alterouBase) {
        if(atual.syncGrupo==='novo') {/* Ainda não publicada: manter pendência de criação. */}
        else if(atualizarCompartilhada)atual.syncGrupo='atualizar';
        else {delete atual.grupoId;delete atual.syncGrupo;}
      }
    }
    const atualizadas=limparRegrasVariacoes([atual],variacoes);
    if(edicao.nova)onChange([...perguntas,atualizadas[0]]);
    else onChange(perguntas.map(p=>p.id===edicao.valor.id?atualizadas[0]:p));
    fechar();
  }
  function confirmarExclusao(){
    if(!exclusao)return;
    onChange(perguntas.filter(p=>p.id!==exclusao.id));
    setExclusao(null);
  }
  function alterarOpcaoVariacao(oid:string,modo:ModoVariacao,valorPreco?:string){
    if(!valor || !variacaoAtiva)return;
    const base=valor.regrasVariacao?.[variacaoAtiva]||{opcoes:{}};
    const configuradas={...base.opcoes};
    if(modo==='padrao')delete configuradas[oid];
    else configuradas[oid]={modo,...(['acrescimo','fracao'].includes(modo)?{valor:valorPreco??'0,00'}:{})};
    alterar({regrasVariacao:{...valor.regrasVariacao,[variacaoAtiva]:{...base,opcoes:configuradas}}});
  }
  function alterarMaximoVariacao(maximo:number){
    if(!valor||!variacaoAtiva)return;
    const base=valor.regrasVariacao?.[variacaoAtiva]||{opcoes:{}};
    alterar({regrasVariacao:{...valor.regrasVariacao,[variacaoAtiva]:{...base,maximo}}});
  }
  function copiarRegrasVariacao(){
    if(!valor || !variacaoOrigem || !variacaoAtiva || variacaoOrigem===variacaoAtiva)return;
    const origem=valor.regrasVariacao?.[variacaoOrigem];
    const regras={...valor.regrasVariacao};
    if(origem)regras[variacaoAtiva]=structuredClone(origem);
    else delete regras[variacaoAtiva];
    alterar({regrasVariacao:regras});setConfirmarCopia(false);
  }
  const opcoesEncontradas=(valor?.opcoes||[]).map((opcao,indice)=>({opcao,indice}))
    .filter(({opcao})=>normalizarBusca(opcao.nome).includes(normalizarBusca(buscaOpcoes)));
  const totalPaginas=Math.max(1,Math.ceil(opcoesEncontradas.length/OPCOES_POR_PAGINA));
  const paginaAtual=Math.min(paginaOpcoes,totalPaginas-1);
  const opcoesVisiveis=opcoesEncontradas.slice(paginaAtual*OPCOES_POR_PAGINA,(paginaAtual+1)*OPCOES_POR_PAGINA);
  const qtdSelecionaveis=selecionadas.filter(id=>valor?.opcoes.some(o=>o.id===id)).length;
  const regrasAtivas=valor?.regrasVariacao?.[variacaoAtiva];
  const maxOpcoes=valor ? (valor.metodo==='contador'?CARDAPIO_UNIDADES_MAX:Math.max(1,valor.opcoes.length)) : 1;
  const maximos=Array.from({length:valor?.metodo==='unica'?1:maxOpcoes},(_,i)=>({value:String(i+1),label:String(i+1)}));
  const minimos=Array.from({length:Math.max(1,valor?.maximo??1)},(_,i)=>({value:String(i+1),label:String(i+1)}));

  const paginacaoOpcoes=()=> <div className="web-card__options-pagination">
    <span>{opcoesEncontradas.length} resultado(s) · página {paginaAtual+1} de {totalPaginas}</span>
    <div className="web-card__row-actions">
      <Button variant="secondary" disabled={paginaAtual===0} onClick={()=>setPaginaOpcoes(v=>Math.max(0,v-1))}>Anterior</Button>
      <Button variant="secondary" disabled={paginaAtual>=totalPaginas-1} onClick={()=>setPaginaOpcoes(v=>v+1)}>Próxima</Button>
    </div>
  </div>;
  return <div className="web-card__questions">
    <SectionHeader aside={<div className="web-card__question-add-actions">
      {carregarGrupos && <Button variant="secondary" disabled={perguntas.length>=CARDAPIO_PERGUNTAS_MAX} onClick={()=>void abrirBiblioteca()}>Reutilizar pergunta</Button>}
      <Button variant="secondary" disabled={perguntas.length>=CARDAPIO_PERGUNTAS_MAX}
        onClick={adicionarPergunta}>+ Adicionar pergunta</Button></div>}>Personalizações</SectionHeader>
    <p className="web-card__help">Configure as escolhas do item sem ocupar o formulário principal. Perguntas e opções são gravadas no Cardápio quando você salvar o item.</p>
    {erros.geral && <ValidationSummary>{erros.geral}</ValidationSummary>}
    {!perguntas.length && <div className="web-card__question-empty">Nenhuma pergunta adicionada. Itens simples podem ser vendidos sem personalizações.</div>}
    <div className="web-card__question-list">
      {perguntas.map((p,indice)=><section className="web-card__question" key={p.id} aria-label={`Pergunta ${indice+1}`}>
        <div className="web-card__question-head">
          <div className="web-card__question-identity"><span className="web-card__question-index">{indice+1}</span>
            <div><h3>{p.titulo.trim() || 'Pergunta sem título'}</h3>
              <div className="web-card__question-meta"><StatusBadge tone={p.obrigatoria?'info':'neutral'}>{p.obrigatoria?'Obrigatória':'Opcional'}</StatusBadge>
                <span>{METODOS.find(m=>m.value===p.metodo)?.label}</span><span>· {p.opcoes.length} {p.opcoes.length===1?'opção':'opções'}</span>
                {p.grupoId && <StatusBadge tone="neutral">Compartilhada</StatusBadge>}</div>
            </div></div>
          <div className="web-card__question-actions">
            <Button variant="quiet" title="Mover pergunta para cima" aria-label={`Mover pergunta ${indice+1} para cima`} disabled={indice===0}
              onClick={()=>onChange(mover(perguntas,indice,-1))}>↑</Button>
            <Button variant="quiet" title="Mover pergunta para baixo" aria-label={`Mover pergunta ${indice+1} para baixo`} disabled={indice===perguntas.length-1}
              onClick={()=>onChange(mover(perguntas,indice,1))}>↓</Button>
            <Button variant="secondary" onClick={()=>iniciar(p)}>Editar</Button>
            <Button variant="danger" onClick={()=>setExclusao({id:p.id,nome:p.titulo||`Pergunta ${indice+1}`})}>Excluir</Button>
          </div>
        </div>
        {erros[p.id] && <div className="web-card__question-error"><ValidationSummary>{erros[p.id]}</ValidationSummary></div>}
      </section>)}
    </div>
    {perguntas.length>=CARDAPIO_PERGUNTAS_MAX && <InlineNotice>Limite de {CARDAPIO_PERGUNTAS_MAX} perguntas por item nesta versão, para manter o cadastro leve.</InlineNotice>}

    <Modal open={Boolean(edicao)} title={confirmarSaida?'Alterações não salvas':edicao?.nova?'Adicionar pergunta':'Editar pergunta'}
      className="web-card__question-modal" onRequestClose={pedirFechamento}
      footer={confirmarSaida?<><ContinueEditingButton onClick={()=>setConfirmarSaida(false)}/>
        <Button variant="danger" onClick={fechar}>Descartar</Button>
        <Button onClick={salvarPergunta}>Salvar pergunta</Button></>
        :<><Button variant="secondary" onClick={pedirFechamento}>Cancelar</Button>
        <Button onClick={salvarPergunta}>Salvar pergunta</Button></>}>
      {confirmarSaida?<InlineNotice>Há alterações nesta pergunta que ainda não foram salvas. Você pode continuar editando, descartar ou salvar a pergunta.</InlineNotice>
        :valor && <div className="web-card__question-editor">
          {erroModal && <ValidationSummary>{erroModal}</ValidationSummary>}
          {variacoes.length>0 && <div className="web-card__question-tabs">
            <Button variant={modoEdicao==='pergunta'?'primary':'secondary'} onClick={()=>setModoEdicao('pergunta')}>Pergunta e opções</Button>
            <Button variant={modoEdicao==='variacoes'?'primary':'secondary'} onClick={()=>setModoEdicao('variacoes')}>Por variação ({variacoes.length})</Button>
          </div>}
          {modoEdicao==='variacoes' && variacoes.length>0 ? <>
            <p className="web-card__help">Ajuste o tamanho escolhido. Os demais não serão alterados.</p>
            <SelectField label="Variação a configurar" value={variacaoAtiva||variacoes[0].id} options={variacoes.map(v=>({value:v.id,label:`${v.nome||'Sem nome'} — R$ ${v.preco}`}))}
              onChange={e=>{setVariacaoAtiva(e.target.value);setSelecionadas([]);setPaginaOpcoes(0);setBuscaOpcoes('');setMensagemLote('');setConfirmarLote(false);setConfirmarCopia(false);}}/>
            {variacoes.length>1 && <div className="web-card__variation-copy">
              <SelectField label="Copiar regras de outro tamanho" value={variacaoOrigem} onChange={e=>{setVariacaoOrigem(e.target.value);setConfirmarCopia(false);}}
                options={[{value:'',label:'Selecione a origem'},...variacoes.filter(v=>v.id!==variacaoAtiva).map(v=>({value:v.id,label:v.nome||'Sem nome'}))]}/>
              <Button variant="secondary" disabled={!variacaoOrigem} onClick={()=>setConfirmarCopia(true)}>Copiar para este tamanho</Button>
              {confirmarCopia && <div className="web-card__option-confirm"><span>Substituir as regras locais deste tamanho pela configuração selecionada?</span>
                <Button variant="secondary" onClick={()=>setConfirmarCopia(false)}>Cancelar</Button>
                <Button onClick={copiarRegrasVariacao}>Confirmar cópia</Button></div>}
            </div>}
            {valor.metodo!=='unica' && <SelectField label="Máximo permitido nesta variação"
              value={String(regrasAtivas?.maximo??valor.maximo)}
              options={Array.from({length:valor.metodo==='contador'?CARDAPIO_UNIDADES_MAX:Math.max(1,valor.opcoes.filter(o=>regrasAtivas?.opcoes?.[o.id]?.modo!=='indisponivel').length)},(_,i)=>({value:String(i+1),label:String(i+1)}))}
              onChange={e=>alterarMaximoVariacao(Number(e.target.value))}/>}
            <div className="web-card__variation-tools">
              <Button variant="secondary" onClick={()=>{
                const opts=Object.fromEntries(valor.opcoes.map(o=>[o.id,{modo:'incluso' as const}]));
                alterar({regrasVariacao:{...valor.regrasVariacao,[variacaoAtiva]:{...regrasAtivas,opcoes:opts}}});
              }}>Marcar todos como inclusos</Button>
              <Button variant="secondary" onClick={()=>alterar({regrasVariacao:{...valor.regrasVariacao,[variacaoAtiva]:{...regrasAtivas,opcoes:{}}}})}>Restaurar preços padrão</Button>
            </div>
            <div className="web-card__options-head"><strong>Opções por tamanho</strong><span>{valor.opcoes.length} cadastradas</span></div>
            <TextField label="Pesquisar opção" placeholder="Ex.: Camarão" value={buscaOpcoes}
              onChange={e=>{setBuscaOpcoes(e.target.value);setPaginaOpcoes(0);}}/>
            <div className="web-card__variation-batch">
              <SelectField label="Aplicar regra em lote" value={modoLote} options={PRECOS}
                onChange={e=>{setModoLote(e.target.value as ModoVariacao);setConfirmarLote(false);}}/>
              {['fracao','acrescimo'].includes(modoLote) && <TextField label="Valor (R$)" inputMode="decimal" maxLength={10}
                value={precoLote} onChange={e=>setPrecoLote(e.target.value)}/>}
              <div className="web-card__variation-batch-actions">
                <Button variant="secondary" disabled={!qtdSelecionaveis} onClick={()=>{setAlvoLote('selecionadas');setConfirmarLote(true);}}>
                  Aplicar às selecionadas ({qtdSelecionaveis})</Button>
                <Button variant="secondary" onClick={()=>{setAlvoLote('todas');setConfirmarLote(true);}}>Aplicar a todas</Button>
              </div>
            </div>
            {confirmarLote && <div className="web-card__option-confirm">
              <span>Aplicar “{PRECOS.find(p=>p.value===modoLote)?.label}” em {alvoLote==='todas'?`todas as ${valor.opcoes.length} opções`:`${qtdSelecionaveis} opções selecionadas`} da variação atual?</span>
              <Button variant="secondary" onClick={()=>setConfirmarLote(false)}>Cancelar</Button>
              <Button onClick={aplicarLote}>Confirmar</Button>
            </div>}
            {mensagemLote && <p className="web-card__help" role="status">{mensagemLote}</p>}
            <div className="web-card__variation-options">{opcoesVisiveis.map(({opcao:o})=>{
              const config=regrasAtivas?.opcoes?.[o.id];const modo=config?.modo||'padrao';
              return <div className="web-card__variation-option" key={o.id}>
                <CheckboxField label={o.nome||'Opção sem nome'} checked={selecionadas.includes(o.id)}
                  onChange={e=>marcarOpcao(o.id,e.target.checked)}/>
                <SelectField label={`Regra para ${o.nome||'opção'}`} value={modo} options={PRECOS}
                  onChange={e=>alterarOpcaoVariacao(o.id,e.target.value as ModoVariacao,config?.valor)}/>
                {['fracao','acrescimo'].includes(modo) && <TextField label={modo==='fracao'?'Preço da fração (R$)':'Acréscimo (R$)'}
                  inputMode="decimal" maxLength={10} value={config?.valor??'0,00'}
                  onChange={e=>alterarOpcaoVariacao(o.id,modo,e.target.value)}/>}
              </div>;
            })}</div>
            {paginacaoOpcoes()}
          </> : <>
          <TextField label="Pergunta" required autoFocus maxLength={100} value={valor.titulo}
            onChange={e=>alterar({titulo:e.target.value})} placeholder="Ex.: Quais molhos você deseja?"/>
          <CheckboxField label="Resposta obrigatória" checked={valor.obrigatoria}
            onChange={e=>alterar({obrigatoria:e.target.checked})}/>
          <div className="web-card__question-settings">
            <SelectField label="Método de escolha" value={valor.metodo} options={METODOS}
              onChange={e=>alterar({metodo:e.target.value as MetodoEscolha})}/>
            <SelectField label={valor.metodo==='contador'?'Mínimo total de unidades':'Mínimo de opções'} value={String(valor.minimo)}
              disabled={!valor.obrigatoria || valor.metodo==='unica'}
              options={!valor.obrigatoria?[{value:'0',label:'0 (opcional)'}]:valor.metodo==='unica'?[{value:'1',label:'1'}]:minimos}
              onChange={e=>alterar({minimo:Number(e.target.value)})}/>
            <SelectField label={valor.metodo==='contador'?'Máximo total de unidades':'Máximo de opções'} value={String(valor.maximo)}
              disabled={valor.metodo==='unica'} options={maximos}
              onChange={e=>alterar({maximo:Number(e.target.value)})}/>
          </div>
          <p className="web-card__help">{valor.metodo==='contador'?'O limite considera a soma das unidades. Ex.: 3 Barbecues ou 1 de cada molho.':valor.metodo==='multipla'?'Cada opção pode ser marcada uma vez; os limites contam as opções diferentes.':'O cliente poderá selecionar no máximo uma alternativa.'}</p>
          <div className="web-card__options-head"><strong>Opções de resposta</strong><span>{valor.opcoes.length}/{CARDAPIO_OPCOES_MAX}</span></div>
          <div className="web-card__options-toolbar">
            <TextField label="Pesquisar opção" placeholder="Ex.: Calabresa" value={buscaOpcoes}
              onChange={e=>{setBuscaOpcoes(e.target.value);setPaginaOpcoes(0);}}/>
            <div className="web-card__question-bottom">
              <Button variant="secondary" disabled={valor.opcoes.length>=CARDAPIO_OPCOES_MAX}
                onClick={()=>{
                  const nova=novaOpcao(crypto.randomUUID());alterar({opcoes:[...valor.opcoes,nova]});
                  setOpcaoEmEdicao(nova.id);setPaginaOpcoes(Math.floor(valor.opcoes.length/OPCOES_POR_PAGINA));setBuscaOpcoes('');
                }}>+ Adicionar opção</Button>
              <Button variant="secondary" onClick={()=>{setMostrarLote(v=>!v);setMensagemLote('');}}>Adicionar vários</Button>
            </div>
          </div>
          {mostrarLote && <div className="web-card__bulk-add">
            <TextAreaField label="Adicionar vários nomes (um por linha)" rows={5} value={textoLote}
              onChange={e=>setTextoLote(e.target.value)} placeholder={'Calabresa\nMussarela\nFrango\nCamarão'}/>
            <p className="web-card__help">Duplicados serão ignorados. Os novos nomes terão acréscimo padrão de R$ 0,00.</p>
            <div className="web-card__row-actions"><Button variant="secondary" onClick={()=>{setMostrarLote(false);setTextoLote('');setMensagemLote('');}}>Cancelar</Button>
              <Button onClick={adicionarEmLote}>Adicionar à pergunta</Button></div>
          </div>}
          {mensagemLote && <p role="status" className="web-card__help">{mensagemLote}</p>}
          <div className="web-card__options-list">{opcoesVisiveis.map(({opcao:o,indice:j})=><div className="web-card__option" key={o.id}>
            {opcaoEmEdicao===o.id || !o.nome.trim() ? <div className="web-card__option-fields">
              <TextField label={`Opção ${j+1}`} required maxLength={80} value={o.nome} placeholder="Ex.: Barbecue"
                onChange={e=>alterarOpcao(o.id,{nome:e.target.value})}/>
              <TextField label="Acréscimo (R$)" inputMode="decimal" maxLength={10} value={o.acrescimo}
                onChange={e=>alterarOpcao(o.id,{acrescimo:e.target.value})} placeholder="0,00"/>
            </div> : <div className="web-card__option-summary"><strong>{o.nome}</strong><span>+ R$ {o.acrescimo}</span></div>}
            <div className="web-card__option-actions">
              <Button variant="secondary" aria-label={`Editar opção ${j+1}`} onClick={()=>setOpcaoEmEdicao(v=>v===o.id?null:o.id)}>
                {opcaoEmEdicao===o.id?'Concluir':'Editar'}</Button>
              <Button variant="quiet" title="Subir opção" aria-label={`Subir opção ${j+1}`} disabled={j===0}
                onClick={()=>alterar({opcoes:mover(valor.opcoes,j,-1)})}>↑</Button>
              <Button variant="quiet" title="Descer opção" aria-label={`Descer opção ${j+1}`} disabled={j===valor.opcoes.length-1}
                onClick={()=>alterar({opcoes:mover(valor.opcoes,j,1)})}>↓</Button>
              <Button variant="danger" aria-label={`Remover opção ${j+1}`} onClick={()=>setExcluirOpcao(o.id)}>Remover</Button>
            </div>
            {excluirOpcao===o.id && <div className="web-card__option-confirm">
              <span>Remover “{o.nome || `Opção ${j+1}`}” desta pergunta?</span>
              <Button variant="secondary" onClick={()=>setExcluirOpcao(null)}>Cancelar</Button>
              <Button variant="danger" onClick={()=>{alterar({opcoes:valor.opcoes.filter(x=>x.id!==o.id)});setExcluirOpcao(null);}}>Confirmar remoção</Button>
            </div>}
          </div>)}</div>
          {paginacaoOpcoes()}
          {validarAoEditar && !erroModal && <p className="web-card__help">Revise a pergunta e clique em Salvar pergunta para confirmar.</p>}
          <div className="web-card__share-settings">
            {!valor.grupoId && <CheckboxField label="Disponibilizar esta pergunta na biblioteca para reutilizar em outros itens"
              checked={publicar||valor.syncGrupo==='novo'} onChange={e=>{setPublicar(e.target.checked);if(!e.target.checked&&valor.syncGrupo==='novo')alterar({grupoId:undefined,syncGrupo:undefined});}}/>}
            {valor.grupoId && <><InlineNotice>Esta pergunta está vinculada a outros itens. Alterações de nome, opções e preços padrão afetam todos somente quando você autorizar. As regras por tamanho são locais.</InlineNotice>
              {valor.syncGrupo!=='novo' && <CheckboxField label="Atualizar também a pergunta compartilhada nos outros itens"
                checked={atualizarCompartilhada} onChange={e=>setAtualizarCompartilhada(e.target.checked)}/>}
              <p className="web-card__help">Sem marcar, alterações nas opções criam uma cópia independente neste item. Apenas ajustes por tamanho preservam o vínculo.</p>
            </>}
          </div>
          </>}
          <p className="web-card__help">Salve a pergunta e depois salve o item para concluir o cadastro.</p>
        </div>}
    </Modal>
    <Modal open={biblioteca!==null} title="Reutilizar pergunta" onRequestClose={()=>setBiblioteca(null)}
      footer={<><Button variant="secondary" onClick={()=>setBiblioteca(null)}>Cancelar</Button>
        <Button disabled={!origem||carregandoBiblioteca} onClick={inserirDaBiblioteca}>Adicionar ao item</Button></>}>
      {erroBiblioteca && <ValidationSummary>{erroBiblioteca}</ValidationSummary>}
      {carregandoBiblioteca?<MobbiSkeleton formato="formulario"/>:<div className="web-card__question-editor">
        <InlineNotice>Vincular mantém as opções sincronizadas com a pergunta compartilhada. Copiar cria uma pergunta independente. Preços e disponibilidade por tamanho sempre ficam neste item.</InlineNotice>
        <SelectField label="Pergunta da biblioteca" value={origem} onChange={e=>setOrigem(e.target.value)}
          options={[{value:'',label:'Selecione a pergunta'},...(biblioteca||[]).map(g=>({value:g.id,label:`${g.pergunta.titulo} (${g.pergunta.opcoes.length} opções)`}))]}/>
        <SelectField label="Como deseja reutilizar?" value={reuso} onChange={e=>setReuso(e.target.value as 'vinculada'|'copia')}
          options={[{value:'vinculada',label:'Vincular à pergunta compartilhada'},{value:'copia',label:'Criar cópia independente'}]}/>
        {limiteBiblioteca&&<InlineNotice>Exibindo até 100 perguntas da biblioteca. A busca/paginação ampliada fica para revisão futura.</InlineNotice>}
        {!biblioteca?.length && <p className="web-card__help">Ainda não há perguntas compartilhadas. No editor de uma pergunta, marque a opção para adicioná-la à biblioteca.</p>}
      </div>}
    </Modal>
    <ConfirmDialog open={Boolean(exclusao) && !edicao} title="Excluir pergunta" destructive
      confirmLabel="Excluir pergunta" target={exclusao?.nome} onCancel={()=>setExclusao(null)} onConfirm={confirmarExclusao}
      message="A pergunta será retirada do cadastro em edição. A exclusão será gravada somente quando você salvar o item."/>
  </div>;
}
