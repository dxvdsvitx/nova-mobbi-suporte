/** MOBBI — Fase 2: comandos de Usuários pela fundação (Worker ou Firebase direto).
 * Aditivo: o serviço legado (usuarios.service.ts) continua intacto.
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
import { TIPOS_USUARIOS, validarParametrosUsuarios, planejarUsuarios } from '@mobbi/dominio-usuarios/comandos';
import { lerPoliticaModo, endpointWorker, exigirComando, chaveComando } from '../../services/politica-modo';

const ID = /^[A-Za-z0-9_-]{1,128}$/;

function sessao(uid: string) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario || usuario.uid !== uid) throw Error('Sessão alterada.');
  return usuario;
}

type Plano = { dados: { escritas: Array<{ path: string; dados: Record<string, unknown>; existe: boolean }> }; resultado: Record<string, unknown> };

/** Executa um comando de Usuários pelo transporte do modo vigente. */
export async function executarComandoUsuarios(tenantId: string, uid: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia: string) {
  if (!ID.test(tenantId)) throw Error('Estabelecimento inválido.');
  const usuario = sessao(uid);
  const validados = validarParametrosUsuarios(tipo, parametros);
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
      const eventoId = 'evt_' + id.slice(4, 28);
      const p = cmd.parametros as Record<string, unknown>;
      const paths = [caminho];
      if (cmd.tipo === TIPOS_USUARIOS.PERMISSOES_SALVAR) {
        paths.push(`convitesWeb/${String(p.email)}`);
      } else if (cmd.tipo === TIPOS_USUARIOS.CONVITE_AUTORIZAR || cmd.tipo === TIPOS_USUARIOS.CONVITE_REVOGAR) {
        paths.push(`estabelecimentos/${cmd.tenantId}/gestaoUsuarios/atual`, `convitesWeb/${String(p.email)}`, `primeiroAcessoConsulta/${String(p.email)}`);
      } else if (cmd.tipo === TIPOS_USUARIOS.ACESSO_ALTERAR) {
        paths.push(`acessosWeb/${String(p.alvoUid)}`, `convitesWeb/${String(p.email)}`, `estabelecimentos/${cmd.tenantId}/gestaoUsuarios/atual`);
      } else if (cmd.tipo === TIPOS_USUARIOS.CADASTRO_SALVAR) {
        paths.push(`convitesWeb/${String(p.email)}`, `estabelecimentos/${cmd.tenantId}/gestaoUsuarios/atual`, `acessosWeb/${String(p.alvoUid)}`);
      } else if (cmd.tipo === TIPOS_USUARIOS.REVOGAR_DEFINITIVO) {
        paths.push(`acessosWeb/${String(p.alvoUid)}`, `convitesWeb/${String(p.email)}`, `estabelecimentos/${cmd.tenantId}/gestaoUsuarios/atual`, `primeiroAcessoConsulta/${String(p.email)}`);
      }
      return runTransaction(db, async tx => {
        const snaps = await Promise.all(paths.map(path => tx.get(doc(db, path))));
        const lidos = snaps.map(s => s.exists() ? s.data() : null);
        const recibo = lidos[0];
        if (recibo) {
          return executarComRecibo({ ler: async () => recibo as never, gravar: () => {}, caminho, comando: cmd, id, impressao, aplicar: () => ({ versao: 0 }) });
        }
        const convite = lidos[paths.indexOf(`convitesWeb/${String(p.email)}`)] ?? null;
        const equipe = lidos[paths.indexOf(`estabelecimentos/${cmd.tenantId}/gestaoUsuarios/atual`)] ?? null;
        const acesso = p.alvoUid ? (lidos[paths.indexOf(`acessosWeb/${String(p.alvoUid)}`)] ?? null) : null;
        const consulta = lidos[paths.indexOf(`primeiroAcessoConsulta/${String(p.email)}`)] ?? null;
        const estado: { plano: Plano | null } = { plano: null };
        const resultado = await executarComRecibo({
          ler: async () => null,
          gravar: () => {},
          caminho, comando: cmd, id, impressao,
          aplicar: () => {
            const plano = planejarUsuarios(cmd.tipo, p, { convite, equipe, acesso, consulta }, { tenant: cmd.tenantId, uid: cmd.atorUid, agora: Date.now(), eventoId }) as Plano;
            estado.plano = plano;
            return { versao: 1, dados: plano.resultado };
          },
        });
        const plano = estado.plano;
        if (plano) {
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
export async function comandoUsuarios(tenantId: string, tipo: string, parametros: Record<string, unknown>, chaveIdempotencia = chaveComando()) {
  const usuario = getAuth(getWebFirebaseApp()).currentUser;
  if (!usuario) throw Error('Sessão expirada.');
  return exigirComando<Record<string, unknown>>(await executarComandoUsuarios(tenantId, usuario.uid, tipo, parametros, chaveIdempotencia));
}

export { TIPOS_USUARIOS };
