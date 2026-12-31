import { useEffect, useMemo, useState } from 'react';
import { Button, InlineNotice, Modal } from '@mobbi/ui';
import { exibirPreco, statusDisponibilidade } from './cardapio.model.mjs';
import { calcularPreviaCardapio, complementosDaPrevia, saboresDaPrevia, type ItemPrevia, type SelecaoPrevia } from './previaCardapio.model.mjs';
import { useViradaDisponibilidade } from './useViradaDisponibilidade';

export type SelecionadoParaComanda={quantidade:number;variacaoId:string;sabores:string[];selecao:SelecaoPrevia;variacaoNome:string;resumo:string;unitarioCentavos:number};
type Props={open:boolean;item:ItemPrevia|null;erro?:string;rascunho?:boolean;modo?:'previa'|'comanda';onAdicionar?:(linha:SelecionadoParaComanda)=>void;onClose:()=>void};
const valor=(n:number|null|undefined)=>typeof n==='number'?exibirPreco(n):'Preço a revisar';
const valorPorFracao=(integral:number|null|undefined,quantidade:number)=>{
  if(typeof integral!=='number'||!Number.isInteger(quantidade)||quantidade<1)return 'Preço a revisar';
  // O preço visual pode ser aproximado; o motor soma integrais e arredonda só o total.
  return `${integral%quantidade===0?'':'≈ '}${exibirPreco(Math.round(integral/quantidade))}`;
};

export function PreviaCardapioModal({open,item,erro='',rascunho=false,modo='previa',onAdicionar,onClose}:Props){
  const [variacaoId,setVariacaoId]=useState('');
  const [sabores,setSabores]=useState<string[]>([]);
  const [quantidadeSabores,setQuantidadeSabores]=useState(0);
  const [selecao,setSelecao]=useState<SelecaoPrevia>({});
  const [quantidadeUnidades,setQuantidadeUnidades]=useState(1);
  const agora=useViradaDisponibilidade(open?[item?.disponibilidade]:[]);
  const variacoes=item?.variacoes||[];
  const variacao=variacoes.find(v=>v.id===variacaoId);
  const principalAtivo=item?statusDisponibilidade(item.disponibilidade,{tipo:'item'},agora).efetivo:false;
  const listaSabores=useMemo(()=>item&&variacao?saboresDaPrevia(item,variacao.id,agora):[],[item,variacao,agora]);
  const contadorCombinacao=variacao?.combinacaoAtiva===true&&variacao.metodo==='contador';
  const maximoSabores=variacao&&listaSabores.some(o=>o.disponivel)
    ? contadorCombinacao?(variacao.maximoCombinacao||1)
      :Math.min(variacao.combinacaoAtiva===true?variacao.maximoCombinacao||1:1,listaSabores.filter(o=>o.disponivel).length)
    :0;
  // Não exigir um seletor redundante quando o item permite apenas um sabor.
  const quantidadeEscolhida=maximoSabores===1?1:quantidadeSabores>0&&quantidadeSabores<=maximoSabores?quantidadeSabores:0;
  const grupos=useMemo(()=>item?complementosDaPrevia(item,variacao?.id||'',agora):[],[item,variacao,agora]);
  const preco=useMemo(()=>item?calcularPreviaCardapio(item,variacao?.id||'',sabores,selecao,agora,
    variacao&&listaSabores.length?quantidadeEscolhida:undefined):null,
    [item,variacao,listaSabores.length,sabores,selecao,agora,quantidadeEscolhida]);
  // Ao abrir, começa uma nova simulação; trocar de pasta não carrega escolhas da anterior.
  useEffect(()=>{
    if(!open)return;
    const primeira=(item?.variacoes||[]).find(v=>statusDisponibilidade(item?.disponibilidade,{tipo:'variacao',id:v.id}).efetivo);
    setVariacaoId(primeira?.id||item?.variacoes?.[0]?.id||'');
    setSabores([]);setQuantidadeSabores(0);setSelecao({});setQuantidadeUnidades(1);
  },[open,item]);
  function escolherVariacao(id:string){setVariacaoId(id);setSabores([]);setQuantidadeSabores(0);setSelecao({});}
  function escolherQuantidade(n:number){setQuantidadeSabores(n);setSabores([]);}
  function escolherSabor(id:string){
    if(!variacao||!principalAtivo||!listaSabores.some(o=>o.id===id&&o.disponivel))return;
    if(quantidadeEscolhida<1||quantidadeEscolhida>maximoSabores)return;
    setSabores(anteriores=>anteriores.includes(id)?anteriores.filter(x=>x!==id):quantidadeEscolhida===1?[id]:anteriores.length<quantidadeEscolhida?[...anteriores,id]:anteriores);
  }
  function ajustarContadorOpcao(id:string,delta:-1|1){
    if(!contadorCombinacao||!principalAtivo||!listaSabores.some(o=>o.id===id&&o.disponivel)||quantidadeEscolhida<1)return;
    setSabores(anteriores=>{
      if(delta===1)return anteriores.length<quantidadeEscolhida?[...anteriores,id]:anteriores;
      const indice=anteriores.lastIndexOf(id);
      return indice<0?anteriores:[...anteriores.slice(0,indice),...anteriores.slice(indice+1)];
    });
  }
  function definirQuantidade(grupoId:string,opcaoId:string,quantidade:number){
    setSelecao(anterior=>{
      const novoGrupo={...(anterior[grupoId]||{})};
      if(quantidade>0)novoGrupo[opcaoId]=quantidade;else delete novoGrupo[opcaoId];
      return {...anterior,[grupoId]:novoGrupo};
    });
  }
  function alternarComplemento(grupo:{id:string;metodo:string;maximo:number},opcaoId:string){
    const atual=selecao[grupo.id]||{};
    if(atual[opcaoId]){definirQuantidade(grupo.id,opcaoId,0);return;}
    const total=Object.values(atual).reduce((a,b)=>a+b,0);
    if(grupo.metodo!=='unica'&&total>=grupo.maximo)return;
    setSelecao(s=>({...s,[grupo.id]:grupo.metodo==='unica'?{[opcaoId]:1}:{...s[grupo.id],[opcaoId]:1}}));
  }
  function adicionarComanda(){
    if(!item||!onAdicionar||rascunho||!preco||preco.totalCentavos===null
      ||preco.pendencias.length||!Number.isSafeInteger(quantidadeUnidades)||quantidadeUnidades<1||quantidadeUnidades>99)return;
    const nomesSabores=sabores.map(id=>listaSabores.find(o=>o.id===id)?.nome||'').filter(Boolean);
    const complementos=grupos.flatMap(grupo=>Object.entries(selecao[grupo.id]||{}).flatMap(([id,qtd])=>{
      const opcao=grupo.opcoes.find(o=>o.id===id);
      return opcao&&qtd>0?[`${qtd}× ${opcao.nome}`]:[];
    }));
    onAdicionar({quantidade:quantidadeUnidades,variacaoId:variacao?.id||'',sabores:[...sabores],
      selecao:structuredClone(selecao),variacaoNome:variacao?.nome||'',
      resumo:[...nomesSabores,...complementos].join(' · ').slice(0,500),unitarioCentavos:preco.totalCentavos});
  }
  const podeAdicionar=modo==='comanda'&&!rascunho&&Boolean(onAdicionar)&&principalAtivo
    &&preco?.totalCentavos!==null&&preco?.totalCentavos!==undefined&&!preco.pendencias.length
    &&Number.isSafeInteger(quantidadeUnidades)&&quantidadeUnidades>=1&&quantidadeUnidades<=99;
  return <Modal open={open} title={modo==='comanda'?'Adicionar ao pedido':'Prévia do item'} className="web-card__preview-modal" onRequestClose={onClose}
    footer={modo==='comanda'?<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button disabled={!podeAdicionar} onClick={adicionarComanda}>Adicionar ao pedido</Button></>
      :<Button variant="secondary" onClick={onClose}>Fechar prévia</Button>}>
    {erro?<InlineNotice tone="danger">{erro}</InlineNotice>:!item?<InlineNotice>Preencha os dados do item para visualizar.</InlineNotice>:<div className="web-card__preview">
      <div className="web-card__preview-item">
        {item.imagemUrl&&<img src={item.imagemUrl} alt={`Foto de ${item.nome}`} loading="lazy" referrerPolicy="no-referrer" className="web-card__detail-photo web-card__detail-hero-photo"/>}
        <div><strong>{item.nome}</strong>{item.descricao&&<p>{item.descricao}</p>}
          <small>{rascunho?'Prévia do cadastro em edição · não salva alterações':modo==='comanda'?'Configure as opções para incluir este produto no novo pedido':'Simulação do item cadastrado · não cria pedidos'}</small></div>
      </div>
      {!principalAtivo&&<InlineNotice tone="danger">Item indisponível no Cardápio. Esta prévia não habilita a venda.</InlineNotice>}
      {variacoes.length>0&&<section className="web-card__preview-section" aria-label="Variações da prévia">
        <div className="web-card__preview-head"><strong>Escolha a variação</strong></div>
        <div className="web-card__preview-grid">{variacoes.map(v=>{
          const disponivel=principalAtivo&&statusDisponibilidade(item.disponibilidade,{tipo:'variacao',id:v.id},agora).efetivo;
          return <Button key={v.id} variant="secondary" className={`web-card__preview-choice${variacaoId===v.id?' web-card__preview-choice--selected':''}`}
            aria-pressed={variacaoId===v.id} disabled={!disponivel} onClick={()=>escolherVariacao(v.id)}>
            <span className="web-card__preview-choice-main">{v.nome}</span><small>{disponivel?valor(v.precoCentavos):'Indisponível'}</small>
          </Button>;
        })}</div>
      </section>}
      {variacao&&listaSabores.length>0&&maximoSabores>1&&<section className="web-card__preview-section" aria-label="Quantidade de opções">
        <div className="web-card__preview-head"><strong>Quantas opções deseja?</strong><small>Até {maximoSabores} por combinação</small></div>
        <div className="web-card__preview-count-options" role="group" aria-label="Quantidade de opções da combinação">
          {Array.from({length:maximoSabores},(_,i)=>i+1).map(n=><Button key={n} variant="secondary" aria-label={`${n} ${n===1?'opção':'opções'}`} aria-pressed={quantidadeSabores===n}
            disabled={!principalAtivo} className={`web-card__preview-count-choice${quantidadeSabores===n?' web-card__preview-count-choice--selected':''}`}
            onClick={()=>escolherQuantidade(n)}>{n}</Button>)}
        </div>
        <small className="web-card__preview-hint">O valor de cada opção é proporcional à quantidade. Alterar a quantidade limpa as opções selecionadas.</small>
      </section>}
      {variacao&&listaSabores.length>0&&<section className="web-card__preview-section" aria-label="Opções da variação na prévia">
        <div className="web-card__preview-head"><strong>Escolha {quantidadeEscolhida===1?'a opção':'as opções'}</strong>
          <small>{maximoSabores>1&&!quantidadeSabores?'Defina a quantidade acima':`${sabores.length} de ${quantidadeEscolhida}`}</small></div>
        {quantidadeEscolhida>0&&quantidadeEscolhida<=maximoSabores?<>
        {contadorCombinacao?<div className="web-card__preview-options" aria-label="Contador de opções da variação">
          {listaSabores.map(o=>{
            const quantidade=sabores.filter(id=>id===o.id).length;
            const bloqueado=!principalAtivo||!o.disponivel;
            return <div key={o.id} className="web-card__preview-option">
              <div className="web-card__preview-option-copy"><strong>{o.nome}</strong>
                <small>{o.disponivel?valorPorFracao(o.precoCentavos,quantidadeEscolhida):o.motivo}</small></div>
              <div className="web-card__preview-quantity" aria-label={`Quantidade de ${o.nome}`}>
                <Button variant="secondary" aria-label={`Diminuir ${o.nome}`} disabled={bloqueado||quantidade===0} onClick={()=>ajustarContadorOpcao(o.id,-1)}>−</Button>
                <output aria-live="polite">{quantidade}</output>
                <Button variant="secondary" aria-label={`Aumentar ${o.nome}`} disabled={bloqueado||sabores.length>=quantidadeEscolhida} onClick={()=>ajustarContadorOpcao(o.id,1)}>+</Button>
              </div>
            </div>;
          })}
        </div>:<div className="web-card__preview-grid">{listaSabores.map(o=>{
          const selecionado=sabores.includes(o.id);
          const desabilitado=!principalAtivo||!o.disponivel||(!selecionado&&sabores.length>=quantidadeEscolhida&&quantidadeEscolhida>1);
          return <Button key={o.id} variant="secondary" aria-pressed={selecionado}
            className={`web-card__preview-choice${selecionado?' web-card__preview-choice--selected':''}`}
            disabled={desabilitado} onClick={()=>escolherSabor(o.id)}>
            <span className="web-card__preview-choice-main">{o.nome}</span><small>{o.disponivel?valorPorFracao(o.precoCentavos,quantidadeEscolhida):o.motivo}</small>
          </Button>;
        })}</div>}
        <small className="web-card__preview-hint">Valor proporcional por opção (aproximado quando necessário); o total é arredondado somente ao final.</small>
        </>:<p className="web-card__preview-hint">{maximoSabores===0?'Não há opções disponíveis nesta variação.':'Primeiro escolha quantas opções deseja combinar.'}</p>}
      </section>}
      {grupos.map(grupo=>{
        const quantidades=selecao[grupo.id]||{};
        const totalEscolhido=Object.values(quantidades).reduce((a,b)=>a+b,0);
        return <section key={grupo.id} className="web-card__preview-section" aria-label={`Complemento ${grupo.titulo}`}>
          <div className="web-card__preview-head"><strong>{grupo.titulo}</strong><small>{grupo.obrigatoria?'Obrigatório':'Opcional'} · Mín. {grupo.minimo} / Máx. {grupo.maximo}</small></div>
          {grupo.subtitulo&&<p className="web-card__preview-hint">{grupo.subtitulo}</p>}
          {!grupo.disponivel?<small className="web-card__preview-hint">Complemento indisponível.</small>:
          <div className="web-card__preview-options">{grupo.opcoes.map(o=>{
            const qtd=quantidades[o.id]||0;
            const bloqueado=!principalAtivo||!o.disponivel;
            return <div className="web-card__preview-option" key={o.id}>
              <div className="web-card__preview-option-info">
                {o.imagemUrl?.startsWith('https://')&&<img src={o.imagemUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="web-card__detail-option-thumb"/>}
                <div className="web-card__preview-option-copy"><strong>{o.nome}</strong>{o.descricao&&<small>{o.descricao}</small>}
                  <small>{o.disponivel?(o.acrescimoCentavos===0?'Sem acréscimo':`+ ${valor(o.acrescimoCentavos)}`):o.motivo}</small></div>
              </div>
              {grupo.metodo==='contador'?<div className="web-card__preview-quantity" aria-label={`Quantidade de ${o.nome}`}>
                <Button variant="secondary" aria-label={`Diminuir ${o.nome}`} disabled={bloqueado||qtd===0} onClick={()=>definirQuantidade(grupo.id,o.id,qtd-1)}>−</Button>
                <output aria-live="polite">{qtd}</output>
                <Button variant="secondary" aria-label={`Aumentar ${o.nome}`} disabled={bloqueado||totalEscolhido>=grupo.maximo} onClick={()=>definirQuantidade(grupo.id,o.id,qtd+1)}>+</Button>
              </div>:<Button variant="secondary" aria-pressed={qtd>0} disabled={bloqueado||(!qtd&&grupo.metodo!=='unica'&&totalEscolhido>=grupo.maximo)}
                className={qtd?'web-card__preview-selected':''} onClick={()=>alternarComplemento(grupo,o.id)}>{qtd?'Selecionado':'Selecionar'}</Button>}
            </div>;
          })}</div>}
        </section>;
      })}
      {modo==='comanda'&&<div className="web-card__preview-units"><label htmlFor="mobbi-comanda-quantidade">Quantidade de unidades</label>
        <input id="mobbi-comanda-quantidade" type="number" min="1" max="99" step="1" value={quantidadeUnidades}
          onChange={e=>setQuantidadeUnidades(e.target.value===''?0:Number(e.target.value))}/></div>}
      <div className="web-card__preview-total" aria-live="polite">
        <div><span>Item e opções</span><strong className={preco?.precoPrincipalCentavos===null?'web-card__preview-status':''}>{preco?.precoPrincipalCentavos===null?'Aguardando escolhas':valor(preco?.precoPrincipalCentavos)}</strong></div>
        <div><span>Complementos</span><strong>{valor(preco?.adicionaisCentavos)}</strong></div>
        <div className={`web-card__preview-grand${preco?.totalCentavos===null?' web-card__preview-grand--pending':''}`}><span>{modo==='comanda'?'Subtotal estimado por unidade':'Total simulado'}</span><strong className={preco?.totalCentavos===null?'web-card__preview-status':''}>{preco?.totalCentavos===null?'Aguardando escolhas':valor(preco?.totalCentavos)}</strong></div>
      </div>
      {Boolean(preco?.pendencias.length)&&<div className="web-card__preview-pending" role="status"><strong>Para concluir a simulação:</strong>
        <ul>{preco?.pendencias.map((texto,i)=><li key={`${i}-${texto}`}>{texto}</li>)}</ul></div>}
      <p className="web-card__preview-disclaimer">{modo==='comanda'?'Adicionar ao pedido salva apenas o rascunho local, sem registrar pedido ou cobrança.':'Somente prévia: nenhum pedido, cobrança ou alteração do cadastro é registrado.'}</p>
    </div>}
  </Modal>;
}
