/** MOBBI — Fase 2: comandos de Fretes pela fundação (Worker ou Firebase direto).
 * Aditivo: o serviço legado (delivery.service.ts) continua intacto.
 */
import { getAuth } from 'firebase/auth';
import { doc, runTransaction } from 'firebase/firestore';
import { getWebFirebaseApp } from '../../services/firebase-auth';
import { getWebFirestore } from '../../services/firebase-firestore';
import { ESQUEMA_COMANDO } from '@mobbi/fundacao/comando';
import { executarComando } from '@mobbi/fundacao/porta';
import { criarGatewayFirebase } from '@mobbi/fundacao/gateway-firebase';
import { criarGatewayWorker } from '@mobbi/fundacao/gateway-worker';
import { caminhoDoRecibo, executarComRecibo } from '@mobbi/fundacao/recibo';
import { TIPOS_FRETES, validarParametrosFretes, planejarFretes } from '@mobbi/dominio-delivery/comandos';
import { lerPoliticaModo, endpointWorker, exigirComando, chaveComando } from '../../services/politica-modo';
import { fretesVazios } from '../../../../../infra/cloudflare/pedidos/src/delivery.mjs';
import { dadosLojaValidos } from '@mobbi/dominio-configuracoes/comandos';

const ID = /^[A-Za-z0-9_-]{1,128}$/;

function sessao(uid: string) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario || usuario.uid !== uid) throw Error('Sessão alterada.');
  return usuario;
}

type Plano = { dados: Record<string, unknown> | null; resultado: Record<string, unknown> };

/** Executa um comando de Fretes pelo transporte do modo vigente. */
export async function executarComandoFretes(tenantId: string, uid: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia: string) {
  if (!ID.test(tenantId)) throw Error('Estabelecimento inválido.');
  const usuario = sessao(uid);
  const validados = validarParametrosFretes(tipo, parametros);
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
      const fretesPath = `${base}/deliveryFretes/atual`;
      const lojaPath = `${base}/configuracoes/loja`;
      return runTransaction(db, async tx => {
        const reciboSnap = await tx.get(doc(db, caminho));
        const recibo = reciboSnap.exists() ? reciboSnap.data() : null;
        if (recibo) {
          return executarComRecibo({ ler: async () => recibo as never, gravar: () => {}, caminho, comando: cmd, id, impressao, aplicar: () => ({ versao: 0 }) });
        }
        const fretesSnap = await tx.get(doc(db, fretesPath));
        const antDoc = fretesSnap.exists() ? fretesSnap.data() : null;
        const lojaSnap = await tx.get(doc(db, lojaPath));
        const loja = lojaSnap.exists() ? lojaSnap.data() : null;
        const ant = antDoc ?? fretesVazios(cmd.tenantId);
        const lojaValida = Boolean(loja) && dadosLojaValidos(loja, cmd.tenantId);
        const estado: { plano: Plano | null } = { plano: null };
        const resultado = await executarComRecibo({
          ler: async () => null,
          gravar: () => {},
          caminho, comando: cmd, id, impressao,
          aplicar: () => {
            const p = planejarFretes(cmd.tipo, cmd.parametros, { ant, loja, lojaValida }, { ator: { uid: cmd.atorUid }, agora: Date.now(), configuracoesAtivas: true }) as Plano;
            estado.plano = p;
            return { versao: p.dados ? Number(p.dados.revisao) : Number(ant.revisao), dados: p.resultado };
          },
        });
        const plano = estado.plano;
        if (plano) {
          if (cmd.tipo === TIPOS_FRETES.RESOLVER_ORIGEM) {
            if (plano.dados) tx.set(doc(db, lojaPath), plano.dados);
          } else if (plano.dados) {
            tx.set(doc(db, fretesPath), plano.dados);
          }
          tx.set(doc(db, caminho), { esquema: 1, comandoId: id, atorUid: cmd.atorUid, impressao, versao: plano.dados ? Number(plano.dados.revisao) : Number(ant.revisao), dados: plano.resultado });
        }
        return resultado;
      }, { maxAttempts: 1 });
    },
  });
  return executarComando({ comando, politica, gateways: gateways as never });
}

/** Executa um comando com o uid da sessão atual. */
export async function comandoFretes(tenantId: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia = chaveComando()) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario) throw Error('Sessão expirada.');
  return exigirComando<Record<string, unknown>>(await executarComandoFretes(tenantId, usuario.uid, tipo, parametros, chaveIdempotencia));
}

export { TIPOS_FRETES };
