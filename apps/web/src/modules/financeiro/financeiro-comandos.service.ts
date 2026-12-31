/** MOBBI — Fase 3: comandos do Financeiro pela fundação (Worker ou Firebase direto).
 * Aditivo: os serviços legados continuam intactos. Flag: VITE_MOBBI_FINANCEIRO_FUNDACAO_ATIVA.
 */
import { getAuth } from 'firebase/auth';
import { doc, runTransaction, collection, query, limit, getDocs } from 'firebase/firestore';
import { getWebFirebaseApp } from '../../services/firebase-auth';
import { getWebFirestore } from '../../services/firebase-firestore';
import { ESQUEMA_COMANDO } from '@mobbi/fundacao/comando';
import { executarComando } from '@mobbi/fundacao/porta';
import { criarGatewayFirebase } from '@mobbi/fundacao/gateway-firebase';
import { criarGatewayWorker } from '@mobbi/fundacao/gateway-worker';
import { caminhoDoRecibo, executarComRecibo } from '@mobbi/fundacao/recibo';
import { TIPOS_FINANCEIRO, validarParametrosFinanceiro, planejarFinanceiro } from '@mobbi/dominio-financeiro/comandos';
import { lerPoliticaModo, endpointWorker, exigirComando, chaveComando } from '../../services/politica-modo';

const ID = /^[A-Za-z0-9_-]{1,128}$/;

export const financeiroFundacaoAtiva = () => import.meta.env.VITE_MOBBI_FINANCEIRO_FUNDACAO_ATIVA === '1';

function sessao(uid: string) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario || usuario.uid !== uid) throw Error('Sessão alterada.');
  return usuario;
}

type Escrita = { path: string; dados: Record<string, unknown>; existe: boolean };
type Plano = { repetido: boolean; dados: { escritas: Escrita[] } | null; resultado: Record<string, unknown> };

const SECOES_CAD = ['fornecedores', 'pessoas', 'categorias', 'contas', 'formas-de-pagamento'];

/** Executa um comando do Financeiro pelo transporte do modo vigente. */
export async function executarComandoFinanceiro(tenantId: string, uid: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia: string) {
  if (!ID.test(tenantId)) throw Error('Estabelecimento inválido.');
  const usuario = sessao(uid);
  const validados = validarParametrosFinanceiro(tipo, { ...parametros, estabelecimentoId: tenantId });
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
      const p = cmd.parametros as Record<string, unknown>;
      return runTransaction(db, async tx => {
        const reciboSnap = await tx.get(doc(db, caminho));
        const recibo = reciboSnap.exists() ? reciboSnap.data() : null;
        if (recibo) return executarComRecibo({ ler: async () => recibo as never, gravar: () => {}, caminho, comando: cmd, id, impressao, aplicar: () => ({ versao: 0 }) });
        const estado: Record<string, unknown> = {};
        const lerDocs = async (paths: string[]) => {
          const snaps = await Promise.all(paths.map(path => tx.get(doc(db, path))));
          return snaps.map(s => s.exists() ? s.data() : null);
        };
        const hoje = new Date().toISOString().slice(0, 10);
        if (cmd.tipo === TIPOS_FINANCEIRO.CADASTROS) {
          const docs = await lerDocs(SECOES_CAD.map(s => `${base}/financeiroCadastros/${s}`));
          const baseCad: Record<string, unknown[]> = { fornecedores: [], pessoas: [], categorias: [], contas: [], 'formas-de-pagamento': [] };
          const revisoes: Record<string, number> = {};
          const existe: Record<string, boolean> = {};
          SECOES_CAD.forEach((s, i) => { const d = docs[i] as { registros?: unknown[]; revisao?: number } | null; if (d) baseCad[s] = d.registros ?? []; revisoes[s] = d ? (d.revisao ?? 0) : 0; existe[s] = d !== null; });
          estado.base = baseCad; estado.revisoes = revisoes; estado.existe = existe;
        } else if (cmd.tipo === TIPOS_FINANCEIRO.CAR) {
          const secoes = ['categorias', 'pessoas', 'contas', 'formas-de-pagamento'];
          const docs = await lerDocs([`${base}/financeiroCarReceitas/${String(p.receitaId)}`, `${base}/financeiroCarControle/atual`, `${base}/financeiroCemControle/atual`, `${base}/financeiroCemMovimentos/car_${String(p.operacaoId)}`, ...secoes.map(s => `${base}/financeiroCadastros/${s}`)]);
          const [receita, controle, cemControle, movExistente] = docs;
          const cad: Record<string, unknown[]> = { categorias: [], pessoas: [], contas: [], 'formas-de-pagamento': [] };
          const revisoes: Record<string, number> = {};
          secoes.forEach((s, i) => { const d = docs[4 + i] as { registros?: unknown[]; revisao?: number } | null; if (d) cad[s] = d.registros ?? []; revisoes[s] = d ? (d.revisao ?? 0) : 0; });
          estado.receita = receita; estado.controle = controle; estado.cemControle = cemControle; estado.movimentoExistente = movExistente !== null; estado.cadastros = cad; estado.revisoesCad = revisoes;
          const b = (receita as { baixa?: { movimentoId?: string } } | null)?.baixa?.movimentoId;
          if (p.acao === 'estornar' && b) estado.movimentoOriginal = (await lerDocs([`${base}/financeiroCemMovimentos/${b.slice(4)}`]))[0];
        } else if (cmd.tipo === TIPOS_FINANCEIRO.CAP) {
          const secoes = ['fornecedores', 'pessoas', 'categorias', 'contas'];
          const paths = [`${base}/financeiroPagarOrigens/${String(p.origem)}`, `${base}/financeiroPagarControle/atual`, `${base}/financeiroPagarMovimentos/${String(p.operacaoId)}`, ...(p.acao !== 'criar' ? [`${base}/financeiroPagarObrigacoes/${String(p.origem)}-${String(p.numero)}`] : []), ...secoes.map(s => `${base}/financeiroCadastros/${s}`)];
          const docs = await lerDocs(paths);
          const [origem, controle, movExistente] = docs;
          const obrigacao = p.acao !== 'criar' ? docs[3] : null;
          const cad: Record<string, unknown[]> = { fornecedores: [], pessoas: [], categorias: [], contas: [] };
          const revisoes: Record<string, number> = {};
          for (let i = 0; i < secoes.length; i++) { const s = secoes[i], d = docs[(p.acao !== 'criar' ? 4 : 3) + i] as { registros?: unknown[]; revisao?: number } | null; if (d) cad[s] = d.registros ?? []; revisoes[s] = d ? (d.revisao ?? 0) : 0; }
          estado.origem = origem; estado.obrigacao = obrigacao; estado.controle = controle; estado.movimentoExistente = movExistente !== null; estado.cadastros = cad; estado.revisoesCad = revisoes;
        } else if (cmd.tipo === TIPOS_FINANCEIRO.CEM) {
          const [cadContas, controle] = await lerDocs([`${base}/financeiroCadastros/contas`, `${base}/financeiroCemControle/atual`]);
          const contas = (cadContas as { registros?: Array<Record<string, unknown>> } | null)?.registros?.map(c => ({ id: c.id, nome: c.nome, tipo: c.tipoConta, instituicao: c.instituicao ?? '', ativo: c.ativo, saldoInicialCentavos: c.saldoInicialCentavos, dataReferencia: c.dataReferencia })) ?? [];
          const [capDocs, manualDocs] = await Promise.all([getDocs(query(collection(db, `${base}/financeiroPagarMovimentos`), limit(601))), getDocs(query(collection(db, `${base}/financeiroCemMovimentos`), limit(601)))]);
          const montar = await import('../../../../../infra/cloudflare/pedidos/src/contas-movimentacoes.mjs');
          const baseMov = montar.montarRazao(contas as never, capDocs.docs.map(d => ({ id: d.id, dados: d.data() })), manualDocs.docs.map(d => ({ id: d.id, dados: d.data() })), cmd.tenantId, hoje);
          const estornados = new Set(baseMov.movimentos.filter((m: { estornoDe?: string }) => m.estornoDe).map((m: { estornoDe: string }) => m.estornoDe));
          estado.contas = baseMov.contas; estado.movimentos = baseMov.movimentos.map((m: Record<string, unknown>) => ({ ...m, estornado: estornados.has(String(m.id)) })); estado.controle = controle; estado.cadastroContas = cadContas;
        } else if (cmd.tipo === TIPOS_FINANCEIRO.CF) {
          const [anterior, aud, controle] = await lerDocs([`${base}/financeiroConciliacaoRegistros/${String(p.id)}`, `${base}/financeiroConciliacaoAuditoria/${String(p.operacaoId)}`, `${base}/financeiroConciliacaoControle/atual`]);
          estado.controle = controle;
          estado.linha = anterior ? { r: (anterior as { registro: unknown }).registro, base: (anterior as { registro: unknown }).registro, ref: null, anterior } : null;
        }
        const st: { plano: Plano | null } = { plano: null };
        const resultado = await executarComRecibo({
          ler: async () => null,
          gravar: () => {},
          caminho, comando: cmd, id, impressao,
          aplicar: () => {
            const plano = planejarFinanceiro(cmd.tipo, p, estado, { tenant: cmd.tenantId, uid: cmd.atorUid, agora: Date.now(), hoje }) as Plano;
            st.plano = plano;
            return { versao: 1, dados: plano.resultado };
          },
        });
        const plano = st.plano;
        if (plano && plano.dados && Array.isArray(plano.dados.escritas)) {
          for (const e of plano.dados.escritas) {
            if (e.existe) tx.update(doc(db, e.path), e.dados);
            else tx.set(doc(db, e.path), e.dados);
          }
          tx.set(doc(db, caminho), { esquema: 1, comandoId: id, atorUid: cmd.atorUid, impressao, versao: 1, dados: plano.resultado });
        }
        return resultado;
      }, { maxAttempts: 1 });
    },
  });
  return executarComando({ comando, politica, gateways: gateways as never });
}

/** Executa um comando com o uid da sessão atual. */
export async function comandoFinanceiro(tenantId: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia = chaveComando()) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario) throw Error('Sessão expirada.');
  return exigirComando<Record<string, unknown>>(await executarComandoFinanceiro(tenantId, usuario.uid, tipo, parametros, chaveIdempotencia));
}

export { TIPOS_FINANCEIRO };
