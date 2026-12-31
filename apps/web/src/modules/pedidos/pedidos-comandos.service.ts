/** MOBBI — Fase 2: comandos de Pedidos pela fundação (Worker ou Firebase direto).
 * Aditivo: o serviço legado (pedidosTransicoes.service.ts) continua intacto.
 */
import { getAuth } from 'firebase/auth';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { getWebFirebaseApp } from '../../services/firebase-auth';
import { getWebFirestore } from '../../services/firebase-firestore';
import { ESQUEMA_COMANDO } from '@mobbi/fundacao/comando';
import { executarComando } from '@mobbi/fundacao/porta';
import { criarGatewayFirebase } from '@mobbi/fundacao/gateway-firebase';
import { criarGatewayWorker } from '@mobbi/fundacao/gateway-worker';
import { caminhoDoRecibo, executarComRecibo } from '@mobbi/fundacao/recibo';
import { TIPOS_PEDIDOS, validarParametrosPedidos, planejarPedidos } from '@mobbi/dominio-pedidos/comandos';
import { intencaoCanonicaV2 } from '../../../../../infra/cloudflare/pedidos/src/contrato-criacao-v2.mjs';
import { lerPoliticaModo, endpointWorker, exigirComando, chaveComando } from '../../services/politica-modo';

const ID = /^[A-Za-z0-9_-]{1,128}$/;

function sessao(uid: string) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario || usuario.uid !== uid) throw Error('Sessão alterada.');
  return usuario;
}

async function sha256Hex(texto: string) {
  const bytes = new TextEncoder().encode(texto);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
}

type Plano = { repetido: boolean; dados: Record<string, unknown> | null; resultado: Record<string, unknown> };

/** Executa um comando de Pedidos pelo transporte do modo vigente. */
export async function executarComandoPedidos(tenantId: string, uid: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia: string) {
  if (!ID.test(tenantId)) throw Error('Estabelecimento inválido.');
  const usuario = sessao(uid);
  const validados = validarParametrosPedidos(tipo, parametros);
  const politica = await lerPoliticaModo();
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
  const endpoint = endpointWorker(import.meta.env.VITE_MOBBI_PEDIDOS_WORKER_URL);
  if (endpoint) gateways.worker = criarGatewayWorker({ endpoint, obterToken: async () => usuario.getIdToken() });
  gateways.firebase = criarGatewayFirebase({
    executarTransacao: async (cmd, { id, impressao }) => {
      const db = getWebFirestore();
      const caminho = caminhoDoRecibo(cmd.tenantId, id);
      const base = `estabelecimentos/${cmd.tenantId}`;
      return runTransaction(db, async tx => {
        const reciboSnap = await tx.get(doc(db, caminho));
        const recibo = reciboSnap.exists() ? reciboSnap.data() : null;
        if (recibo) {
          return executarComRecibo({ ler: async () => recibo as never, gravar: () => {}, caminho, comando: cmd, id, impressao, aplicar: () => ({ versao: 0 }) });
        }
        if (cmd.tipo === TIPOS_PEDIDOS.CRIAR) {
          const p = cmd.parametros as Record<string, unknown>;
          const hashIntencao = await sha256Hex(intencaoCanonicaV2(p));
          const pedidoId = 'p_' + (await sha256Hex(`${cmd.atorUid}|${String(p.chaveIdempotencia)}`)).slice(0, 48);
          const pedidoPath = `${base}/pedidos/${pedidoId}`;
          const itens = p.itens as Array<{ itemId: string }>;
          const ids = [...new Set(itens.map(i => i.itemId))];
          const [vinculoSnap, estSnap, planoSnap, existenteSnap, reservaSnap, infraSnap, controleSnap, resumoSnap] = await Promise.all([
            tx.get(doc(db, `acessosWeb/${cmd.atorUid}`)), tx.get(doc(db, base)), tx.get(doc(db, `planosWeb/${cmd.tenantId}`)),
            tx.get(doc(db, pedidoPath)), tx.get(doc(db, `${base}/reservasPedidos/${pedidoId}`)), tx.get(doc(db, 'infraestrutura/pedidosContingencia')),
            tx.get(doc(db, `${base}/caixaControle/atual`)), tx.get(doc(db, `${base}/pedidosResumo/contadores`)),
          ]);
          const vinculo = vinculoSnap.exists() ? vinculoSnap.data() : null;
          const estabelecimento = estSnap.exists() ? estSnap.data() : null;
          const plano = planoSnap.exists() ? planoSnap.data() : null;
          const existente = existenteSnap.exists() ? existenteSnap.data() : null;
          const reserva = reservaSnap.exists() ? reservaSnap.data() : null;
          const infra = infraSnap.exists() ? infraSnap.data() : null;
          const controleCaixa = controleSnap.exists() ? controleSnap.data() : null;
          const resumoContadores = resumoSnap.exists() ? resumoSnap.data() : null;
          const catalogoDocs = await Promise.all(ids.map(itemId => tx.get(doc(db, `${base}/cardapioItens/${itemId}`))));
          const catalogo = new Map(ids.map((itemId, i) => [itemId, catalogoDocs[i].exists() ? catalogoDocs[i].data() : null]));
          const estado: { plano: Plano | null } = { plano: null };
          const resultado = await executarComRecibo({
            ler: async () => null,
            gravar: () => {},
            caminho, comando: cmd, id, impressao,
            aplicar: () => {
              const planoDoc = planejarPedidos(cmd.tipo, p, {
                vinculo, estabelecimento, plano, existente, reserva, provisorio: null,
                catalogo, controleCaixa, sessaoCaixa: null, resumoContadores, fonteFrete: null, movimentoFinanceiro: null, politica: infra,
                email: usuario.email,
                opcoes: { pedidoId, hashIntencao, numeracaoAtiva: false, integracao3H2: false, financeiroAtivo: false, fretePedidoAtivo: false, uidResponsavel: cmd.atorUid, contingenciaIntegrada: false },
              }, { tenant: cmd.tenantId, uid: cmd.atorUid, agora: Date.now() }) as Plano;
              estado.plano = planoDoc;
              return { versao: 1, dados: planoDoc.resultado };
            },
          });
          const planoDoc = estado.plano;
          if (planoDoc && planoDoc.dados) {
            const d = planoDoc.dados as { registro: Record<string, unknown>; evento: Record<string, unknown> };
            tx.set(doc(db, pedidoPath), { ...d.registro, criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() });
            tx.set(doc(db, `${pedidoPath}/eventos/criacao`), { ...d.evento, criadoEm: serverTimestamp() });
            tx.set(doc(db, caminho), { esquema: 1, comandoId: id, atorUid: cmd.atorUid, impressao, versao: 1, dados: planoDoc.resultado });
          }
          return resultado;
        }
        const pedidoPath = `${base}/pedidos/${String(cmd.parametros.pedidoId)}`;
        const pedidoSnap = await tx.get(doc(db, pedidoPath));
        const pedido = pedidoSnap.exists() ? pedidoSnap.data() : null;
        const estado: { plano: Plano | null } = { plano: null };
        const resultado = await executarComRecibo({
          ler: async () => null,
          gravar: () => {},
          caminho, comando: cmd, id, impressao,
          aplicar: () => {
            const p = planejarPedidos(cmd.tipo, cmd.parametros, { pedido }, { tenant: cmd.tenantId, uid: cmd.atorUid, agora: Date.now() }) as Plano;
            estado.plano = p;
            return { versao: Number(p.resultado.versao), dados: p.resultado };
          },
        });
        const plano = estado.plano;
        if (plano && plano.dados) {
          const d = plano.dados as { proxima: string; versao: number };
          tx.update(doc(db, pedidoPath), { situacao: d.proxima, versao: d.versao });
          tx.set(doc(db, caminho), { esquema: 1, comandoId: id, atorUid: cmd.atorUid, impressao, versao: Number(plano.resultado.versao), dados: plano.resultado });
        }
        return resultado;
      }, { maxAttempts: 1 });
    },
  });
  return executarComando({ comando, politica, gateways: gateways as never });
}

/** Executa um comando com o uid da sessão atual. */
export async function comandoPedidos(tenantId: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia = chaveComando()) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario) throw Error('Sessão expirada.');
  return exigirComando<Record<string, unknown>>(await executarComandoPedidos(tenantId, usuario.uid, tipo, parametros, chaveIdempotencia));
}

export { TIPOS_PEDIDOS };
