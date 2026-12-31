import { SOM_CORRIDAS_ARQUIVO, ATRASO_REPETICAO_CORRIDA_MS } from './deliverySom.model.mjs';

/**
 * Canal de reprodução ÚNICO do alerta de nova corrida por sessão.
 * Reutiliza um único elemento de áudio; nunca empilha faixas ou timers.
 * Modo "uma-vez": toca uma vez por evento.
 * Modo "repetir": toca, aguarda 4 s após o término e repete enquanto houver corrida disponível.
 */
export function criarControladorAudioCorridas({
  criarAudio = (arquivo) => new Audio(arquivo),
  agendar = (acao, ms) => setTimeout(acao, ms),
  cancelar = (id) => clearTimeout(id),
  aoEstado = () => {},
  aoErro = () => {}
} = {}) {
  let audio = null;
  let tocando = false;
  let modoAtual = 'uma-vez';
  let timer = null;
  let geracao = 0;
  const ouvintes = { aoEstado, aoErro };

  function definirOuvintes(novos = {}) {
    if (typeof novos.aoEstado === 'function') ouvintes.aoEstado = novos.aoEstado;
    if (typeof novos.aoErro === 'function') ouvintes.aoErro = novos.aoErro;
  }

  function obterAudio() {
    if (audio) return audio;
    audio = criarAudio(SOM_CORRIDAS_ARQUIVO);
    audio.preload = 'auto';
    audio.loop = false;
    audio.volume = 1;
    audio.setAttribute?.('playsinline', '');
    audio.addEventListener?.('ended', () => {
      if (modoAtual === 'repetir' && tocando) {
        timer = agendar(() => {
          timer = null;
          if (tocando && modoAtual === 'repetir') void tocar('repetir', 'real');
        }, ATRASO_REPETICAO_CORRIDA_MS);
      } else {
        tocando = false;
        ouvintes.aoEstado(false);
      }
    });
    audio.addEventListener?.('error', () => {
      tocando = false;
      ouvintes.aoEstado(false);
      ouvintes.aoErro('Não foi possível reproduzir o aviso de nova corrida.');
    });
    return audio;
  }

  function limparTimer() {
    if (timer !== null) { cancelar(timer); timer = null; }
  }

  function parar() {
    geracao++;
    limparTimer();
    tocando = false;
    if (audio) {
      try { audio.pause(); } catch {}
      try { audio.currentTime = 0; } catch {}
    }
    ouvintes.aoEstado(false);
  }

  async function tocar(modo = 'uma-vez', origem = 'real') {
    if (!['uma-vez', 'repetir'].includes(modo)) return false;
    const a = obterAudio();
    limparTimer();
    modoAtual = modo;
    const token = ++geracao;
    try {
      a.pause();
      a.currentTime = 0;
      a.loop = false;
      a.muted = false;
      a.volume = 1;
      await a.play();
      if (token !== geracao) return false;
      tocando = true;
      ouvintes.aoEstado(true);
      return true;
    } catch (causa) {
      if (token !== geracao) return false;
      tocando = false;
      ouvintes.aoEstado(false);
      const nome = causa instanceof Error ? causa.name : '';
      ouvintes.aoErro(nome === 'NotAllowedError'
        ? 'O navegador bloqueou o áudio. Autorize a reprodução automática para este site.'
        : 'Não foi possível reproduzir o aviso de nova corrida.');
      return false;
    }
  }

  function estaAtivo() { return tocando; }
  function destruir() { parar(); audio = null; }

  return { tocar, parar, estaAtivo, destruir, definirOuvintes };
}

let compartilhado = null;
export function obterControladorAudioCorridas(opcoes = {}) {
  if (!compartilhado) compartilhado = criarControladorAudioCorridas(opcoes);
  return compartilhado;
}
