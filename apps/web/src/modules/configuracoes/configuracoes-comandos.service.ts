/** MOBBI — Fase 2: comandos de Configurações (Dados da loja) pela fundação.
 * Aditivo: o serviço legado (configuracoes.service.ts) continua intacto.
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
import { TIPOS_CONFIGURACOES, validarParametrosConfiguracoes, planejarConfiguracoes } from '@mobbi/dominio-configuracoes/comandos';
import { lerPoliticaModo, endpointWorker, exigirComando, chaveComando } from '../../services/politica-modo';
import { fretesVazios } from '../../../../../infra/cloudflare/pedidos/src/delivery.mjs';
import { prepararArquivoFrete } from '../delivery/fretes-historico.model.mjs';

const ID = /^[A-Za-z0-9_-]{1,128}$/;

function sessao(uid: string) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario || usuario.uid !== uid) throw Error('Sessão alterada.');
  return usuario;
}

type Plano = { dados: Record<string, unknown>; arquivarFrete: boolean; resultado: Record<string, unknown> };

/** Executa um comando de Configurações pelo transporte do modo vigente. */
export async function executarComandoConfiguracoes(tenantId: string, uid: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia: string) {
  if (!ID.test(tenantId)) throw Error('Estabelecimento inválido.');
  const usuario = sessao(uid);
  const validados = validarParametrosConfiguracoes(tipo, parametros);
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
      const lojaPath = `${base}/configuracoes/loja`;
      return runTransaction(db, async tx => {
        const reciboSnap = await tx.get(doc(db, caminho));
        const recibo = reciboSnap.exists() ? reciboSnap.data() : null;
        if (recibo) {
          return executarComRecibo({ ler: async () => recibo as never, gravar: () => {}, caminho, comando: cmd, id, impressao, aplicar: () => ({ versao: 0 }) });
        }
        const antSnap = await tx.get(doc(db, lojaPath));
        const ant = antSnap.exists() ? antSnap.data() : null;
        const estado: { plano: Plano | null } = { plano: null };
        const resultado = await executarComRecibo({
          ler: async () => null,
          gravar: () => {},
          caminho, comando: cmd, id, impressao,
          aplicar: () => {
            const p = planejarConfiguracoes(cmd.tipo, cmd.parametros, { ant }, { tenant: cmd.tenantId, uid: cmd.atorUid, agora: Date.now() }) as Plano;
            estado.plano = p;
            return { versao: Number(p.dados.revisao), dados: p.resultado };
          },
        });
        const plano = estado.plano;
        if (plano) {
          if (plano.arquivarFrete) {
            const tabelaSnap = await tx.get(doc(db, `${base}/deliveryFretes/atual`));
            const tabela = tabelaSnap.exists() ? tabelaSnap.data() : null;
            const rev = Number(tabela?.revisao ?? 0);
            const histPath = `${base}/deliveryFretesHistorico/${rev}`;
            const histSnap = await tx.get(doc(db, histPath));
            const arquivo = prepararArquivoFrete(tabela, ant, histSnap.exists() ? histSnap.data() : null);
            tx.set(doc(db, histPath), arquivo);
            tx.set(doc(db, `${base}/deliveryFretes/atual`), { ...(tabela ?? fretesVazios(cmd.tenantId)), revisao: rev + 1, atualizadoPorUid: cmd.atorUid, atualizadoEm: plano.dados.atualizadoEm });
          }
          tx.set(doc(db, lojaPath), plano.dados);
          tx.set(doc(db, caminho), { esquema: 1, comandoId: id, atorUid: cmd.atorUid, impressao, versao: Number(plano.dados.revisao), dados: plano.resultado });
        }
        return resultado;
      }, { maxAttempts: 1 });
    },
  });
  return executarComando({ comando, politica, gateways: gateways as never });
}

/** Executa um comando com o uid da sessão atual. */
export async function comandoConfiguracoes(tenantId: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia = chaveComando()) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario) throw Error('Sessão expirada.');
  return exigirComando<{ revisao: number; revisaoOrigem: number }>(await executarComandoConfiguracoes(tenantId, usuario.uid, tipo, parametros, chaveIdempotencia));
}

export { TIPOS_CONFIGURACOES };
