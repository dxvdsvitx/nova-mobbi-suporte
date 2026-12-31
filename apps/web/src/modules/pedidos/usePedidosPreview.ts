import {useEffect,useState} from 'react';
import {criarPreviaPedidos,simularAcaoPedido,type AcaoPreviaPedido,type CancelamentoPrevia,type PerfilPreviaPedido} from './pedidosUx.model.mjs';
import type {ResumoFilaPedido} from './pedidosFila.model.mjs';
import type {AbaPedidos} from './pedidos.routes.mjs';
type Previa={chave:string;aba:AbaPedidos;pedidos:ResumoFilaPedido[];perfil:PerfilPreviaPedido;avisoId?:string};
export function usePedidosPreview(chave:string,podeSimular:boolean){
  const [estado,setEstado]=useState<Previa|null>(null);
  const permitido=import.meta.env.DEV&&podeSimular;
  useEffect(()=>{
    setEstado(null);
    if(!permitido)return;
    const receber=(e:Event)=>{
      const acao=(e as CustomEvent).detail;
      if(acao==='iniciar')setEstado({chave,aba:'novos',perfil:'atendimento',pedidos:criarPreviaPedidos()});
      if(acao==='encerrar')setEstado(null);
    };
    window.addEventListener('mobbi:pedidos-preview-v141',receber);
    return ()=>window.removeEventListener('mobbi:pedidos-preview-v141',receber);
  },[chave,permitido]);
  const previa=permitido&&estado?.chave===chave?estado:null;
  function alterar(fn:(p:Previa)=>Previa){if(permitido)setEstado(p=>p?.chave===chave?fn(p):null);}
  return {previa,selecionar:(aba:AbaPedidos)=>alterar(p=>({...p,aba})),definirPerfil:(perfil:PerfilPreviaPedido)=>alterar(p=>({...p,perfil})),limparAviso:()=>alterar(p=>({...p,avisoId:undefined})),operar:(id:string,acao:AcaoPreviaPedido,cancelamento?:CancelamentoPrevia)=>alterar(p=>{const pedidos=simularAcaoPedido(p.pedidos,id,acao,cancelamento);const cancelado=pedidos.find(x=>x.id===id&&x.situacao==='cancelado'&&x!==p.pedidos.find(y=>y.id===id));return {...p,pedidos,avisoId:cancelado?.canceladoPorPrevia==='cozinha'?id:p.avisoId};}),encerrar:()=>setEstado(null)};
}
