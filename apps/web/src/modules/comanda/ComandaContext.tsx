import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { armazenamentoTentativa, comTravaRegistro, conciliarMarcador, type ResultadoConciliacao } from './conciliacaoRegistro.model.mjs';
import { criarControleRegistro, montarRegistroV2, type ComprovanteCriacao } from './registroPedido.model.mjs';
import type { FinalizacaoRascunho } from './finalizacaoPedido.model.mjs';
import { criacaoPedidosConfigurada, registrarPedidoV2, conciliarPedidoV2 } from '../pedidos/pedidos.service';
import type { LinhaRascunhoPedido } from '../pedidos/pedido41d.model.mjs';
import { adicionarComanda, alterarQuantidadeComanda, chaveComanda, gravarComanda, lerComanda, quantidadeComanda, totalComanda } from './comanda.model.mjs';

type Contexto={
  uid:string;estabelecimentoId:string;
  linhas:LinhaRascunhoPedido[];quantidade:number;total:number|null;
  adicionar:(linha:Omit<LinhaRascunhoPedido,'chaveLocal'>)=>void;
  alterarQuantidade:(id:string,quantidade:number)=>void;
  limpar:()=>void;
  registroHabilitado:boolean;registroPendente:boolean;registrando:boolean;
  conciliar:()=>Promise<ResultadoConciliacao>;
  limparSessao:()=>void;
  registrar:(dados:FinalizacaoRascunho)=>Promise<ComprovanteCriacao>;
};
const ComandaContext=createContext<Contexto|null>(null);
function armazenamento(){try{return window.sessionStorage;}catch{return null;}}
function armazenamentoLocal(){try{return window.localStorage;}catch{return null;}}
export function ComandaProvider({uid,estabelecimentoId,children}:{uid:string;estabelecimentoId:string;children:ReactNode}){
  const key=chaveComanda(uid,estabelecimentoId);
  const [linhas,setLinhas]=useState<LinhaRascunhoPedido[]>(()=>lerComanda(armazenamento(),key,estabelecimentoId));
  // Sincronização síncrona do rascunho após cada ação, sem Firestore, listener ou cron.
  const ref=useRef(linhas);
  const [registrando,setRegistrando]=useState(false);
  const registroKey=`${key}:registro-v2`;
  const storage=useMemo(()=>armazenamentoTentativa(armazenamentoLocal(),armazenamento()),[key]);
  const limparPersistido=useCallback(()=>{const s=armazenamento();if(!s)throw Error('Sessão indisponível.');gravarComanda(s,key,[],estabelecimentoId);},[key,estabelecimentoId]);
  const controle=useMemo(()=>criarControleRegistro({storage,key:registroKey,
    enviar:corpo=>registrarPedidoV2(corpo,uid),limparRascunho:limparPersistido}),[storage,registroKey,uid,limparPersistido]);
  function pendente(){try{return Boolean(controle.marcador());}catch{return true;}}
  const [registroPendente,setRegistroPendente]=useState(pendente);
  const registroHabilitado=criacaoPedidosConfigurada()&&(import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO!=='1'||(estabelecimentoId===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT&&uid===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID&&import.meta.env.VITE_MOBBI_NUMERACAO_CAIXA_ATIVA==='1'));
  const registrar=useCallback(async(dados:FinalizacaoRascunho)=>{
    if(!registroHabilitado)throw new Error('Registro ainda não habilitado.');
    if(controle.ocupado)throw new Error('O registro já está em andamento.');
    setRegistrando(true);
    try{
      const resposta=await comTravaRegistro(navigator.locks,registroKey,()=>controle.executar(chave=>montarRegistroV2(estabelecimentoId,ref.current,dados,chave)));
      ref.current=[];setLinhas([]);return resposta;
    }finally{setRegistrando(false);try{setRegistroPendente(Boolean(controle.marcador()));}catch{setRegistroPendente(true);}}
  },[controle,estabelecimentoId,registroHabilitado,registroKey]);
  const conciliar=useCallback(async()=>{
    if(!registroHabilitado)throw Error('Conferência ainda não habilitada.');
    if(registrando)throw Error('Registro em andamento.');
    setRegistrando(true);
    try{
      const r=await comTravaRegistro(navigator.locks,registroKey,()=>conciliarMarcador({storage,key:registroKey,enviar:(chave,hash)=>conciliarPedidoV2(estabelecimentoId,chave,uid,hash),limparRascunho:limparPersistido}));
      if(r.resultado==='registrada'){ref.current=[];setLinhas([]);}return r;
    }finally{setRegistrando(false);try{setRegistroPendente(Boolean(controle.marcador()));}catch{setRegistroPendente(true);}}
  },[registroHabilitado,registrando,registroKey,storage,estabelecimentoId,uid,limparPersistido,controle]);
  useEffect(()=>{const atualizar=(e:StorageEvent)=>{if(e.key===registroKey||e.key===null){try{setRegistroPendente(Boolean(controle.marcador()));}catch{setRegistroPendente(true);}}};window.addEventListener('storage',atualizar);return()=>window.removeEventListener('storage',atualizar);},[controle,registroKey]);
  useEffect(()=>{ref.current=linhas;},[linhas]);
  const aplicar=useCallback((atualizar:(atual:LinhaRascunhoPedido[])=>LinhaRascunhoPedido[])=>{
    if(controle.ocupado||controle.marcador())throw new Error('Existe um registro em andamento ou sem confirmação. Finalize a conferência antes de alterar os itens.');
    const proximas=atualizar(ref.current);
    gravarComanda(armazenamento(),key,proximas,estabelecimentoId);
    ref.current=proximas;
    setLinhas(proximas);
  },[key,estabelecimentoId,controle]);
  const adicionar=useCallback((linha:Omit<LinhaRascunhoPedido,'chaveLocal'>)=>{
    const chaveLocal=globalThis.crypto?.randomUUID?.()||`l_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
    aplicar(atual=>adicionarComanda(atual,{...linha,chaveLocal},estabelecimentoId));
  },[aplicar,estabelecimentoId]);
  const alterarQuantidade=useCallback((id:string,quantidade:number)=>{
    aplicar(atual=>alterarQuantidadeComanda(atual,id,quantidade,estabelecimentoId));
  },[aplicar,estabelecimentoId]);
  const limpar=useCallback(()=>aplicar(()=>[]),[aplicar]);
  const limparSessao=useCallback(()=>{limparPersistido();ref.current=[];setLinhas([]);},[limparPersistido]);
  const contexto=useMemo(()=>({uid,estabelecimentoId,linhas,quantidade:quantidadeComanda(linhas),total:totalComanda(linhas),adicionar,alterarQuantidade,limpar,registroHabilitado,registroPendente,registrando,registrar,conciliar,limparSessao}),[uid,estabelecimentoId,linhas,adicionar,alterarQuantidade,limpar,registroHabilitado,registroPendente,registrando,registrar,conciliar,limparSessao]);
  return <ComandaContext.Provider value={contexto}>{children}</ComandaContext.Provider>;
}
export function useComanda(){const contexto=useContext(ComandaContext);if(!contexto)throw new Error('ComandaProvider ausente.');return contexto;}
