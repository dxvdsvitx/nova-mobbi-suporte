import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { getWebFirestore } from '../../services/firebase-firestore';
import { criarDetectorTempo, normalizarAvisoDeliveryPersistido, COLECAO_EVENTOS_DELIVERY } from './deliveryEventos.model.mjs';
import { avisoCorrida } from './deliveryAvisos.model.mjs';

export type AvisoDelivery = {
  id: string; corridaId: string; tipo: string; codigo: string; data: number;
  referencia: string; descricao: string; lida: boolean;
};
export type EstadoDelivery = 'carregando' | 'disponivel' | 'indisponivel' | 'sem_autorizacao';

let local = criarDetectorTempo();
let avisosPersistidos: AvisoDelivery[] = [];
let avisosTempo: AvisoDelivery[] = [];
let lidos = new Set<string>();
let chaveLeitura = '';
let estadoDelivery: EstadoDelivery = 'sem_autorizacao';
let autorizadoDelivery = false;
let visuaisPermitidos: Set<string> | null = null;
let timerVencimento: ReturnType<typeof setTimeout> | null = null;
const ouvintes = new Set<(a: AvisoDelivery[]) => void>();
let persistirCiencia: ((ids: string[]) => void) | null = null;

function carregarLidos() {
  if (!chaveLeitura) return;
  try {
    const v = JSON.parse(localStorage.getItem(chaveLeitura) || '[]');
    lidos = new Set(Array.isArray(v) ? v.filter((x: unknown) => typeof x === 'string') : []);
  } catch { lidos = new Set(); }
}
function salvarLidos() {
  if (!chaveLeitura) return;
  try { localStorage.setItem(chaveLeitura, JSON.stringify([...lidos].slice(-200))); } catch { /* storage restrito */ }
}
function notificar() {
  const todos = [...avisosPersistidos, ...avisosTempo]
    .sort((a, b) => b.data - a.data || a.id.localeCompare(b.id))
    .slice(0, 50);
  const visiveis = todos.filter(a => !visuaisPermitidos || visuaisPermitidos.has(a.tipo));
  const lista = autorizadoDelivery ? visiveis.map(a => ({ ...a, lida: lidos.has(a.id) })) : [];
  for (const cb of ouvintes) cb(lista);
}
function limparTimer() {
  if (timerVencimento !== null) { clearTimeout(timerVencimento); timerVencimento = null; }
}

export function estadoAvisosDelivery(): EstadoDelivery { return estadoDelivery; }
/** Ciência individual persistida (notificacoesCiencia) substitui o estado local. */
export function definirCienciaDelivery(ciencias: Record<string, unknown> | null) {
  lidos = new Set(Object.keys(ciencias ?? {}));
  notificar();
}
export function registrarPersistenciaCienciaDelivery(fn: ((ids: string[]) => void) | null) { persistirCiencia = fn; }

/** Eventos persistidos (nova corrida / devolvida) via onSnapshot em tempo real. */
export function observarEventosDelivery(tenant: string, receber: (a: AvisoDelivery[]) => void) {
  if (!tenant || typeof tenant !== 'string') { receber([]); return () => {}; }
  const db = getWebFirestore();
  const stop = onSnapshot(
    query(collection(db, 'estabelecimentos', tenant, COLECAO_EVENTOS_DELIVERY), orderBy('criadoEm', 'desc'), limit(50)),
    { includeMetadataChanges: true },
    snap => {
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
      const lista: AvisoDelivery[] = [];
      for (const d of snap.docs) {
        const v = d.data();
        const dataMs = v.criadoEm?.toMillis?.() ?? NaN;
        const aviso = normalizarAvisoDeliveryPersistido(tenant, d.id, v, dataMs);
        if (aviso) lista.push({ ...aviso, lida: false });
      }
      avisosPersistidos = lista;
      estadoDelivery = 'disponivel';
      notificar();
      receber(lista);
    },
    () => { estadoDelivery = 'indisponivel'; notificar(); }
  );
  return stop;
}

/** Eventos dependentes do tempo (sem aceite / atrasada) derivados localmente,
 * com temporizador direcionado ao próximo vencimento. Sem polling ao Firebase.
 * Ciclo condicional: o aviso some quando a corrida é aceita/cancelada. */
export function publicarCorridas(entregas: unknown[], contexto?: { tenant?: string; uid?: string }) {
  if (contexto?.tenant && contexto?.uid) {
    const chave = `mobbi:delivery:avisos:lidos:v1:${contexto.tenant}:${contexto.uid}`;
    if (chave !== chaveLeitura) { chaveLeitura = chave; carregarLidos(); }
  }
  const r = local.atualizar(entregas);
  if (!r.pronto) return;
  let mudou = false;
  for (const ev of r.eventos) {
    const aviso = avisoCorrida(ev);
    if (aviso && !avisosTempo.some(a => a.id === aviso.id)) {
      avisosTempo = [{ ...(aviso as AvisoDelivery), lida: false }, ...avisosTempo].slice(0, 50);
      mudou = true;
    }
  }
  // Condicional: some quando a corrida deixa de estar disponível/em rota.
  const estadoPorId = new Map((Array.isArray(entregas) ? entregas : []).map((e: any) => [e?.id, e?.status]));
  const ativo = (a: AvisoDelivery) => {
    const st = estadoPorId.get(a.corridaId);
    if (st === undefined) return true;
    return a.tipo === 'corrida_atrasada' ? st === 'rota' : st === 'disponivel';
  };
  const antesTempo = avisosTempo.length, antesPersistidos = avisosPersistidos.length;
  avisosTempo = avisosTempo.filter(ativo);
  avisosPersistidos = avisosPersistidos.filter(ativo);
  if (avisosTempo.length !== antesTempo || avisosPersistidos.length !== antesPersistidos) mudou = true;
  limparTimer();
  if (r.proximoVencimento !== null) {
    const espera = Math.max(0, r.proximoVencimento - Date.now()) + 50;
    timerVencimento = setTimeout(() => { timerVencimento = null; publicarCorridas(entregas, contexto); }, espera);
  }
  if (mudou) notificar();
}

export function observarAvisosDelivery(cb: (a: AvisoDelivery[]) => void) {
  ouvintes.add(cb);
  const todos = autorizadoDelivery ? [...avisosPersistidos, ...avisosTempo]
    .filter(a => !visuaisPermitidos || visuaisPermitidos.has(a.tipo))
    .sort((a, b) => b.data - a.data || a.id.localeCompare(b.id))
    .slice(0, 50)
    .map(a => ({ ...a, lida: lidos.has(a.id) })) : [];
  cb(todos);
  return () => { ouvintes.delete(cb); };
}

export function lerAvisoDelivery(id: string) { lidos.add(id); salvarLidos(); notificar(); persistirCiencia?.([id]); }
export function lerTodosDelivery() {
  const ids = [...avisosPersistidos, ...avisosTempo].map(a => a.id);
  for (const id of ids) lidos.add(id);
  salvarLidos(); notificar(); persistirCiencia?.(ids);
}
/** Autorização efetiva de Delivery (vínculo + permissão do módulo). Sem ela,
 * nenhum aviso de corrida é exposto, contado ou reproduzido; a revogação limpa
 * imediatamente o estado e encerra a reprodução sonora correspondente. */
/** Preferência individual de Delivery (visuais). Ausente = padrão habilitado. */
export function definirPreferenciasDelivery(visuais: readonly string[] | null) {
  const novo = Array.isArray(visuais) ? new Set(visuais) : null;
  const igual = (novo === null && visuaisPermitidos === null)
    || (novo !== null && visuaisPermitidos !== null && novo.size === visuaisPermitidos.size && [...novo].every(v => visuaisPermitidos!.has(v)));
  if (igual) return;
  visuaisPermitidos = novo;
  notificar();
}
export function definirAutorizacaoDelivery(autorizado: boolean) {
  if (autorizado === autorizadoDelivery) return;
  autorizadoDelivery = autorizado;
  if (!autorizado) { limparAvisosDelivery(); estadoDelivery = 'sem_autorizacao'; notificar(); return; }
  estadoDelivery = 'carregando';
  notificar();
}
export function limparAvisosDelivery() {
  local = criarDetectorTempo(); avisosPersistidos = []; avisosTempo = []; lidos = new Set();
  estadoDelivery = 'carregando';
  limparTimer(); notificar();
}