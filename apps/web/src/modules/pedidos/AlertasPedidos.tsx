import {createContext, useContext, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Dispatch, type SetStateAction} from 'react';
import {Button, InlineNotice, Modal, SelectField} from '@mobbi/ui';
import {PEDIDOS_ABAS} from './pedidos.routes.mjs';
import {
  chavePreferenciasSom, normalizarPreferenciasSom,
  type ModoSomPedido, type PreferenciasSomPedidos, type TipoSomPedido
} from './pedidosSom.model.mjs';
import {criarControladorAudioPedidos} from './pedidosAudio.controller.mjs';
import {criarPoliticaToques,modoSomReal} from './politicaToques.model.mjs';

type EventoReal={tipo:TipoSomPedido;id:string};
type Props={activeHref:string};
type AudioContexto={permitidos:readonly TipoSomPedido[];config:PreferenciasSomPedidos;setConfig:Dispatch<SetStateAction<PreferenciasSomPedidos>>;tocando:Record<TipoSomPedido,boolean>;testeAtivo:(tipo:TipoSomPedido)=>boolean;erro:string;setErro:Dispatch<SetStateAction<string>>;testar:(tipo:TipoSomPedido,origem?:'teste'|'real')=>Promise<boolean>;parar:(tipo:TipoSomPedido)=>void;pararTeste:()=>void};
const AudioContext=createContext<AudioContexto|null>(null);
export const useAudioPedidos=()=>useContext(AudioContext);
const TIPOS:TipoSomPedido[]=['novo','finalizado'];
const DESCRICOES:Record<TipoSomPedido,string>={
  novo:'Bip original da Mobbi para pedidos que aguardam aceite.',
  finalizado:'Aviso breve de pedido pronto, com pausa entre repetições.'
};

function IconeVolume({mudo}:{mudo:boolean}){
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M11 5 6 9H3v6h3l5 4V5Z"/>
    {mudo?<path d="m16 9 5 6m0-6-5 6"/>:<><path d="M15 9a4 4 0 0 1 0 6"/><path d="M18 6a8 8 0 0 1 0 12"/></>}
  </svg>;
}
function carregar(usuarioId:string,estabelecimentoId:string):PreferenciasSomPedidos{
  const chave=chavePreferenciasSom(usuarioId,estabelecimentoId);
  if(chave)try{return normalizarPreferenciasSom(JSON.parse(localStorage.getItem(chave)||'null'));}catch{/* Navegador pode restringir storage. */}
  return normalizarPreferenciasSom(null);
}

/** Um canal de áudio por sessão, compartilhado entre a central e o teste manual. */
export function AudioPedidosProvider({usuarioId,estabelecimentoId,evento=null,eventos,pendentesNovos=null,ativo,permitidos=ativo?TIPOS:[],children}:{usuarioId:string;estabelecimentoId:string;evento?:EventoReal|null;eventos?:EventoReal[];pendentesNovos?:number|null;ativo:boolean;permitidos?:readonly TipoSomPedido[];children:ReactNode}){
  const [config,setConfig]=useState<PreferenciasSomPedidos>(()=>carregar(usuarioId,estabelecimentoId));
  const [tocando,setTocando]=useState<Record<TipoSomPedido,boolean>>({novo:false,finalizado:false});
  const [erro,setErro]=useState('');
  const politica=useRef<ReturnType<typeof criarPoliticaToques>|null>(null);
  if(!politica.current)politica.current=criarPoliticaToques();
  const novosFalharam=useRef(false);
  const [bloqueado,setBloqueado]=useState(false);
  const controlador=useRef<ReturnType<typeof criarControladorAudioPedidos>|null>(null);
  if(!controlador.current)controlador.current=criarControladorAudioPedidos({aoEstado:(tipo,ativo)=>setTocando(antes=>({...antes,[tipo]:ativo})),aoErro:(tipo,causa,origem)=>{if(tipo==='novo'&&origem==='real'){novosFalharam.current=true;setBloqueado(true);}const nome=causa instanceof Error?causa.name:'';if(import.meta.env.DEV)console.warn('Mobbi: falha de áudio',tipo,nome||'desconhecida');setErro(nome==='NotAllowedError'?'O navegador bloqueou o áudio. Toque na tela para liberar o aviso.':'Não foi possível reproduzir o aviso. Abra Toque e use Ouvir som para testar.');}});
  const chave=chavePreferenciasSom(usuarioId,estabelecimentoId);
  useEffect(()=>{if(chave)try{localStorage.setItem(chave,JSON.stringify(config));}catch{/* Preferência local opcional. */}},[chave,config]);
  const parar=useCallback((tipo:TipoSomPedido)=>controlador.current?.parar(tipo),[]);
  const pararTeste=useCallback(()=>{for(const t of TIPOS)if(controlador.current?.estaAtivo(t,'teste'))parar(t);},[parar]);
  useLayoutEffect(()=>()=>controlador.current?.destruir(),[]);
  const chavePermitidos=permitidos.join(',');
  useLayoutEffect(()=>{for(const t of TIPOS)if(!permitidos.includes(t))parar(t);},[chavePermitidos,parar]);
  const testar=useCallback(async(tipo:TipoSomPedido,origem:'teste'|'real'='teste')=>{
    if(!permitidos.includes(tipo)||!config[tipo].ativo)return false;
    // Um clique em Ouvir som recupera o alerta operacional bloqueado,
    // sem transformá-lo em pré-escuta que seria cancelada ao fechar o modal.
    if(origem==='teste'&&tipo==='novo'&&novosFalharam.current&&ativo&&pendentesNovos!==null&&pendentesNovos>0)origem='real';
    // Não trocar um alarme operacional por uma pré-escuta ou por pronto durante bip insistente.
    if(origem==='teste'&&controlador.current?.estaAtivo(undefined,'real')){setErro('Há um aviso real tocando. Resolva-o ou silencie o tipo antes de testar.');return false;}
    if(origem==='real'&&tipo==='finalizado'&&controlador.current?.estaAtivo('novo','real'))return false;
    if(tipo==='novo'&&origem==='real')novosFalharam.current=false;
    setErro('');
    const ok=(await controlador.current?.tocar(tipo,origem==='real'?modoSomReal(tipo,config[tipo].modo):config[tipo].modo,origem))??false;
    if(ok&&tipo==='novo'&&origem==='real')setBloqueado(false);
    return ok;
  },[config,chavePermitidos,ativo,pendentesNovos]);
  useEffect(()=>{
    const canal=controlador.current;
    const configEfetiva={novo:{...config.novo,ativo:permitidos.includes('novo')&&config.novo.ativo},finalizado:{...config.finalizado,ativo:permitidos.includes('finalizado')&&config.finalizado.ativo}};
    const plano=politica.current!.atualizar({ativo,pendentesNovos,evento,eventos,config:configEfetiva,novoTocando:!!canal?.estaAtivo('novo','real')});
    // Silêncio por perda de autorização/confirmação ou desligamento; no fluxo
    // normal, aceitar um só pedido nunca para o bip se ainda há Novos.
    if(plano.pararNovos)novosFalharam.current=false;
    if(plano.pararNovos)setBloqueado(false);
    if(plano.pararNovos&&canal?.estaAtivo('novo','real'))parar('novo');
    if(plano.pararFinalizados&&canal?.estaAtivo('finalizado','real'))parar('finalizado');
    if(plano.tocar && plano.tocar !== 'novo')void testar(plano.tocar,'real');
  },[ativo,evento?.id,eventos,pendentesNovos,config,tocando,parar,testar,chavePermitidos]);
  // Após atualizar a página, o navegador pode bloquear o áudio até o primeiro toque.
  // O alerta fica pendente e dispara no primeiro gesto do usuário.
  useEffect(()=>{
    if(!bloqueado||!ativo||pendentesNovos===null||pendentesNovos<=0)return;
    const tentar=()=>{if(novosFalharam.current)void testar('novo','real');};
    const eventos=['pointerdown','keydown','touchstart'];
    for(const ev of eventos)window.addEventListener(ev,tentar,{passive:true});
    return()=>{for(const ev of eventos)window.removeEventListener(ev,tentar);};
  },[bloqueado,ativo,pendentesNovos,testar]);
  return <AudioContext.Provider value={{permitidos,config,setConfig,tocando,testeAtivo:tipo=>!!controlador.current?.estaAtivo(tipo,'teste'),erro,setErro,testar,parar,pararTeste}}>{children}</AudioContext.Provider>;
}
export function AlertasPedidos({activeHref}:Props){
  const audio=useAudioPedidos();
  if(!audio||!audio.permitidos.length)return null;
  return <AlertasPedidosControle key={audio.permitidos.join(',')} activeHref={activeHref} audio={audio}/>;
}
function AlertasPedidosControle({activeHref,audio}:{activeHref:string;audio:AudioContexto}){
  const {config,setConfig,testeAtivo,erro,setErro,testar,parar,pararTeste}=audio;
  const [aberto,setAberto]=useState(false);
  const [selecionado,setSelecionado]=useState<TipoSomPedido>(audio.permitidos[0]);
  useEffect(()=>()=>pararTeste(),[pararTeste]);
  function alternarAtivo(tipo:TipoSomPedido){
    parar(tipo);
    setConfig(antes=>({...antes,[tipo]:{...antes[tipo],ativo:!antes[tipo].ativo}}));
  }
  function alterarModo(tipo:TipoSomPedido,modo:ModoSomPedido){
    parar(tipo); // Alterações durante a pausa também cancelam a repetição agendada.
    setConfig(antes=>({...antes,[tipo]:{...antes[tipo],modo}}));
  }
  function escolher(tipo:TipoSomPedido){pararTeste();setErro('');setSelecionado(tipo);}
  function fechar(){pararTeste();setAberto(false);setErro('');}
  const preferido=activeHref===PEDIDOS_ABAS[2].href?'finalizado':'novo';
  const tipoCabecalho=audio.permitidos.includes(preferido)?preferido:audio.permitidos[0];
  const toqueAtivo=config[tipoCabecalho].ativo;
  function abrir(){pararTeste();setErro('');setSelecionado(tipoCabecalho);setAberto(true);}

  return <>
    <Button className="web-pedidos__toque-action" variant={toqueAtivo?'soft':'secondary'} onClick={abrir} aria-label={`Toque: ${toqueAtivo?'ligado':'desligado'}`}>
      <span className="web-pedidos__toque-content"><IconeVolume mudo={!toqueAtivo}/>Toque</span>
    </Button>
    <Modal open={aberto} title="Configurar toque" onRequestClose={fechar} className="web-pedidos__sound-modal"
      footer={<>
        <Button variant="secondary" disabled={!config[selecionado].ativo} onClick={()=>testeAtivo(selecionado)?pararTeste():void testar(selecionado)}>
          {testeAtivo(selecionado)?'Parar teste':'Ouvir som'}
        </Button>
        <Button variant="primary" onClick={fechar}>Concluir</Button>
      </>}>
      <div className="web-pedidos__sound-settings">
        <div className="web-pedidos__sound-target">
          <SelectField label="Aviso a configurar" value={selecionado}
            onChange={event=>escolher(event.currentTarget.value==='finalizado'?'finalizado':'novo')}
            options={[{value:'novo' as const,label:'Pedido novo'},{value:'finalizado' as const,label:'Pedido finalizado'}].filter(op=>audio.permitidos.includes(op.value))}/>
          <p className="web-pedidos__sound-intro">{DESCRICOES[selecionado]}</p>
        </div>
        <div className="web-pedidos__sound-row">
          <div className="web-pedidos__sound-row-text"><strong>Alerta</strong><small>{config[selecionado].ativo?'Ligado neste navegador':'Silenciado neste navegador'}</small></div>
          <Button className="web-pedidos__sound-switch" variant={config[selecionado].ativo?'soft':'secondary'} aria-pressed={config[selecionado].ativo} onClick={()=>alternarAtivo(selecionado)}>
            <span className="web-pedidos__sound-switch-content"><IconeVolume mudo={!config[selecionado].ativo}/>{config[selecionado].ativo?'Ligado':'Desligado'}</span>
          </Button>
        </div>
        <div className="web-pedidos__sound-mode" role="group" aria-label="Frequência do aviso">
          <span className="web-pedidos__sound-mode-label">Reprodução</span>
          <div className="web-pedidos__sound-choices">
            <Button className="web-pedidos__sound-choice" variant={config[selecionado].modo==='uma-vez'?'soft':'secondary'} aria-pressed={config[selecionado].modo==='uma-vez'} onClick={()=>alterarModo(selecionado,'uma-vez')}>Uma vez</Button>
            <Button className="web-pedidos__sound-choice" variant={config[selecionado].modo==='repetir'?'soft':'secondary'} aria-pressed={config[selecionado].modo==='repetir'} onClick={()=>alterarModo(selecionado,'repetir')}>Repetir</Button>
          </div>
          {selecionado==='finalizado'&&config.finalizado.modo==='repetir'&&<small className="web-pedidos__sound-delay">Pausa de 3 segundos entre os toques no teste. Avisos reais tocam uma vez até a integração com Cobrar.</small>}
        </div>
        {erro&&<InlineNotice tone="danger">{erro}</InlineNotice>}
        <p className="web-pedidos__sound-note">O toque é configurado neste navegador. Avisos reais dependem da fila autorizada e da liberação de áudio pelo navegador.</p>
      </div>
    </Modal>
  </>;
}

