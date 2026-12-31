/** MOBBI — Fase 2: comandos do Cardápio no Worker (Cloudflare).
 * Mesmo contrato da fundação: recibo imutável, permissão por vínculo, idempotência.
 */
import { validarComando, idDoComando, impressaoDoComando } from '../../../../packages/fundacao/src/comando.mjs';
import { caminhoDoRecibo, executarComRecibo } from '../../../../packages/fundacao/src/recibo.mjs';
import { TIPOS_CARDAPIO, validarParametrosCardapio, planejarCardapio } from '../../../../packages/dominio-cardapio/src/comandos.mjs';
import { Falha } from './operacao.mjs';

export const ROTA_COMANDOS = '/v2/comandos';

function codificarValor(v) {
  if (v === null) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number' && Number.isSafeInteger(v)) return { integerValue: String(v) };
  if (typeof v === 'number' && Number.isFinite(v)) return { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(codificarValor) } };
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) return { mapValue: { fields: codificarCampos(v) } };
  throw new Falha(400, 'Dado inválido.');
}
function codificarCampos(o) { return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, codificarValor(v)])); }

/** Mesma checagem de membroWebAtivo das Rules: vínculo ativo, estabelecimento ativo, plano coerente. */
async function conferirMembro(tx, identidade, tenantId) {
  const base = `estabelecimentos/${tenantId}`;
  const [a, e, p] = await tx.ler([`acessosWeb/${identidade.uid}`, base, `planosWeb/${tenantId}`]);
  if (!a || a.uid !== identidade.uid || a.email !== identidade.email || a.estabelecimentoId !== tenantId || a.ativo !== true || a.gestaoWeb === true) throw new Falha(403, 'Operação não autorizada.');
  if (!e || e.situacao !== 'ativo' || !['essencial', 'plus', 'pro'].includes(e.plano)) throw new Falha(403, 'Operação não autorizada.');
  if (!p || p.estabelecimentoId !== tenantId || p.plano !== e.plano) throw new Falha(403, 'Operação não autorizada.');
}

function caminhoAlvo(base, tipo, parametros) {
  if (tipo === TIPOS_CARDAPIO.CATEGORIA_EDITAR || tipo === TIPOS_CARDAPIO.CATEGORIA_EXCLUIR) return `${base}/cardapioCategorias/${parametros.categoriaId}`;
  if (tipo === TIPOS_CARDAPIO.ITEM_DISPONIBILIDADE || tipo === TIPOS_CARDAPIO.ITEM_EXCLUIR) return `${base}/cardapioItens/${parametros.itemId}`;
  if (tipo === TIPOS_CARDAPIO.ITEM_SALVAR && parametros.itemId) return `${base}/cardapioItens/${parametros.itemId}`;
  return null;
}

export async function executarComandoCardapio(tx, identidade, corpo) {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) throw new Falha(400, 'Pedido inválido.');
  let cmd;
  try { cmd = validarComando(corpo.comando); } catch (erro) { throw new Falha(400, erro.message); }
  if (cmd.atorUid !== identidade.uid) throw new Falha(403, 'Operação não autorizada.');
  const id = await idDoComando(cmd);
  const impressao = await impressaoDoComando(cmd);
  if (corpo.comandoId !== id || corpo.impressao !== impressao) throw new Falha(400, 'Pedido inválido.');
  let parametros;
  try { parametros = validarParametrosCardapio(cmd.tipo, cmd.parametros); } catch (erro) { throw new Falha(400, erro.message); }
  await conferirMembro(tx, identidade, cmd.tenantId);
  const caminho = caminhoDoRecibo(cmd.tenantId, id);
  const base = `estabelecimentos/${cmd.tenantId}`;
  const alvoPath = caminhoAlvo(base, cmd.tipo, parametros);
  const lidos = await tx.ler(alvoPath ? [caminho, alvoPath] : [caminho]);
  const recibo = lidos[0];
  const alvoDoc = alvoPath ? lidos[1] : null;
  const agora = new Date();
  const escritas = [];
  let temItens = false;
  if (cmd.tipo === TIPOS_CARDAPIO.CATEGORIA_EXCLUIR && !recibo) temItens = await tx.temItem(base, parametros.categoriaId);
  const resultado = await executarComRecibo({
    ler: async () => recibo,
    gravar: (c, d) => escritas.push({ update: { name: `${tx.raiz}/${c}`, fields: codificarCampos(d) }, currentDocument: { exists: false } }),
    caminho, comando: cmd, id, impressao,
    aplicar: () => {
      const estado = cmd.tipo === TIPOS_CARDAPIO.CATEGORIA_CRIAR ? { id }
        : cmd.tipo === TIPOS_CARDAPIO.CATEGORIA_EDITAR ? { existe: Boolean(alvoDoc) }
        : cmd.tipo === TIPOS_CARDAPIO.CATEGORIA_EXCLUIR ? { temItens }
        : cmd.tipo === TIPOS_CARDAPIO.ITEM_SALVAR ? { existe: Boolean(alvoDoc), id }
        : cmd.tipo === TIPOS_CARDAPIO.ITEM_EXCLUIR ? { existe: Boolean(alvoDoc) }
        : { item: alvoDoc };
      const plano = planejarCardapio(cmd.tipo, parametros, estado, { agora });
      const agoraIso = agora.toISOString();
      if (cmd.tipo === TIPOS_CARDAPIO.CATEGORIA_CRIAR) {
        escritas.push({ update: { name: `${tx.raiz}/${base}/cardapioCategorias/${id}`, fields: codificarCampos({ ...plano.dados, criadoEm: agoraIso, atualizadoEm: agoraIso }) }, currentDocument: { exists: false } });
      } else if (cmd.tipo === TIPOS_CARDAPIO.CATEGORIA_EDITAR || cmd.tipo === TIPOS_CARDAPIO.ITEM_DISPONIBILIDADE) {
        const campos = { ...plano.dados, atualizadoEm: agoraIso };
        escritas.push({ update: { name: `${tx.raiz}/${alvoPath}`, fields: codificarCampos(campos) }, updateMask: { fieldPaths: Object.keys(campos) }, currentDocument: { exists: true } });
      } else if (cmd.tipo === TIPOS_CARDAPIO.CATEGORIA_EXCLUIR || cmd.tipo === TIPOS_CARDAPIO.ITEM_EXCLUIR) {
        if (alvoDoc) escritas.push({ delete: `${tx.raiz}/${alvoPath}`, currentDocument: { exists: true } });
      } else if (cmd.tipo === TIPOS_CARDAPIO.ITEM_SALVAR) {
        const campos = { ...plano.dados, atualizadoEm: agoraIso };
        if (parametros.itemId) {
          escritas.push({ update: { name: `${tx.raiz}/${alvoPath}`, fields: codificarCampos(campos) }, updateMask: { fieldPaths: Object.keys(campos) }, currentDocument: { exists: true } });
        } else {
          escritas.push({ update: { name: `${tx.raiz}/${base}/cardapioItens/${id}`, fields: codificarCampos({ ...campos, criadoEm: agoraIso, criadoPor: cmd.atorUid }) }, currentDocument: { exists: false } });
        }
        for (const g of plano.grupos || []) {
          const grupoPath = `${base}/cardapioGrupos/${g.id}`;
          const grupoDados = { ...g.dados, atualizadoEm: agoraIso };
          if (g.novo) escritas.push({ update: { name: `${tx.raiz}/${grupoPath}`, fields: codificarCampos({ ...grupoDados, criadoEm: agoraIso, criadoPor: cmd.atorUid }) }, currentDocument: { exists: false } });
          else escritas.push({ update: { name: `${tx.raiz}/${grupoPath}`, fields: codificarCampos(grupoDados) }, updateMask: { fieldPaths: Object.keys(grupoDados) }, currentDocument: { exists: true } });
        }
      }
      return { versao: 1, dados: plano.resultado };
    },
  });
  if (escritas.length) await tx.gravar(escritas);
  return resultado;
}
