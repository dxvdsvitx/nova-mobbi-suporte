import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog, useToast } from '@mobbi/ui';
import { excluirItem, atualizarDisponibilidadeItem, type Item } from './cardapio.service';
import { CARDAPIO_NOVO, rotaEditarItem } from './cardapio.model.mjs';
import { irParaWeb } from './web-routes.mjs';
import { ModalDesativacao } from './ModalDesativacao';
import type { DuracaoDesativacao } from './cardapio.model.mjs';

type Props = {
  estabelecimentoId:string;
  id:string;
  nome:string;
  podeExcluir:boolean;
  ativo?:boolean;
  bloqueado?:boolean;
  /** Na listagem mobile, Editar fica no menu em vez de botão separado. */
  mobileMenuEdit?:boolean;
  onAlterado?:(item:Item)=>void;
  onExcluido:()=>void;
};

/** Ações discretas, sem botões dentro do link clicável de detalhes. */
export function CardapioAcoesItem({estabelecimentoId,id,nome,podeExcluir,ativo=true,bloqueado=false,mobileMenuEdit=false,onAlterado,onExcluido}:Props) {
  const toast=useToast();
  const [menu,setMenu]=useState(false);
  const [confirmacao,setConfirmacao]=useState(false);
  const [confirmarDesativacao,setConfirmarDesativacao]=useState(false);
  const [excluindo,setExcluindo]=useState(false);
  const [alterando,setAlterando]=useState(false);
  const [erro,setErro]=useState('');
  const menuRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!menu)return;
    const fora=(event:PointerEvent)=>{if(event.target instanceof Node && !menuRef.current?.contains(event.target))setMenu(false);};
    const esc=(event:KeyboardEvent)=>{if(event.key==='Escape')setMenu(false);};
    document.addEventListener('pointerdown',fora);
    document.addEventListener('keydown',esc);
    return ()=>{document.removeEventListener('pointerdown',fora);document.removeEventListener('keydown',esc);};
  },[menu]);
  async function alternarDisponibilidade(modo:DuracaoDesativacao='manual',fuso=''){
    if(alterando||bloqueado)return;
    setAlterando(true);setMenu(false);
    try{
      const atualizado=await atualizarDisponibilidadeItem(estabelecimentoId,id,[{tipo:'item'}],!ativo,modo,fuso);
      onAlterado?.(atualizado);
      toast.success(ativo?'Item desativado.':'Item reativado.');
    }catch(e){
      const codigo=typeof e==='object'&&e!==null&&'code' in e?String(e.code):'';
      const mensagem=codigo==='permission-denied'?'As Rules não autorizaram a alteração de disponibilidade.':e instanceof Error?e.message:'Não foi possível atualizar a disponibilidade.';
      toast.error(mensagem);throw new Error(mensagem);
    }finally{setAlterando(false);}
  }
  async function confirmarExclusao(){
    if(excluindo || !podeExcluir)return;
    setExcluindo(true);setErro('');
    try {
      await excluirItem(estabelecimentoId,id);
      setConfirmacao(false);
      toast.success('Item excluído.');
      onExcluido();
    } catch(e) {
      const codigo=typeof e==='object' && e!==null && 'code' in e ? String(e.code) : '';
      setErro(codigo==='permission-denied'?'As Rules não autorizaram a exclusão. Apenas o responsável pode excluir itens.':e instanceof Error?e.message:'Não foi possível excluir o item.');
    } finally {setExcluindo(false);}
  }
  return <div className="web-card__item-actions" onClick={event=>event.stopPropagation()}>
    <button className="web-card__item-edit" type="button" onClick={()=>irParaWeb(rotaEditarItem(id))}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m16.9 4.6 2.5 2.5M4 20l4.4-.9L19 7.5a1.8 1.8 0 0 0-2.5-2.5L5 16.7 4 20Z"/></svg>
      Editar
    </button>
    <div className="web-card__item-menu-wrap" ref={menuRef}>
      <button type="button" className="web-card__item-more" aria-label={`Mais ações para ${nome}`} aria-haspopup="menu" aria-expanded={menu} disabled={alterando||bloqueado} onClick={()=>setMenu(m=>!m)}>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>
      </button>
      {menu && <div className="web-card__item-menu" role="menu" aria-label={`Ações para ${nome}`}>
        {mobileMenuEdit && <button type="button" role="menuitem" className="web-card__item-menu-edit" onClick={()=>{setMenu(false);irParaWeb(rotaEditarItem(id));}}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m16.9 4.6 2.5 2.5M4 20l4.4-.9L19 7.5a1.8 1.8 0 0 0-2.5-2.5L5 16.7 4 20Z"/></svg>
          Editar
        </button>}
        <button type="button" role="menuitem" onClick={()=>{setMenu(false);irParaWeb(`${CARDAPIO_NOVO}?duplicar=${encodeURIComponent(id)}`);}}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>
          Duplicar
        </button>
        <button type="button" role="menuitem" onClick={()=>{setMenu(false);if(ativo)setConfirmarDesativacao(true);else void alternarDisponibilidade().catch(()=>undefined);}}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ativo?<><path d="M12 3v9"/><path d="M6.4 6.5a9 9 0 1 0 11.2 0"/></>:<><path d="M3 11a9 9 0 1 1 2.6 6.4"/><path d="M3 4v7h7"/></>}</svg>{ativo?'Desativar':'Reativar'}</button>
        {podeExcluir && <button type="button" role="menuitem" className="web-card__item-menu-danger" onClick={()=>{setMenu(false);setErro('');setConfirmacao(true);}}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>
          Excluir
        </button>}
      </div>}
    </div>
    <ModalDesativacao open={confirmarDesativacao} nome={nome} estabelecimentoId={estabelecimentoId}
      onCancel={()=>setConfirmarDesativacao(false)} onConfirm={async(modo,fuso)=>{await alternarDisponibilidade(modo,fuso);setConfirmarDesativacao(false);}}/>
    <ConfirmDialog open={confirmacao} title="Excluir item" target={nome} destructive confirmLabel="Excluir item"
      onCancel={()=>{if(!excluindo)setConfirmacao(false);}} onConfirm={confirmarExclusao}
      message={<>
        A exclusão é definitiva e também remove as variações e os sabores deste item. Grupos de complementos compartilhados serão preservados.
        {erro && <span role="alert"> {erro}</span>}
      </>}/>

  </div>;
}
