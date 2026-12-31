/** Torna a aba ativa totalmente visível sem rolar a página. Usar após alteração da aba. */
export function alinharAbaFinanceira(barra, movimentoReduzido = false) {
  const botao = barra?.querySelector('button[aria-pressed="true"]');
  if (!barra || !botao || barra.scrollWidth <= barra.clientWidth) return;
  const area = barra.getBoundingClientRect(), card = botao.getBoundingClientRect();
  const esquerda = area.left + barra.clientLeft, direita = esquerda + barra.clientWidth;
  const delta = card.left < esquerda ? card.left - esquerda : card.right > direita ? card.right - direita : 0;
  if (Math.abs(delta) < 0.5) return;
  barra.scrollTo({left: Math.max(0, Math.min(barra.scrollWidth - barra.clientWidth, barra.scrollLeft + delta)), behavior: movimentoReduzido ? 'instant' : 'smooth'});
}
