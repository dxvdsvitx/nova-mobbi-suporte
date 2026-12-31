// Controle estritamente visual. Não atrasa consultas, gravações ou navegação.
export function criarTempoAqua(exibir, { agora = () => performance.now(), agendar = (fn, ms) => setTimeout(fn, ms), cancelar = id => clearTimeout(id) } = {}) {
  let timer = null, inicio = null, encerrado = false;
  const cancelarTimer = () => { if (timer !== null) cancelar(timer); timer = null; };
  const ocultar = () => { if (inicio !== null) { inicio = null; exibir(false); } };
  return {
    atualizar(ativo, minimo = 0, interromper = false) {
      if (encerrado) return;
      cancelarTimer();
      if (interromper) { ocultar(); return; }
      if (ativo) {
        if (inicio !== null) return;
        timer = agendar(() => { timer = null; inicio = agora(); exibir(true); }, 220);
      } else if (inicio !== null) {
        const restante = Math.max(0, minimo - (agora() - inicio));
        if (!restante) ocultar();
        else timer = agendar(() => { timer = null; ocultar(); }, restante);
      }
    },
    encerrar() { encerrado = true; cancelarTimer(); inicio = null; }
  };
}
