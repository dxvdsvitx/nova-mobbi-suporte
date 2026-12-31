/** MOBBI — porta Firebase direto (SDK + Rules).
 * A transação é injetada pelo app; o pacote não importa o SDK.
 * Erros do Firestore são traduzidos para o mesmo contrato de resultado.
 */
import { CODIGOS, resultadoErro } from './resultado.mjs';

export function criarGatewayFirebase({ executarTransacao }) {
  if (typeof executarTransacao !== 'function') throw Error('Transação indisponível.');
  return {
    nome: 'firebase',
    async executar(comando, { id, impressao }) {
      try {
        const resultado = await executarTransacao(comando, { id, impressao });
        if (!resultado || typeof resultado.ok !== 'boolean' || typeof resultado.codigo !== 'string') {
          return resultadoErro(CODIGOS.INDISPONIVEL, 'Operação não confirmada. Consulte novamente.', id);
        }
        return resultado;
      } catch (erro) {
        const codigo = typeof erro?.code === 'string' ? erro.code : '';
        if (codigo === 'permission-denied') return resultadoErro(CODIGOS.NEGADO, 'Operação não autorizada.', id);
        if (codigo === 'aborted' || codigo === 'failed-precondition') return resultadoErro(CODIGOS.CONFLITO, 'Dados alterados. Consulte novamente.', id);
        if (codigo === 'invalid-argument') return resultadoErro(CODIGOS.INVALIDO, 'Operação inválida.', id);
        return resultadoErro(CODIGOS.INDISPONIVEL, 'Operação não confirmada. Consulte novamente.', id);
      }
    },
  };
}
