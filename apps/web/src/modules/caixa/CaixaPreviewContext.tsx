import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {criarSimulacaoCaixa,simularOperacaoCaixa,type CaixaUxEstado} from './caixa-ux.model.mjs';
import {irParaWeb} from '../cardapio/web-routes.mjs';
import {useCaixaReal} from './CaixaRealContext';
import {CARDAPIO_INICIO} from '../cardapio/cardapio.model.mjs';

type Preview={estado:CaixaUxEstado|null;operar:(acao:'abrir'|'fechar')=>void};
const Context=createContext<Preview>({estado:null,operar:()=>{}});
export const useCaixaPreview=()=>useContext(Context);
/** Estado exclusivamente em memória, isolado pela chave UID/tenant do ComandaProvider. */
export function CaixaPreviewProvider({children,papel}:{children:ReactNode;papel:'responsavel'|'colaborador'}){
  const {habilitado}=useCaixaReal();
  const [estado,setEstado]=useState<CaixaUxEstado|null>(null);
  useEffect(()=>{
    if(!import.meta.env.DEV)return;
    if(habilitado)return;
    function receber(event:Event){
      const acao=(event as CustomEvent).detail;
      if(acao==='encerrar'){setEstado(null);return;}
      if(acao==='iniciar'&&irParaWeb(CARDAPIO_INICIO))setEstado(criarSimulacaoCaixa());
    }
    window.addEventListener('mobbi:caixa-preview-v136',receber);
    return ()=>window.removeEventListener('mobbi:caixa-preview-v136',receber);
  },[habilitado]);
  function operar(acao:'abrir'|'fechar'){
    if(habilitado||!import.meta.env.DEV||papel!=='responsavel')return;
    const agora=Date.now();
    setEstado(atual=>atual?simularOperacaoCaixa(atual,acao,agora):null);
  }
  return <Context.Provider value={{estado:habilitado?null:(import.meta.env.DEV?estado:null),operar}}>{children}</Context.Provider>;
}
