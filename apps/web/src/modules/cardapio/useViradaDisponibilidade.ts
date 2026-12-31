import { useEffect, useState } from 'react';
import { proximaViradaDisponibilidade, type DisponibilidadeCardapio } from './cardapio.model.mjs';
/** Atualização local e única na virada do fuso, com refresh ao retornar à aba. */
export function useViradaDisponibilidade(estados:(DisponibilidadeCardapio|undefined)[]):Date {
  const [agora,setAgora]=useState(()=>Date.now());
  const assinatura=JSON.stringify(estados.map(e=>e?.temporarias||{}));
  useEffect(()=>{
    const atualizar=()=>setAgora(Date.now());
    const foco=()=>atualizar();
    const visibilidade=()=>{if(document.visibilityState==='visible')atualizar();};
    window.addEventListener('focus',foco);
    document.addEventListener('visibilitychange',visibilidade);
    const proxima=proximaViradaDisponibilidade(estados,Date.now());
    const timer=proxima===null?null:window.setTimeout(atualizar,Math.min(2147483647,Math.max(500,proxima-Date.now()+50)));
    return ()=>{if(timer!==null)window.clearTimeout(timer);window.removeEventListener('focus',foco);document.removeEventListener('visibilitychange',visibilidade);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[assinatura,agora]);
  return new Date(agora);
}
