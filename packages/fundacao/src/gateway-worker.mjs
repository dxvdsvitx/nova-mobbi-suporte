/** MOBBI — porta Worker (Cloudflare). HTTP autenticado; sem fallback para o SDK. */
import { CODIGOS, resultadoErro } from './resultado.mjs';

export function criarGatewayWorker({ endpoint, obterToken, caminho = '/v2/comandos', fetchImpl = globalThis.fetch, timeoutMs = 45000 }) {
  if (typeof endpoint !== 'string' || !/^https?:\/\//.test(endpoint)) throw Error('Endereço do serviço inválido.');
  if (typeof obterToken !== 'function') throw Error('Sessão indisponível.');
  if (typeof fetchImpl !== 'function') throw Error('Transporte indisponível.');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) throw Error('Tempo limite inválido.');
  return {
    nome: 'worker',
    async executar(comando, { id, impressao }) {
      const token = await obterToken();
      if (typeof token !== 'string' || !token) throw Error('Sessão indisponível.');
      const resposta = await fetchImpl(`${endpoint}${caminho}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ comando, comandoId: id, impressao }),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      let corpo = null;
      try { corpo = await resposta.json(); } catch { corpo = null; }
      if (resposta.ok && corpo && typeof corpo.ok === 'boolean') return corpo;
      const texto = corpo?.mensagem || corpo?.erro;
      if (resposta.status === 409) return resultadoErro(CODIGOS.CONFLITO, texto || 'Comando já usado com outro conteúdo.', id);
      if (resposta.status === 403) return resultadoErro(CODIGOS.NEGADO, texto || 'Operação não autorizada.', id);
      if (resposta.status === 400) return resultadoErro(CODIGOS.INVALIDO, texto || 'Operação inválida.', id);
      return resultadoErro(CODIGOS.INDISPONIVEL, texto || 'Operação não confirmada. Consulte novamente.', id);
    },
  };
}
