import { useEffect, useRef, useState } from 'react';
import { ModalDesativacao } from './ModalDesativacao';
import type { DuracaoDesativacao } from './cardapio.model.mjs';

/** Ação textual compacta dentro de •••. Não exclui nem altera descendentes. */
export function MenuDisponibilidade({nome,ativo,estabelecimentoId,desabilitado=false,onAlternar}:{nome:string;ativo:boolean;estabelecimentoId:string;desabilitado?:boolean;onAlternar:(modo?:DuracaoDesativacao,fuso?:string)=>Promise<void>}){
  const [aberto,setAberto]=useState(false);
  const [confirmar,setConfirmar]=useState(false);
  const ref=useRef<HTMLSpanElement>(null);
  useEffect(()=>{
    if(!aberto)return;
    const fecharFora=(e:PointerEvent)=>{if(e.target instanceof Node&&!ref.current?.contains(e.target))setAberto(false);};
    const fecharEsc=(e:KeyboardEvent)=>{if(e.key==='Escape')setAberto(false);};
    document.addEventListener('pointerdown',fecharFora);
    document.addEventListener('keydown',fecharEsc);
    return ()=>{document.removeEventListener('pointerdown',fecharFora);document.removeEventListener('keydown',fecharEsc);};
  },[aberto]);
  return <>
  <span ref={ref} className="web-card__availability-menu" onClick={e=>{e.preventDefault();e.stopPropagation();}}>
    <button type="button" className="web-card__item-more" aria-label={`Mais ações para ${nome}`} aria-haspopup="menu" aria-expanded={aberto} disabled={desabilitado}
      onClick={()=>setAberto(v=>!v)}><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>
    {aberto&&<span className="web-card__item-menu" role="menu" aria-label={`Ações para ${nome}`}>
      <button type="button" role="menuitem" onClick={()=>{setAberto(false);if(ativo)setConfirmar(true);else void onAlternar().catch(()=>undefined);}}>{ativo?'Desativar':'Reativar'}</button>
    </span>}
  </span>
    <ModalDesativacao open={confirmar} nome={nome} estabelecimentoId={estabelecimentoId}
      onCancel={()=>setConfirmar(false)} onConfirm={async(modo,fuso)=>{await onAlternar(modo,fuso);setConfirmar(false);}}/>
  </>;
}
