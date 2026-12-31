const W = 120;
const H = 120;
const DURATION = 3000;
const SYMBOL_VIEWBOX = "500 1900 6500 4200";
const MOBBI_SYMBOL_PATHS = [
  "M2741.04 3452.62c-51.17,-14.05 -123.87,-133.87 -398.08,-204.43 -181.26,-46.65 -355.44,-49.35 -550.44,-26.93 -353.93,40.67 -603.75,213.13 -753.65,458.92 -188.83,309.58 -154.81,641.1 -155.66,1056.28 -0.69,337.07 -88.67,837.55 288.16,925.16 202.88,47.18 368.57,-17.58 453.9,-137.04 94.74,-132.66 65.39,-360.06 66.65,-546.89 1.37,-201.05 0.36,-402.18 1.03,-603.17 0.67,-194.69 27.86,-350.39 198.91,-409.5 146.35,-50.57 318.83,12.85 354.98,224.22 47.24,276.31 -19.63,967.3 21.06,1196.97 54.16,305.64 559.37,418.51 744.15,112.35 79.16,-131.16 53.76,-378.43 53.97,-555.34 0.23,-199.95 -2.66,-403.67 1.36,-603.08 3.82,-190.39 47.06,-358.71 225.62,-385.06 202.04,-29.8 307.06,98.36 329.73,268.41 39.38,295.48 -21.98,999.84 28.9,1187.65 88.68,327.37 577.42,363.55 743.91,57.82 76.97,-141.35 49.88,-381.9 51.4,-560.19 5.7,-661.59 86.01,-1487.68 -752.63,-1675.8 -257.5,-57.76 -532.24,-16.54 -764.13,99.27 -80.48,40.22 -124.04,78.7 -189.14,120.38z",
  "M5277.48 5029.38c-14,-76 81.46,-154.5 81.4,-241.36 -0.02,-25.96 -89.61,-148.2 -110.77,-213.83 -175.55,-544.94 555.2,-978.21 1044.95,-598.38 481.54,373.47 124.97,1175.53 -635.1,986.34 -65.04,-16.19 -84.05,-1.4 -135.57,21.17 -51.56,22.59 -183.52,83.66 -244.91,46.06zm487.83 -1819.63c-381.32,48.3 -604.26,160.63 -838.33,447.25 -290.99,356.32 -322.58,912.57 -116.9,1387.29 62.28,143.76 107.51,96.12 -2.14,345.93 -18.02,41.07 -32.88,73 -54.35,109.67 -17.73,30.3 -54.2,78.24 -50.02,114.68 14.8,128.86 438.03,-15.62 506.39,-38.49 115.58,-38.64 129.9,-4.45 240.6,34.78 74.68,26.47 181.94,53.09 263.46,65.03 761.39,111.46 1342.5,-446.5 1349.58,-1206.43 3.63,-390.37 -145.5,-733.72 -348.61,-932.58 -197.18,-193.04 -542.13,-378.75 -949.68,-327.13z",
  "M3640.35 2256.69c-135.33,30.98 -242.15,121.9 -256.15,271.59 -17.24,184.32 79.34,275.93 207.64,327.65 242.89,97.92 475.86,125.42 692.65,367.84 21.56,24.09 102,142.41 154.72,56.6 34.04,-55.39 13.31,-181.77 8.02,-243.57 -13.54,-157.85 -68.15,-289.86 -132.23,-403.88 -99.73,-177.4 -404.6,-438.05 -674.65,-376.23z",
  "M4702.75 3389.49c108.11,14.21 85.83,-143.96 394.44,-269.69 83.12,-33.87 164.59,-59.19 204.03,-131.44 117.75,-215.66 -233.81,-449.87 -504.09,-107.84 -100.19,126.76 -171.15,407.56 -94.38,508.97z"
];

function buildSymbolMarkup(fill) {
  return MOBBI_SYMBOL_PATHS.map((d) => `<path d="${d}" fill="${fill}" fill-rule="evenodd"></path>`).join("");
}

function buildWave(waterY, phase, amp, phaseOffset = 0) {
  const pad = 15;
  const k = 24;
  const startX = -pad;
  const endX = W + pad;
  const crestX = W * 0.34 + (phase + phaseOffset) * 0.55;
  const troughX = W * 0.68 - (phase + phaseOffset) * 0.38;
  const startY = waterY + amp * 0.3 * Math.sin((phase + phaseOffset) * 0.1);
  const endY = waterY - amp * 0.24 * Math.sin((phase + phaseOffset) * 0.09 + 1.1);

  return (
    `M ${startX} ${startY} ` +
    `C ${startX + k} ${startY} ${crestX - k} ${waterY - amp} ${crestX} ${waterY - amp} ` +
    `C ${crestX + k} ${waterY - amp} ${troughX - k} ${waterY + amp} ${troughX} ${waterY + amp} ` +
    `C ${troughX + k} ${waterY + amp} ${endX - k} ${endY} ${endX} ${endY} ` +
    `L ${endX} ${H + pad} L ${startX} ${H + pad} Z`
  );
}

const initWaterY = H * (1 - 0.18);
const initMain = buildWave(initWaterY, 0, 4.5, 0);
const initWave2 = buildWave(initWaterY - 1.8, 0, 3.2, 3.5);

export function aquaSvg(id) { return `
  <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="mobbi-loading-svg">
    <defs>
      <clipPath id="${id}-clip">
        <path data-mobbi-clip d="${initMain}"></path>
      </clipPath>
      <linearGradient id="${id}-grad" data-mobbi-grad gradientUnits="userSpaceOnUse" x1="0" y1="${initWaterY}" x2="0" y2="${H}">
        <stop offset="0%" stop-color="#A970FF"></stop>
        <stop offset="100%" stop-color="#7440F2"></stop>
      </linearGradient>
      <linearGradient id="${id}-wave2" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#C49FFF" stop-opacity="0.55"></stop>
        <stop offset="100%" stop-color="#A970FF" stop-opacity="0"></stop>
      </linearGradient>
    </defs>
    <g opacity="0.38">
      <svg x="28" y="28" width="64" height="64" viewBox="${SYMBOL_VIEWBOX}">
        ${buildSymbolMarkup("#9B72E8")}
      </svg>
    </g>
    <path data-mobbi-water d="${initMain}" fill="url(#${id}-grad)"></path>
    <path data-mobbi-wave2 d="${initWave2}" fill="url(#${id}-wave2)" style="mix-blend-mode:screen"></path>
    <g clip-path="url(#${id}-clip)">
      <svg x="28" y="28" width="64" height="64" viewBox="${SYMBOL_VIEWBOX}">
        ${buildSymbolMarkup("white")}
      </svg>
    </g>
  </svg>
`; }


let sequence = 0;
export function criarAquaId() { return `mobbi-aqua-${++sequence}`; }
/** Cada montagem possui ciclo independente e libera todos os recursos ao sair. */
export function animarAqua(root, { respeitarMovimento = true, movimentoReduzido = 'parar', inicioRapido = false } = {}) {
  const water = root.querySelector('[data-mobbi-water]');
  const wave = root.querySelector('[data-mobbi-wave2]');
  const clip = root.querySelector('[data-mobbi-clip]');
  const grad = root.querySelector('[data-mobbi-grad]');
  if (!water || !wave || !clip || !grad) return () => {};
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  if (!win) return () => {};
  const motion = respeitarMovimento ? win.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
  let frame = 0, anterior = null, elapsed = 0, stopped = false;
  const bloqueado = () => Boolean(motion?.matches && movimentoReduzido !== 'suave');
  const pause = () => { if (frame) win.cancelAnimationFrame(frame); frame = 0; anterior = null; };
  const desenhar = () => {
    const suave = Boolean(motion?.matches);
    const ciclo = suave ? 4500 : DURATION;
    // V1: ciclo de 3 s, preenchimento 18–78%, duas ondas e recorte do símbolo.
    // Consultas curtas entram na subida (1/4 de ciclo), sem impor espera mínima.
    const t = ((elapsed + (inicioRapido ? ciclo / 4 : 0)) % ciclo) / ciclo;
    const fillPct = suave ? 48 - 6 * Math.cos(2 * Math.PI * t) : 48 - 30 * Math.cos(2 * Math.PI * t);
    const waterY = H * (1 - fillPct / 100);
    const phase = (suave ? 2 : 8) * Math.sin(2 * Math.PI * t);
    const mainD = buildWave(waterY, phase, suave ? 1.5 : 4.5, 0);
    const wave2D = buildWave(waterY - 1.8, phase, suave ? 1.2 : 3.2, 3.5);
    water.setAttribute('d', mainD);
    clip.setAttribute('d', mainD);
    wave.setAttribute('d', wave2D);
    grad.setAttribute('y1', String(waterY));
    grad.setAttribute('y2', String(H));
  };
  const tick = ts => {
    frame = 0;
    if (stopped || doc.hidden || bloqueado()) { anterior = null; return; }
    if (anterior !== null) elapsed += Math.max(0, ts - anterior);
    anterior = ts;
    desenhar(); // V1 atualiza em cada quadro real do navegador.
    frame = win.requestAnimationFrame(tick);
  };
  const sync = () => {
    pause();
    if (!stopped && !doc.hidden && !bloqueado()) {
      desenhar(); // primeiro quadro imediatamente, antes de pintar o SVG inicial.
      frame = win.requestAnimationFrame(tick);
    }
  };
  doc.addEventListener('visibilitychange', sync);
  motion?.addEventListener?.('change', sync);
  sync();
  return () => { stopped = true; pause(); doc.removeEventListener('visibilitychange', sync); motion?.removeEventListener?.('change', sync); };
}
