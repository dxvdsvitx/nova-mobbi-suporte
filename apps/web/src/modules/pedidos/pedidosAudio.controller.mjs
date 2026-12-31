import {SOM_PEDIDOS_ARQUIVOS, atrasoRepeticaoSom} from './pedidosSom.model.mjs';

/**
 * Canal de reprodução ÚNICO por sessão autenticada.
 * Reutiliza um elemento por tipo, inclusive após encerrar a pré-escuta.
 * Um novo evento interrompe e REINICIA o mesmo WAV, mesmo no meio da reprodução
 * ou durante a pausa entre dois avisos. Nunca empilha Audio ou timers por pedido.
 * Dependências são injetáveis para testar o comportamento sem browser/Firebase.
 */
export function criarControladorAudioPedidos({
  criarAudio=(arquivo)=>new Audio(arquivo),
  agendar=(acao,ms)=>setTimeout(acao,ms),
  cancelar=(id)=>clearTimeout(id),
  aoEstado=()=>{},
  aoErro=()=>{}
}={}){
  let atual=null;
  let geracao=0;
  const elementos=new Map();
  const ouvintes={aoEstado,aoErro};

  function definirOuvintes(novos={}){
    if(typeof novos.aoEstado==='function')ouvintes.aoEstado=novos.aoEstado;
    if(typeof novos.aoErro==='function')ouvintes.aoErro=novos.aoErro;
  }

  function obterAudio(tipo){
    let audio=elementos.get(tipo);
    if(!audio){
      audio=criarAudio(SOM_PEDIDOS_ARQUIVOS[tipo]);
      audio.preload='auto';
      elementos.set(tipo,audio);
    }
    return audio;
  }

  function limpar({notificar=true}={}){
    geracao++;
    const antigo=atual;
    if(!antigo)return;
    atual=null;
    if(antigo.timer!==null){cancelar(antigo.timer);antigo.timer=null;}
    antigo.audio.onended=null;
    antigo.audio.loop=false;
    antigo.audio.pause();
    antigo.audio.currentTime=0;
    if(notificar)ouvintes.aoEstado(antigo.tipo,false);
  }

  function parar(tipo){
    if(tipo && atual?.tipo!==tipo)return;
    limpar();
  }

  async function tocar(tipo,modo,origem='teste'){
    if(!Object.hasOwn(SOM_PEDIDOS_ARQUIVOS,tipo)||!['uma-vez','repetir'].includes(modo)||!['teste','real'].includes(origem))return false;
    // O mesmo tipo reaproveita o elemento atual; outro tipo substitui o canal.
    // O timer de Finalizados é cancelado ANTES de reiniciar o toque.
    const mesmoTipo=atual?.tipo===tipo;
    if(!mesmoTipo)limpar();
    const token=++geracao;
    const item=mesmoTipo?atual:{tipo,audio:obterAudio(tipo),timer:null,modo,origem};
    if(!mesmoTipo)atual=item;
    if(item.timer!==null){cancelar(item.timer);item.timer=null;}
    item.modo=modo;
    item.origem=origem;
    const audio=item.audio;
    const valido=()=>geracao===token && atual===item;
    const erro=(causa)=>{if(!valido())return;limpar();ouvintes.aoErro(tipo,causa,item.origem);};

    // Reinício imediato, sem esperar o áudio anterior terminar.
    if(mesmoTipo)audio.pause();
    audio.currentTime=0;
    audio.loop=tipo==='novo'&&modo==='repetir';
    audio.onended=()=>{
      if(!valido())return;
      const intervalo=atrasoRepeticaoSom(tipo,modo);
      if(intervalo===null){parar(tipo);return;}
      if(intervalo===0)return; // O bip original usa loop nativo.
      item.timer=agendar(()=>{
        item.timer=null;
        if(!valido())return;
        audio.currentTime=0;
        try{Promise.resolve(audio.play()).catch(erro);}catch(causa){erro(causa);}
      },intervalo);
    };
    try{
      await audio.play();
      if(valido())ouvintes.aoEstado(tipo,true);
      return valido();
    }catch(causa){erro(causa);return false;}
  }

  function estaAtivo(tipo,origem){
    return !!atual && (!tipo||atual.tipo===tipo) && (!origem||atual.origem===origem);
  }
  function elemento(tipo){return obterAudio(tipo);}
  function destruir(){limpar({notificar:false});elementos.clear();}
  return {tocar,parar,estaAtivo,destruir,elemento,definirOuvintes};
}

/** Instância única do app: o alarme de pedido novo sobrevive a remontagens da tela. */
let compartilhado=null;
export function obterControladorAudioPedidos(opcoes={}){
  if(!compartilhado)compartilhado=criarControladorAudioPedidos(opcoes);
  return compartilhado;
}