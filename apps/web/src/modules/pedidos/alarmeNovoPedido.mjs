/** Alarme contínuo de pedido novo (referência: Mobbi v1 order-sound-service).
 * Híbrido: HTML Audio (principal) + Web Audio API (fallback).
 * Pré-carregamento explícito, Media Session, recuperação em visibilitychange/focus/online/pageshow.
 * Dirigido por "existe pedido novo?" (contadores), não por evento isolado.
 */
import { SOM_PEDIDOS_ARQUIVOS } from './pedidosSom.model.mjs';

export const ALARME_RETRY_MS = 1400;
const ALARM_CYCLE_DURATION = 2.8;

export function criarAlarmeNovoPedido({
  criarAudio = (url) => new Audio(url),
  agendar = (fn, ms) => setTimeout(fn, ms),
  cancelar = (id) => clearTimeout(id),
  janela = typeof window !== 'undefined' ? window : null,
  documento = typeof document !== 'undefined' ? document : null,
  aoEstado = () => {},
} = {}) {
  let audio = null;          // HTML Audio
  let audioContext = null;    // Web Audio
  let alarmBuffer = null;     // Web Audio buffer
  let alarmSource = null;     // Web Audio source
  let alarmGain = null;       // Web Audio gain
  let deveTocar = false;
  let tocando = false;
  let tentando = false;
  let retry = null;
  let ultimoPendentes = 0;
  let desbloqueioInstalado = false;
  let cicloInstalado = false;
  let desbloqueado = false;
  let alarmMediaUnlocked = false;

  function obterAudio() {
    if (audio) return audio;
    audio = criarAudio(SOM_PEDIDOS_ARQUIVOS.novo);
    audio.preload = 'auto';
    audio.loop = true;
    audio.volume = 1;
    audio.setAttribute?.('playsinline', '');
    audio.addEventListener?.('playing', () => { tocando = true; limparRetry(); aoEstado(true); stopWebAudioAlarm(); });
    audio.addEventListener?.('pause', () => { if (deveTocar && !tentando) agendarRetry(); });
    audio.addEventListener?.('ended', () => { if (deveTocar) agendarRetry(250); });
    audio.addEventListener?.('error', () => { if (deveTocar) agendarRetry(); });
    try { audio.load(); } catch {}
    return audio;
  }

  function getAudioContextConstructor() {
    if (typeof window === 'undefined') return null;
    return window.AudioContext || window.webkitAudioContext || null;
  }

  function ensureAudioContext({ userGesture = false } = {}) {
    const Ctor = getAudioContextConstructor();
    if (!Ctor) return null;
    if (!audioContext) {
      if (!userGesture) return null;
      try { audioContext = new Ctor(); } catch { return null; }
      audioContext.addEventListener?.('statechange', () => {
        if (audioContext?.state === 'running' && deveTocar && !tocando) {
          void startOrderAlarm();
        }
      });
    }
    if (userGesture && audioContext.state === 'suspended') {
      try { audioContext.resume(); } catch {}
    }
    return audioContext;
  }

  function createOrderAlarmBuffer(context) {
    if (alarmBuffer) return alarmBuffer;
    const sampleRate = context.sampleRate;
    const buffer = context.createBuffer(1, Math.ceil(sampleRate * ALARM_CYCLE_DURATION), sampleRate);
    const channel = buffer.getChannelData(0);
    const tones = [
      { start: 0.00, duration: 0.17, frequency: 880, volume: 0.34 },
      { start: 0.20, duration: 0.18, frequency: 1080, volume: 0.38 },
      { start: 0.43, duration: 0.16, frequency: 960, volume: 0.30 }
    ];
    tones.forEach(tone => {
      const startIndex = Math.floor(tone.start * sampleRate);
      const total = Math.floor(tone.duration * sampleRate);
      const attack = Math.max(1, Math.floor(0.018 * sampleRate));
      const release = Math.max(1, Math.floor(0.055 * sampleRate));
      for (let i = 0; i < total && startIndex + i < channel.length; i++) {
        const time = i / sampleRate;
        const attackEnv = Math.min(1, i / attack);
        const releaseEnv = Math.min(1, (total - i) / release);
        const env = Math.max(0, Math.min(attackEnv, releaseEnv));
        const fundamental = Math.sin(2 * Math.PI * tone.frequency * time);
        const harmonic = Math.sin(2 * Math.PI * tone.frequency * 2 * time) * 0.18;
        const sample = (fundamental + harmonic) * tone.volume * env;
        channel[startIndex + i] = Math.max(-1, Math.min(1, channel[startIndex + i] + sample));
      }
    });
    alarmBuffer = buffer;
    return buffer;
  }

  function limparRetry() { if (retry !== null) { cancelar(retry); retry = null; } }

  function agendarRetry(ms = ALARME_RETRY_MS) {
    if (retry !== null || !deveTocar) return;
    retry = agendar(() => { retry = null; if (!deveTocar) return; void startOrderAlarm(); }, ms);
  }

  function stopWebAudioAlarm() {
    if (alarmSource) { try { alarmSource.stop(); } catch {} }
    if (alarmSource) { try { alarmSource.disconnect(); } catch {} }
    if (alarmGain) { try { alarmGain.disconnect(); } catch {} }
    alarmSource = null;
    alarmGain = null;
  }

  function stopMediaAlarm() {
    if (!audio) return;
    try { audio.pause(); } catch {}
    try { audio.currentTime = 0; } catch {}
  }

  function stopActiveAlarm({ preserveIntent = false } = {}) {
    if (!preserveIntent) deveTocar = false;
    limparRetry();
    stopMediaAlarm();
    stopWebAudioAlarm();
    tentando = false;
    tocando = false;
    aoEstado(false);
    configureMediaSession(false);
  }

  async function unlockAlarmMedia() {
    const media = obterAudio();
    if (!media.paused && deveTocar) { alarmMediaUnlocked = true; return true; }
    const previous = { loop: media.loop, muted: media.muted, volume: media.volume };
    try {
      media.loop = false; media.muted = true; media.volume = 0; media.currentTime = 0;
      await media.play();
      media.pause(); media.currentTime = 0;
      alarmMediaUnlocked = true;
      return true;
    } catch { return false; }
    finally { media.loop = previous.loop; media.muted = previous.muted; media.volume = previous.volume; }
  }

  async function startMediaAlarm() {
    const media = obterAudio();
    if (!media.paused && !media.ended) return true;
    try {
      media.loop = true; media.muted = false; media.volume = 1;
      if (media.ended) media.currentTime = 0;
      await media.play();
      alarmMediaUnlocked = true;
      tocando = true;
      limparRetry();
      aoEstado(true);
      return true;
    } catch { return false; }
  }

  async function startWebAudioAlarm({ userGesture = false } = {}) {
    if (alarmSource) return true;
    const context = ensureAudioContext({ userGesture });
    if (!context || context.state !== 'running') return false;
    if (!deveTocar) return false;
    try {
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = createOrderAlarmBuffer(context);
      source.loop = true;
      gain.gain.setValueAtTime(0.95, context.currentTime);
      source.connect(gain);
      gain.connect(context.destination);
      alarmSource = source;
      alarmGain = gain;
      source.onended = () => {
        if (alarmSource !== source) return;
        stopWebAudioAlarm();
        if (deveTocar) agendarRetry();
      };
      source.start();
      tocando = true;
      limparRetry();
      aoEstado(true);
      return true;
    } catch { return false; }
  }

  async function startOrderAlarm({ userGesture = false } = {}) {
    if (!deveTocar || tentando) return tocando;
    if (tocando && audio && !audio.paused) return true;
    if (alarmSource) return true;
    tentando = true;
    try {
      if (userGesture) {
        await Promise.allSettled([unlockAlarmMedia(), ensureAudioContext({ userGesture: true })]);
      }
      if (!deveTocar) return false;
      const mediaStarted = await startMediaAlarm();
      if (mediaStarted) { clearMediaRetry(); return true; }
      const webAudioStarted = await startWebAudioAlarm({ userGesture });
      if (webAudioStarted) { clearMediaRetry(); return true; }
      agendarRetry();
      return false;
    } catch (error) {
      console.warn('Não foi possível iniciar o alarme contínuo de pedidos.', error);
      agendarRetry();
      return false;
    } finally { tentando = false; }
  }

  function clearMediaRetry() { limparRetry(); }

  function tentarNotificacaoSistema() {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;
    try {
      new Notification('Pedido novo', { body: 'Há pedidos aguardando aceite.', silent: false, tag: 'mobbi-pedido-novo' });
    } catch {}
  }

  function configureMediaSession(active) {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try { navigator.mediaSession.playbackState = active ? 'playing' : 'none'; } catch {}
  }

  function sincronizar({ pendentes = null, permitido = true } = {}) {
    const n = Number.isFinite(pendentes) ? pendentes : 0;
    const antes = deveTocar;
    deveTocar = permitido === true && n > 0;
    if (!deveTocar) {
      if (antes || tocando) stopActiveAlarm();
      ultimoPendentes = n;
      return false;
    }
    const subiu = n > ultimoPendentes;
    ultimoPendentes = n;
    configureMediaSession(true);
    if (subiu && tocando) {
      // reiniciar
      stopMediaAlarm(); stopWebAudioAlarm(); tocando = false;
      void startOrderAlarm();
    } else {
      void startOrderAlarm();
    }
    return true;
  }

  function parar() { stopActiveAlarm(); }

  function reiniciar() {
    if (!deveTocar || !tocando) return;
    stopMediaAlarm(); stopWebAudioAlarm(); tocando = false;
    void startOrderAlarm();
  }

  async function desbloquear() {
    const media = obterAudio();
    if (tocando && media && !media.paused) return;
    await unlockAlarmMedia();
    const ctx = ensureAudioContext({ userGesture: true });
    if (ctx && ctx.state === 'suspended') { try { await ctx.resume(); } catch {} }
    if (deveTocar && !tocando) void startOrderAlarm({ userGesture: true });
  }

  function preparar() {
    obterAudio();
    if (!desbloqueioInstalado && documento) {
      desbloqueioInstalado = true;
      let desbloqueadoLocal = false;
      const h = () => {
        if (desbloqueadoLocal) return;
        void desbloquear().then(() => { if (tocando) desbloqueadoLocal = true; });
      };
      documento.addEventListener('pointerdown', h, true);
      documento.addEventListener('keydown', h, true);
      documento.addEventListener('touchstart', h, true);
    }
    if (!cicloInstalado && documento && janela) {
      cicloInstalado = true;
      const h = () => { if (deveTocar && !tocando) void startOrderAlarm(); };
      documento.addEventListener('visibilitychange', h);
      janela.addEventListener('focus', h);
      janela.addEventListener('online', h);
      janela.addEventListener('pageshow', h);
    }
  }

  async function tocarAgora() { if (!deveTocar) return false; return await startOrderAlarm({ userGesture: true }); }

  return {
    preparar,
    sincronizar,
    reiniciar,
    parar,
    tocarAgora,
    estaTocando: () => tocando,
    deveTocar: () => deveTocar,
    desbloquear: () => desbloquear(),
  };
}

let instancia = null;
export function obterAlarmeNovoPedido(opcoes) {
  if (!instancia) instancia = criarAlarmeNovoPedido(opcoes);
  return instancia;
}
export function prepararDesbloqueioAlarme() { obterAlarmeNovoPedido().preparar(); }



