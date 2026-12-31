/** MOBBI — Fase 4: comandos de Delivery (corridas e impressão) pela fundação (Worker ou Firebase direto).
 * Aditivo: o serviço legado (delivery.service.ts) continua intacto. Flag: VITE_MOBBI_DELIVERY_FUNDACAO_ATIVA.
 */
import { getAuth } from 'firebase/auth';
import { doc, runTransaction, collection, query, where, limit, getDocs, arrayUnion, serverTimestamp, setDoc } from 'firebase/firestore';
import { getWebFirebaseApp } from '../../services/firebase-auth';
import { getWebFirestore } from '../../services/firebase-firestore';
import { ESQUEMA_COMANDO } from '@mobbi/fundacao/comando';
import { executarComando } from '@mobbi/fundacao/porta';
import { criarGatewayFirebase } from '@mobbi/fundacao/gateway-firebase';
import { criarGatewayWorker } from '@mobbi/fundacao/gateway-worker';
import { caminhoDoRecibo, executarComRecibo } from '@mobbi/fundacao/recibo';
import { TIPOS_DELIVERY, validarParametrosDelivery, planejarDelivery } from '@mobbi/dominio-delivery/comandos';
import { projetarEntregaOperacional } from './delivery-canonico-direto.model.mjs';
import { materializarAvisoDelivery, COLECAO_EVENTOS_DELIVERY } from './deliveryEventos.model.mjs';
import { lerPoliticaModo, endpointWorker, exigirComando, chaveComando } from '../../services/politica-modo';
import { deliveryContingenciaSDK } from './delivery-contingencia.service';

const ID = /^[A-Za-z0-9_-]{1,128}$/;

export const deliveryFundacaoAtiva = () => import.meta.env.VITE_MOBBI_DELIVERY_FUNDACAO_ATIVA === '1';

function sessao(uid: string) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario || usuario.uid !== uid) throw Error('Sessão alterada.');
  return usuario;
}

type Escrita = { path: string; dados: Record<string, unknown>; existe: boolean };
type Plano = { repetido: boolean; dados: { escritas: Escrita[] } | null; resultado: Record<string, unknown> };

/** Executa um comando de Delivery pelo transporte do modo vigente. */
export async function executarComandoDelivery(tenantId: string, uid: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia: string) {
  if (!ID.test(tenantId)) throw Error('Estabelecimento inválido.');
  const usuario = sessao(uid);
  const validados = validarParametrosDelivery(tipo, { ...parametros, estabelecimentoId: tenantId });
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
      if (cmd.tipo === TIPOS_DELIVERY.CORRIDA && p.acao === 'cancelar') {
        const vigente = await lerPoliticaModo();
        if (vigente.modo !== 'CONTINGENCIA' || vigente.versao !== cmd.modoVersao) throw Error('Modo operacional alterado.');
        const sdk = deliveryContingenciaSDK(cmd.tenantId, cmd.atorUid);
        return sdk.cancelar(p, await sdk.politica(), { cmd, id, impressao });
      }
      const historicos: { id: string; historico: unknown[]; dono: boolean }[] = [];
      const st: { plano: Plano | null } = { plano: null };
      const resultado = await runTransaction(db, async tx => {
        const reciboSnap = await tx.get(doc(db, caminho));
        const recibo = reciboSnap.exists() ? reciboSnap.data() : null;
        if (recibo) return executarComRecibo({ ler: async () => recibo as never, gravar: () => {}, caminho, comando: cmd, id, impressao, aplicar: () => ({ versao: 0 }) });
        const estado: Record<string, unknown> = {};
        const caixaSnap = await tx.get(doc(db, `${base}/caixaControle/atual`));
        const caixa = caixaSnap.exists() ? caixaSnap.data() : null;
        if (cmd.tipo === TIPOS_DELIVERY.CORRIDA) {
          const caixaAtualId = caixa?.situacao === 'aberto' ? caixa.sessaoId : null;
          const acessoSnap = await tx.get(doc(db, `acessosWeb/${cmd.atorUid}`));
          const acesso = acessoSnap.exists() ? acessoSnap.data() as Record<string, unknown> : null;
          const dono = cmd.atorUid === import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID && acesso?.papel === 'responsavel' && acesso?.gestaoWeb !== true;
          const canonRef = (pid: string) => doc(db, `${base}/deliveryEntregas/${pid}`);
          const viewRef = (pid: string) => doc(db, `${base}/deliveryOperacional/${pid}`);
          const histRef = (pid: string) => doc(db, `${base}/deliveryHistorico/${pid}`);
          const ler = async (ref: ReturnType<typeof doc>) => { const s = await tx.get(ref); return s.exists() ? s.data() as Record<string, unknown> : null; };
          let entregas: Record<string, unknown>[] = [];
          if (p.acao === 'aceitar' || p.acao === 'cancelar') {
            const alvo = await ler(dono ? canonRef(String(p.pedidoId)) : viewRef(String(p.pedidoId)));
            if (alvo) entregas = [alvo];
          } else {
            const col = dono ? 'deliveryEntregas' : 'deliveryOperacional';
            const filtros = dono
              ? [
                  query(collection(db, `${base}/${col}`), where('caixaId', '==', caixaAtualId), where('status', 'in', ['disponivel', 'rota']), limit(201)),
                  query(collection(db, `${base}/${col}`), where('status', 'in', ['disponivel', 'rota']), limit(201)),
                ]
              : [
                  query(collection(db, `${base}/${col}`), where('status', '==', 'disponivel'), limit(201)),
                  query(collection(db, `${base}/${col}`), where('status', '==', 'rota'), where('entregadorId', '==', cmd.atorUid), limit(201)),
                  ...(caixaAtualId ? [query(collection(db, `${base}/${col}`), where('caixaId', '==', caixaAtualId), where('entregadorId', '==', cmd.atorUid), limit(201))] : []),
                ];
            const mapa = new Map<string, Record<string, unknown>>();
            for (const q of filtros) {
              const snap = await getDocs(q);
              for (const d of snap.docs) mapa.set(d.id, d.data() as Record<string, unknown>);
            }
            entregas = [...mapa.values()];
          }
          entregas = entregas.filter(x => ['disponivel', 'rota', 'entregue', 'cancelado'].includes(String(x.status))).map(x => ({ ...x, historico: Array.isArray(x.historico) ? x.historico : [] }));
          const ator = { uid: cmd.atorUid, nome: (typeof acesso?.nome === 'string' && acesso.nome) || usuario.email || cmd.atorUid };
          estado.entregas = entregas;
          estado.caixaAtualId = caixaAtualId;
          estado.sequencia = 1;
          estado.prefixoSaida = 'S-' + crypto.randomUUID() + '-';
          estado.motoristas = [{ id: ator.uid, nome: ator.nome }];
          estado.ator = ator;
          estado.dono = dono;
          estado.refs = { canonRef, viewRef, histRef };
        } else if (cmd.tipo === TIPOS_DELIVERY.IMPRESSAO) {
          const pedidoSnap = await tx.get(doc(db, `${base}/pedidos/${String(p.pedidoId)}`));
          estado.pedido = pedidoSnap.exists() ? pedidoSnap.data() : null;
        }
        const r = await executarComRecibo({

          ler: async () => null,
          gravar: () => {},
          caminho, comando: cmd, id, impressao,
          aplicar: () => {
            const plano = planejarDelivery(cmd.tipo, p, estado, { tenant: cmd.tenantId, uid: cmd.atorUid, agora: Date.now(), ator: estado.ator as { uid?: string; nome?: string } }) as Plano;
            st.plano = plano;
            return { versao: 1, dados: plano.resultado };
          },
        });
        const plano = st.plano;
        if (plano && plano.dados && Array.isArray(plano.dados.escritas)) {
          const dono = estado.dono === true;
          const refs = estado.refs as { canonRef: (pid: string) => ReturnType<typeof doc>; viewRef: (pid: string) => ReturnType<typeof doc>; histRef: (pid: string) => ReturnType<typeof doc> };
          const anteriores = new Map((estado.entregas as Record<string, unknown>[]).map(x => [String(x.id), x]));
          for (const e of plano.dados.escritas) {
            const d = e.dados as Record<string, unknown>;
            const pid = String(d.id);
            const view = projetarEntregaOperacional(d);
            if (dono) {
              tx.set(refs.canonRef(pid), d);
            } else {
              const anterior = anteriores.get(pid) ?? {};
              const patch = Object.fromEntries(Object.entries(view).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(anterior[k])));
              const hist = Array.isArray(d.historico) ? d.historico : [];
              tx.update(refs.canonRef(pid), { ...patch, historico: arrayUnion(hist[hist.length - 1]) });
            }
            tx.set(refs.viewRef(pid), view);
            const hist = Array.isArray(d.historico) ? d.historico : [];
            if (hist.length) historicos.push({ id: pid, historico: hist, dono });
            if (p.acao === 'ocorrencia' && p.retornar === true) {
              const av = materializarAvisoDelivery('corrida_devolvida', d, cmd.tenantId);
              if (av) tx.set(doc(db, `${base}/${COLECAO_EVENTOS_DELIVERY}/${av.id}`), { ...av.dados, criadoEm: serverTimestamp() });
            }
          }
          tx.set(doc(db, caminho), { esquema: 1, comandoId: id, atorUid: cmd.atorUid, impressao, versao: 1, dados: plano.resultado });
        }
        return r;
      }, { maxAttempts: 1 });
      for (const h of historicos) {
        const ref = doc(db, `${base}/deliveryHistorico/${h.id}`); if (h.dono) await setDoc(ref, { esquema: 1, estabelecimentoId: cmd.tenantId, id: h.id, historico: h.historico }); else await setDoc(ref, { esquema: 1, estabelecimentoId: cmd.tenantId, id: h.id, historico: arrayUnion(h.historico[h.historico.length - 1]) }, { merge: true });
      }
      return resultado;
    },
  });
  return executarComando({ comando, politica, gateways: gateways as never });
}

/** Executa um comando com o uid da sessão atual. */
export async function comandoDeliveryConfirmado(tenantId: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia = chaveComando()) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario) throw Error('Sessão expirada.');
  const resultado = await executarComandoDelivery(tenantId, usuario.uid, tipo, parametros, chaveIdempotencia);
  return { dados: exigirComando<Record<string, unknown>>(resultado), codigo: resultado.codigo };
}

export { TIPOS_DELIVERY };



export async function comandoDelivery(tenantId: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia = chaveComando()) {
  return (await comandoDeliveryConfirmado(tenantId, tipo, parametros, chaveIdempotencia)).dados;
}
