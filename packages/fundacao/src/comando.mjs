/** MOBBI — identidade global de comando.
 * Um comando é a mesma operação em qualquer transporte (Worker ou Firebase direto).
 * O ID é determinístico e NÃO muda com a época/modo: repetir o mesmo comando devolve o mesmo resultado.
 */
export const ESQUEMA_COMANDO = 1;
export const TAMANHO_MAX_PARAMETROS = 400000;
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const TIPO = /^[a-z][a-z0-9]*(\.[a-z][a-z0-9-]*)+$/;
const CHAVE = /^[A-Za-z0-9_-]{8,128}$/;
const PROFUNDIDADE_MAX = 32;

/** JSON determinístico: chaves ordenadas, sem undefined, sem número não finito. */
export function serializarCanonico(valor, profundidade = 0) {
  if (profundidade > PROFUNDIDADE_MAX) throw Error('Parâmetros aninhados demais.');
  if (valor === null) return 'null';
  const tipo = typeof valor;
  if (tipo === 'boolean') return valor ? 'true' : 'false';
  if (tipo === 'number') {
    if (!Number.isFinite(valor)) throw Error('Número inválido nos parâmetros.');
    return JSON.stringify(valor);
  }
  if (tipo === 'string') return JSON.stringify(valor);
  if (tipo === 'undefined') throw Error('Valor indefinido nos parâmetros.');
  if (tipo === 'bigint' || tipo === 'function' || tipo === 'symbol') throw Error('Tipo inválido nos parâmetros.');
  if (Array.isArray(valor)) return '[' + valor.map(v => serializarCanonico(v, profundidade + 1)).join(',') + ']';
  if (tipo === 'object') {
    const proto = Object.getPrototypeOf(valor);
    if (proto !== Object.prototype && proto !== null) throw Error('Tipo inválido nos parâmetros.');
    const chaves = Object.keys(valor).filter(k => valor[k] !== undefined).sort();
    return '{' + chaves.map(k => JSON.stringify(k) + ':' + serializarCanonico(valor[k], profundidade + 1)).join(',') + '}';
  }
  throw Error('Tipo inválido nos parâmetros.');
}

export function normalizarParametros(valor) {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) throw Error('Parâmetros devem ser um objeto.');
  return JSON.parse(serializarCanonico(valor));
}

export function validarComando(cmd) {
  if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd)) throw Error('Comando inválido.');
  if (cmd.esquema !== ESQUEMA_COMANDO) throw Error('Versão de comando não suportada.');
  if (typeof cmd.tenantId !== 'string' || !ID.test(cmd.tenantId)) throw Error('Estabelecimento inválido.');
  if (typeof cmd.atorUid !== 'string' || !ID.test(cmd.atorUid)) throw Error('Autor inválido.');
  if (typeof cmd.tipo !== 'string' || !TIPO.test(cmd.tipo)) throw Error('Tipo de comando inválido.');
  if (typeof cmd.chaveIdempotencia !== 'string' || !CHAVE.test(cmd.chaveIdempotencia)) throw Error('Chave de idempotência inválida.');
  if (!Number.isSafeInteger(cmd.versaoEsperada) || cmd.versaoEsperada < 0) throw Error('Versão esperada inválida.');
  if (!Number.isSafeInteger(cmd.modoVersao) || cmd.modoVersao < 1) throw Error('Versão do modo inválida.');
  const parametros = normalizarParametros(cmd.parametros);
  if (serializarCanonico(parametros).length > TAMANHO_MAX_PARAMETROS) throw Error('Parâmetros excedem o tamanho permitido.');
  return {
    esquema: ESQUEMA_COMANDO,
    tenantId: cmd.tenantId,
    atorUid: cmd.atorUid,
    tipo: cmd.tipo,
    chaveIdempotencia: cmd.chaveIdempotencia,
    parametros,
    versaoEsperada: cmd.versaoEsperada,
    modoVersao: cmd.modoVersao,
  };
}

async function sha256Hex(texto) {
  const bytes = new TextEncoder().encode(texto);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
}

/** ID estável da operação: tenant + autor + tipo + chave. Época/modo NÃO entram. */
export async function idDoComando(cmd) {
  const c = validarComando(cmd);
  return 'cmd_' + (await sha256Hex(`${c.tenantId}|${c.atorUid}|${c.tipo}|${c.chaveIdempotencia}`)).slice(0, 48);
}

/** Impressão do corpo: mesma chave com corpo diferente é conflito, não repetição. */
export async function impressaoDoComando(cmd) {
  const c = validarComando(cmd);
  return sha256Hex(serializarCanonico({
    tenantId: c.tenantId,
    atorUid: c.atorUid,
    tipo: c.tipo,
    parametros: c.parametros,
    versaoEsperada: c.versaoEsperada,
  }));
}
