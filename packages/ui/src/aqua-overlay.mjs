// O overlay fica fora da região inerte: navegação e fechamento do modal continuam disponíveis.
const travas = new WeakMap();
export function limitarAqua(rect, largura, altura) {
  const left = Math.max(0, Math.min(largura, rect.left));
  const top = Math.max(0, Math.min(altura, rect.top));
  const right = Math.max(left, Math.min(largura, rect.right));
  const bottom = Math.max(top, Math.min(altura, rect.bottom));
  return { left, top, width: right - left, height: bottom - top };
}
export function travarAreaAqua(area) {
  let trava = travas.get(area);
  if (!trava) {
    trava = { total: 0, inerte: area.inert, ocupado: area.getAttribute('aria-busy') };
    travas.set(area, trava);
    area.inert = true;
    area.setAttribute('aria-busy', 'true');
  }
  trava.total++;
  let liberada = false;
  return () => {
    if (liberada) return;
    liberada = true;
    if (--trava.total !== 0) return;
    area.inert = trava.inerte;
    if (trava.ocupado === null) area.removeAttribute('aria-busy');
    else area.setAttribute('aria-busy', trava.ocupado);
    travas.delete(area);
  };
}
export function vincularOverlayAqua(area, overlay) {
  const doc = area.ownerDocument;
  const win = doc.defaultView;
  if (!win) return () => {};
  const liberar = travarAreaAqua(area);
  const atualizar = () => {
    const r = limitarAqua(area.getBoundingClientRect(), doc.documentElement.clientWidth, doc.documentElement.clientHeight);
    for (const [nome, valor] of Object.entries(r)) overlay.style[nome] = `${valor}px`;
  };
  const observer = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(atualizar) : null;
  observer?.observe(area);
  // Scroll de página ou contêiner; não há polling nem consultas de rede.
  win.addEventListener('scroll', atualizar, {capture:true, passive:true});
  win.addEventListener('resize', atualizar);
  atualizar();
  return () => {
    observer?.disconnect();
    win.removeEventListener('scroll', atualizar, true);
    win.removeEventListener('resize', atualizar);
    liberar();
  };
}
