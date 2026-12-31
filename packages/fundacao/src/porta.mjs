/** MOBBI — porta comum de execução.
 * A mesma regra de negócio roda no Worker (Cloudflare) ou no Firebase direto (SDK + Rules).
 * Sem fallback automático: erro de um transporte não tenta o outro.
 */
import { validarComando, idDoComando, impressaoDoComando } from './comando.mjs';
import { CODIGOS, resultadoErro } from './resultado.mjs';
import { validarPolitica, transporteDoModo } from './modo.mjs';

export const TRANSPORTES = Object.freeze({ WORKER: 'worker', FIREBASE: 'firebase' });

export function selecionarGateway(politica, gateways) {
  validarPolitica(politica);
  const transporte = transporteDoModo(politica);
  if (!transporte) return null;
  const gateway = gateways?.[transporte];
  if (!gateway || gateway.nome !== transporte) throw Error(`Transporte ${transporte} indisponível.`);
  return gateway;
}

export async function executarComando({ comando, politica, gateways }) {
  let cmd;
  try { cmd = validarComando(comando); } catch (erro) { return resultadoErro(CODIGOS.INVALIDO, erro.message); }
  let pol;
  try { pol = validarPolitica(politica); } catch { return resultadoErro(CODIGOS.INDISPONIVEL, 'Operação temporariamente indisponível. Tente novamente mais tarde.'); }
  if (cmd.modoVersao !== pol.versao) return resultadoErro(CODIGOS.INDISPONIVEL, 'Dados atualizados. Consulte novamente.');
  let gateway;
  try { gateway = selecionarGateway(pol, gateways); } catch { return resultadoErro(CODIGOS.INDISPONIVEL, 'Operação temporariamente indisponível. Tente novamente mais tarde.'); }
  if (!gateway) return resultadoErro(CODIGOS.INDISPONIVEL, 'Operação temporariamente indisponível. Tente novamente mais tarde.');
  const id = await idDoComando(cmd);
  const impressao = await impressaoDoComando(cmd);
  try {
    const resultado = await gateway.executar(cmd, { id, impressao });
    if (!resultado || typeof resultado.ok !== 'boolean' || typeof resultado.codigo !== 'string') {
      return resultadoErro(CODIGOS.INDISPONIVEL, 'Operação não confirmada. Consulte novamente.', id);
    }
    if (resultado.ok && resultado.comandoId !== id) {
      return resultadoErro(CODIGOS.INDISPONIVEL, 'Operação não confirmada. Consulte novamente.', id);
    }
    return resultado;
  } catch {
    return resultadoErro(CODIGOS.INDISPONIVEL, 'Operação não confirmada. Consulte novamente.', id);
  }
}
