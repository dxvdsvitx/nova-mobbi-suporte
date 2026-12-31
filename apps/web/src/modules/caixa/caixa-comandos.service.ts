/** MOBBI — Fase 2: comandos de Caixa pela fundação (Worker ou Firebase direto).
 * Aditivo: o serviço legado (caixa-expediente.service.ts) continua intacto.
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
import { TIPOS_CAIXA, validarParametrosCaixa, planejarCaixa } from '@mobbi/dominio-caixa/comandos';
import { lerPoliticaModo, endpointWorker, exigirComando, chaveComando } from '../../services/politica-modo';

const ID = /^[A-Za-z0-9_-]{1,128}$/;

function sessao(uid: string) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario || usuario.uid !== uid) throw Error('Sessão alterada.');
  return usuario;
}

type Plano = { repetido: boolean; dados: Record<string, unknown> | null; resultado: Record<string, unknown> };

/** Executa um comando de Caixa pelo transporte do modo vigente. */
export async function executarComandoCaixa(tenantId: string, uid: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia: string) {
  if (!ID.test(tenantId)) throw Error('Estabelecimento inválido.');
  const usuario = sessao(uid);
  const validados = validarParametrosCaixa(tipo, parametros);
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
      const sid = String(cmd.parametros.sessaoId);
      const cp = `${base}/caixaControle/atual`, sp = `${base}/caixas/${sid}`, rp = `${base}/pedidosResumo/contadores`, hp = `${base}/caixaFechamentos/${sid}`;
      return runTransaction(db, async tx => {
        const reciboSnap = await tx.get(doc(db, caminho));
        const recibo = reciboSnap.exists() ? reciboSnap.data() : null;
        if (recibo) {
          return executarComRecibo({ ler: async () => recibo as never, gravar: () => {}, caminho, comando: cmd, id, impressao, aplicar: () => ({ versao: 0 }) });
        }
        const [controleSnap, sessaoSnap, resumoSnap] = await Promise.all([tx.get(doc(db, cp)), tx.get(doc(db, sp)), tx.get(doc(db, rp))]);
        const controle = controleSnap.exists() ? controleSnap.data() : null;
        const sessaoDoc = sessaoSnap.exists() ? sessaoSnap.data() : null;
        const resumo = resumoSnap.exists() ? resumoSnap.data() : null;
        let anterior = null, fechamento = null;
        if (cmd.tipo === TIPOS_CAIXA.ABRIR) {
          if (!sessaoDoc && controle?.situacao === 'fechado') {
            const [a, f] = await Promise.all([tx.get(doc(db, `${base}/caixas/${String(controle.sessaoId)}`)), tx.get(doc(db, `${base}/caixaFechamentos/${String(controle.sessaoId)}`))]);
            anterior = a.exists() ? a.data() : null;
            fechamento = f.exists() ? f.data() : null;
          }
        } else {
          const f = await tx.get(doc(db, hp));
          fechamento = f.exists() ? f.data() : null;
        }
        const estado: { plano: Plano | null } = { plano: null };
        const resultado = await executarComRecibo({
          ler: async () => null,
          gravar: () => {},
          caminho, comando: cmd, id, impressao,
          aplicar: () => {
            const p = planejarCaixa(cmd.tipo, cmd.parametros, { controle, sessao: sessaoDoc, resumo, anterior, fechamento }, { tenant: cmd.tenantId, uid: cmd.atorUid, agora: Date.now() }) as Plano;
            estado.plano = p;
            return { versao: Number(p.resultado.versao), dados: p.resultado };
          },
        });
        const plano = estado.plano;
        if (plano && plano.dados) {
          const d = plano.dados as { controle: Record<string, unknown>; sessao: Record<string, unknown>; resumo: Record<string, unknown> };
          tx.set(doc(db, cp), { ...d.controle, atualizadoEm: serverTimestamp() });
          if (cmd.tipo === TIPOS_CAIXA.ABRIR) {
            tx.set(doc(db, sp), { ...d.sessao, abertoEm: serverTimestamp() });
          } else {
            tx.set(doc(db, sp), { ...d.sessao, fechadoEm: serverTimestamp() });
            tx.set(doc(db, hp), { ...d.sessao, fechadoEm: serverTimestamp(), estabelecimentoId: cmd.tenantId, sessaoId: String(cmd.parametros.sessaoId), versaoAbertura: Number(cmd.parametros.versaoEsperada), fechadoPorUid: cmd.atorUid, revisao: Number(d.resumo.revisao), totalPedidos: 0, totais: d.resumo.totais });
          }
          tx.set(doc(db, rp), d.resumo);
          tx.set(doc(db, caminho), { esquema: 1, comandoId: id, atorUid: cmd.atorUid, impressao, versao: Number(plano.resultado.versao), dados: plano.resultado });
        }
        return resultado;
      }, { maxAttempts: 1 });
    },
  });
  return executarComando({ comando, politica, gateways: gateways as never });
}

/** Executa um comando com o uid da sessão atual. */
export async function comandoCaixa(tenantId: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia = chaveComando()) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario) throw Error('Sessão expirada.');
  return exigirComando<Record<string, unknown>>(await executarComandoCaixa(tenantId, usuario.uid, tipo, parametros, chaveIdempotencia));
}

export { TIPOS_CAIXA };
