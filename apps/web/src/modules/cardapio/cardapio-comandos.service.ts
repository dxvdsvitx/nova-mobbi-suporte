/** MOBBI — Fase 2: comandos do Cardápio pela fundação (Worker ou Firebase direto).
 * Aditivo: o serviço legado (cardapio.service.ts) continua intacto.
 */
import { getAuth } from 'firebase/auth';
import { doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import { getWebFirebaseApp } from '../../services/firebase-auth';
import { getWebFirestore } from '../../services/firebase-firestore';
import { ESQUEMA_COMANDO } from '@mobbi/fundacao/comando';
import { executarComando } from '@mobbi/fundacao/porta';
import { criarGatewayFirebase } from '@mobbi/fundacao/gateway-firebase';
import { criarGatewayWorker } from '@mobbi/fundacao/gateway-worker';
import { caminhoDoRecibo, executarComRecibo } from '@mobbi/fundacao/recibo';
import { MODOS } from '@mobbi/fundacao/modo';
import { TIPOS_CARDAPIO, validarParametrosCardapio, planejarCardapio } from '@mobbi/dominio-cardapio/comandos';

export type PoliticaCardapio = { esquema: 1; modo: 'PADRAO' | 'CONTINGENCIA' | 'RECUPERANDO'; versao: number; atorUid: string; eventoId: string; motivo: string; atualizadoEm: number };

const ID = /^[A-Za-z0-9_-]{1,128}$/;

function endpointCardapio(): string {
  const valor = String(import.meta.env.VITE_MOBBI_CARDAPIO_WORKER_URL || '').trim().replace(/\/$/, '');
  try {
    const url = new URL(valor);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/' ? url.origin : '';
  } catch { return ''; }
}

/** Lê a política vigente no Firestore (nunca no Worker). Sem documento, o estado inicial é PADRAO v1. */
export async function lerPoliticaCardapio(): Promise<PoliticaCardapio> {
  const snap = await getDocFromServer(doc(getWebFirestore(), 'infraestruturaWeb', 'politicaModo'));
  if (!snap.exists()) {
    return { esquema: 1, modo: MODOS.PADRAO, versao: 1, atorUid: 'sistema', eventoId: 'inicial', motivo: 'Estado inicial', atualizadoEm: Date.now() };
  }
  const dados = snap.data() as Partial<PoliticaCardapio>;
  return {
    esquema: 1,
    modo: dados.modo === MODOS.CONTINGENCIA || dados.modo === MODOS.RECUPERANDO ? dados.modo : MODOS.PADRAO,
    versao: Number.isSafeInteger(dados.versao) && Number(dados.versao) >= 1 ? Number(dados.versao) : 1,
    atorUid: typeof dados.atorUid === 'string' ? dados.atorUid : 'sistema',
    eventoId: typeof dados.eventoId === 'string' ? dados.eventoId : 'inicial',
    motivo: typeof dados.motivo === 'string' ? dados.motivo : 'Política vigente',
    atualizadoEm: Date.now(),
  };
}

function sessao(uid: string) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario || usuario.uid !== uid) throw Error('Sessão alterada.');
  return usuario;
}

type Tx = {
  get: (r: unknown) => Promise<{ exists: () => boolean; data: () => Record<string, unknown> }>;
  set: (r: unknown, d: unknown) => void;
  update: (r: unknown, d: unknown) => void;
  delete: (r: unknown) => void;
};

type Plano = { dados: Record<string, unknown> | null; resultado: Record<string, unknown>; grupos?: { id: string; novo: boolean; dados: Record<string, unknown> }[] };

async function lerAlvo(tx: Tx, db: unknown, cmd: { tenantId: string; tipo: string; parametros: Record<string, unknown> }, id: string) {
  const base = `estabelecimentos/${cmd.tenantId}`;
  if (cmd.tipo === TIPOS_CARDAPIO.CATEGORIA_CRIAR) return { id };
  if (cmd.tipo === TIPOS_CARDAPIO.CATEGORIA_EDITAR) {
    const snap = await tx.get(doc(db as never, `${base}/cardapioCategorias/${String(cmd.parametros.categoriaId)}`));
    return { existe: snap.exists() };
  }
  if (cmd.tipo === TIPOS_CARDAPIO.CATEGORIA_EXCLUIR) {
    throw Error('Exclusão temporariamente indisponível. Tente novamente mais tarde.');
  }
  if (cmd.tipo === TIPOS_CARDAPIO.ITEM_SALVAR) {
    const itemId = cmd.parametros.itemId as string | null | undefined;
    if (!itemId) return { existe: false, id };
    const snap = await tx.get(doc(db as never, `${base}/cardapioItens/${itemId}`));
    return { existe: snap.exists(), id };
  }
  if (cmd.tipo === TIPOS_CARDAPIO.ITEM_EXCLUIR) {
    const snap = await tx.get(doc(db as never, `${base}/cardapioItens/${String(cmd.parametros.itemId)}`));
    return { existe: snap.exists() };
  }
  if (cmd.tipo === TIPOS_CARDAPIO.ITEM_DISPONIBILIDADE) {
    const snap = await tx.get(doc(db as never, `${base}/cardapioItens/${String(cmd.parametros.itemId)}`));
    return { item: snap.exists() ? snap.data() : null };
  }
  throw Error('Comando de cardápio desconhecido.');
}

function gravarAlvo(tx: Tx, db: unknown, cmd: { tenantId: string; tipo: string; parametros: Record<string, unknown> }, parametros: Record<string, unknown>, plano: Plano, id: string, uid: string) {
  const base = `estabelecimentos/${cmd.tenantId}`;
  if (cmd.tipo === TIPOS_CARDAPIO.CATEGORIA_CRIAR) {
    tx.set(doc(db as never, `${base}/cardapioCategorias/${id}`), { ...plano.dados, criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() });
    return;
  }
  if (cmd.tipo === TIPOS_CARDAPIO.CATEGORIA_EDITAR) {
    tx.update(doc(db as never, `${base}/cardapioCategorias/${String(parametros.categoriaId)}`), { ...plano.dados, atualizadoEm: serverTimestamp() });
    return;
  }
  if (cmd.tipo === TIPOS_CARDAPIO.ITEM_DISPONIBILIDADE) {
    tx.update(doc(db as never, `${base}/cardapioItens/${String(parametros.itemId)}`), { ...plano.dados, atualizadoEm: serverTimestamp() });
    return;
  }
  if (cmd.tipo === TIPOS_CARDAPIO.ITEM_EXCLUIR) {
    tx.delete(doc(db as never, `${base}/cardapioItens/${String(parametros.itemId)}`));
    return;
  }
  if (cmd.tipo === TIPOS_CARDAPIO.ITEM_SALVAR) {
    if (parametros.itemId) {
      tx.update(doc(db as never, `${base}/cardapioItens/${String(parametros.itemId)}`), { ...plano.dados, atualizadoEm: serverTimestamp() });
    } else {
      tx.set(doc(db as never, `${base}/cardapioItens/${id}`), { ...plano.dados, criadoEm: serverTimestamp(), criadoPor: uid, atualizadoEm: serverTimestamp() });
    }
    for (const g of plano.grupos || []) {
      const grupo = doc(db as never, `${base}/cardapioGrupos/${g.id}`);
      if (g.novo) tx.set(grupo, { ...g.dados, criadoEm: serverTimestamp(), criadoPor: uid, atualizadoEm: serverTimestamp() });
      else tx.update(grupo, { ...g.dados, atualizadoEm: serverTimestamp() });
    }
    return;
  }
  throw Error('Comando de cardápio desconhecido.');
}

/** Executa um comando do Cardápio pelo transporte do modo vigente. */
export async function executarComandoCardapio(tenantId: string, uid: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia: string) {
  if (!ID.test(tenantId)) throw Error('Estabelecimento inválido.');
  const usuario = sessao(uid);
  const validados = validarParametrosCardapio(tipo, parametros);
  const politica = await lerPoliticaCardapio();
  const comando = {
    esquema: ESQUEMA_COMANDO,
    tenantId,
    atorUid: uid,
    tipo,
    chaveIdempotencia,
    parametros: validados,
    versaoEsperada: 0,
    modoVersao: politica.versao,
  };
  const gateways: Record<string, unknown> = {};
  const endpoint = endpointCardapio();
  if (endpoint) gateways.worker = criarGatewayWorker({ endpoint, obterToken: async () => usuario.getIdToken() });
  gateways.firebase = criarGatewayFirebase({
    executarTransacao: async (cmd, { id, impressao }) => {
      const db = getWebFirestore();
      const caminho = caminhoDoRecibo(cmd.tenantId, id);
      return runTransaction(db, async tx => {
        const reciboSnap = await tx.get(doc(db, caminho));
        const recibo = reciboSnap.exists() ? reciboSnap.data() : null;
        if (recibo) {
          return executarComRecibo({ ler: async () => recibo as never, gravar: () => {}, caminho, comando: cmd, id, impressao, aplicar: () => ({ versao: 0 }) });
        }
        const alvo = await lerAlvo(tx as never, db, cmd, id);
        const plano = planejarCardapio(cmd.tipo, cmd.parametros, alvo) as Plano;
        gravarAlvo(tx as never, db, cmd, cmd.parametros, plano, id, cmd.atorUid);
        return executarComRecibo({
          ler: async () => null,
          gravar: (c, d) => tx.set(doc(db, c), d),
          caminho, comando: cmd, id, impressao,
          aplicar: () => ({ versao: 1, dados: plano.resultado }),
        });
      }, { maxAttempts: 1 });
    },
  });
  return executarComando({ comando, politica, gateways: gateways as never });
}

/** Executa um comando com o uid da sessão atual. */
export async function comandoCardapio(tenantId: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia: string) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario) throw Error('Sessão expirada.');
  return executarComandoCardapio(tenantId, usuario.uid, tipo, parametros, chaveIdempotencia);
}

/** Converte o resultado em dados ou lança erro com code compatível com o tratamento existente. */
export function exigirCardapio<T>(resultado: { ok: boolean; codigo: string; mensagem?: string; dados?: unknown }): T {
  if (resultado.ok) return resultado.dados as T;
  const code = resultado.codigo === 'NEGADO' ? 'permission-denied'
    : resultado.codigo === 'CONFLITO' ? 'aborted'
    : resultado.codigo === 'INVALIDO' ? 'invalid-argument'
    : 'unavailable';
  throw Object.assign(Error(resultado.mensagem || 'Operação não confirmada. Consulte novamente.'), { code });
}
