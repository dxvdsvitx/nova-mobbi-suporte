import { aquaSvg, criarAquaId, animarAqua } from '@mobbi/ui/aqua-engine';
const SPLASH_ID = "mobbiSplashMobbi";
const LOADING_ID = "mobbiLoadingMobbi";
let splashOpenedAt = 0;
let loadingOpenedAt = 0;
let pararAqua = null;

const splashSvg = `<svg class="mobbi-splash-logo" viewBox="4300 7100 19000 7400" xmlns="http://www.w3.org/2000/svg" aria-label="Mobbi" role="img">
  <path class="mobbi-splash-letter" style="animation-delay:0.000s" fill="#9966FF" fill-rule="evenodd" d="M7291.86 9188.48c-75.78,-20.81 -183.48,-198.3 -589.65,-302.82 -268.48,-69.09 -526.49,-73.09 -815.33,-39.89 -524.25,60.26 -894.28,315.71 -1116.34,679.77 -279.69,458.56 -229.3,949.63 -230.56,1564.61 -1.02,499.28 -131.35,1240.61 426.83,1370.39 300.52,69.88 545.95,-26.05 672.34,-203 140.33,-196.48 96.85,-533.33 98.72,-810.07 2.02,-297.8 0.53,-595.72 1.54,-893.44 0.98,-288.39 41.25,-519.01 294.63,-606.57 216.78,-74.91 472.25,19.03 525.8,332.13 69.99,409.27 -29.08,1432.8 31.2,1773.01 80.22,452.72 828.55,619.9 1102.25,166.41 117.26,-194.27 79.64,-560.55 79.95,-822.59 0.35,-296.18 -3.94,-597.94 2.01,-893.32 5.67,-282.01 69.73,-531.34 334.21,-570.36 299.26,-44.14 454.84,145.7 488.41,397.58 58.32,437.67 -32.55,1481 42.8,1759.19 131.35,484.93 855.29,538.51 1101.91,85.65 114.02,-209.38 73.88,-565.69 76.15,-829.78 8.43,-979.98 127.38,-2203.61 -1114.83,-2482.25 -381.43,-85.56 -788.39,-24.51 -1131.86,147.05 -119.23,59.55 -183.74,116.56 -280.18,178.3z"></path>
  <path class="mobbi-splash-letter" style="animation-delay:0.175s" fill="#9966FF" fill-rule="evenodd" d="M11048.94 11524.04c-20.73,-112.57 120.67,-228.85 120.58,-357.51 -0.02,-38.45 -132.74,-219.52 -164.07,-316.74 -260.04,-807.18 822.38,-1448.96 1547.8,-886.34 713.29,553.2 185.11,1741.24 -940.72,1461 -96.34,-23.98 -124.5,-2.07 -200.81,31.36 -76.37,33.46 -271.85,123.91 -362.78,68.23zm722.6 -2695.31c-564.83,71.54 -895.05,237.92 -1241.77,662.48 -431.03,527.81 -477.81,1351.74 -173.16,2054.91 92.27,212.95 159.25,142.37 -3.17,512.41 -26.7,60.84 -48.7,108.14 -80.49,162.45 -26.28,44.89 -80.3,115.88 -74.1,169.87 21.92,190.86 648.82,-23.15 750.09,-57.01 171.2,-57.24 192.41,-6.6 356.37,51.51 110.62,39.2 269.51,78.64 390.26,96.32 1127.79,165.11 1988.57,-661.37 1999.05,-1787 5.38,-578.23 -215.52,-1086.83 -516.38,-1381.38 -292.07,-285.94 -803.03,-561.02 -1406.7,-484.56z"></path>
  <path class="mobbi-splash-letter" style="animation-delay:0.350s" fill="#9966FF" fill-rule="evenodd" d="M15653.91 9914.3c403.77,-79.68 613.79,298.62 642.61,652.32 33.38,409.59 -105.23,807.44 -444.71,864.62 -471.15,79.37 -631.13,-266.08 -658.58,-660.63 -25.61,-367.97 57.71,-776.78 460.68,-856.31zm-448.8 -889.28c-11.51,-283.26 17.88,-888.89 -3.27,-1097.76 -69.74,-688.95 -972.35,-785.47 -1166.11,-87.38 -43.76,157.66 -18.48,872.34 -19.37,1093.57 -1.83,453.86 -23.39,1823.92 26.87,2180.4 91.06,645.81 431.95,1070.59 936.15,1287.24 568.48,244.26 1322.56,179.37 1786.23,-131.3 1143.41,-766.14 967.77,-3240.06 -652.89,-3426.16 -226.38,-25.99 -513.61,5.75 -714.79,93.05 -56.14,24.36 -139.97,78.51 -192.82,88.34z"></path>
  <path class="mobbi-splash-letter" style="animation-delay:0.525s" fill="#9966FF" fill-rule="evenodd" d="M20098.46 10809.39c-30.93,226.41 -63.61,338.33 -177.98,479.7 -147.97,182.88 -674.63,283.42 -847.76,-175.19 -201.08,-532.63 -27.81,-1339.34 614.25,-1186.81 325.51,77.32 462.75,507.1 411.49,882.3zm-1090.34 -1788.4c-25.74,-350.72 21.68,-744.2 -4.39,-1094.15 -50.25,-674.45 -994.65,-796.57 -1166.93,-74.99 -46.81,196.07 -18.63,847.86 -18.08,1094.36 1.08,482.67 -22.59,1802.23 32.35,2190.94 44.56,315.33 167.46,585.58 322.64,786.31 178.19,230.51 335.55,362.33 624.41,486.29 554.5,237.96 1328.85,172 1777.96,-132.38 1160.82,-786.76 965.2,-3254.31 -663.37,-3432.31 -558.26,-61.02 -807.21,156.87 -904.59,175.93z"></path>
  <path class="mobbi-splash-letter" style="animation-delay:0.700s" fill="#9966FF" fill-rule="evenodd" d="M21640.53 9903.33c-1.98,351.22 -12.94,1891.79 20.87,2126.77 93.93,652.64 1059.01,661.76 1178.54,-17.01 25.5,-144.81 8.63,-861.29 7.63,-1063.32 -1.75,-356.04 3.71,-717.13 -3.03,-1072.37 -4.13,-217.5 -96.63,-421.11 -258.01,-541.88 -390.03,-270.56 -942.88,-12.58 -946,567.81z"></path>
  <path class="mobbi-splash-drop" style="animation-delay:0.880s" fill="#CC99FF" fill-rule="evenodd" d="M8623.97 7417.01c-200.47,45.89 -358.68,180.56 -379.43,402.3 -25.53,273.02 117.53,408.72 307.57,485.33 359.77,145.05 704.85,185.77 1025.98,544.85 31.92,35.69 151.09,210.94 229.18,83.85 50.41,-82.05 19.72,-269.26 11.87,-360.79 -20.05,-233.82 -100.93,-429.36 -195.86,-598.25 -147.72,-262.77 -599.3,-648.85 -999.31,-557.29z"></path>
  <path class="mobbi-splash-drop" style="animation-delay:0.955s" fill="#CC99FF" fill-rule="evenodd" d="M10197.62 9094.97c160.14,21.04 127.15,-213.25 584.27,-399.49 123.12,-50.17 243.8,-87.66 302.23,-194.69 174.41,-319.44 -346.34,-666.36 -746.7,-159.73 -148.39,187.77 -253.49,603.69 -139.8,753.91z"></path>
  <path class="mobbi-splash-drop" style="animation-delay:1.030s" fill="#CC99FF" fill-rule="evenodd" d="M17157.03 12758.54c20.99,-91.26 47.52,-395.5 -105,-243.02 -402.24,402.14 -758.5,288.24 -800.22,539.66 -67.01,403.77 732.95,452.44 905.22,-296.64z"></path>
  <path class="mobbi-splash-drop" style="animation-delay:1.105s" fill="#CC99FF" fill-rule="evenodd" d="M17474.23 12618.17c51.13,437.03 268.08,801.5 586.15,1009.15 130.55,85.22 416.86,212.78 619.49,172.31 186.23,-37.19 360.8,-206.19 389.63,-403.7 77.59,-531.68 -535.51,-558.54 -872.84,-721.65 -383.34,-185.35 -521.68,-417.38 -564.35,-444.75 -158.98,-101.96 -172.52,265.31 -158.08,388.64z"></path>
  <path class="mobbi-splash-drop" style="animation-delay:1.180s" fill="#CC99FF" fill-rule="evenodd" d="M22056.76 9273.71c132,-11.58 213.82,-10.22 352.77,-11.23 -5.09,-69.17 -22.71,-284.88 7.24,-342.24 19.98,-38.28 67.33,-50.17 102.17,-73.88 34.62,-23.56 74.68,-55.85 104.91,-87.28 483.99,-503.27 171.69,-1374.17 -364.62,-1389.81 -577.6,-16.84 -919.11,1020.63 -330.76,1458.16 192.73,143.33 112.66,36.82 128.29,446.28z"></path>
</svg>`;

function createElement(html) {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = html.trim();
  return wrapper.firstElementChild;
}

function stopLoadingWave() { pararAqua?.(); pararAqua = null; }
function startLoadingWave(overlay) { stopLoadingWave(); pararAqua = animarAqua(overlay, { respeitarMovimento: false }); }

function removeWithTransition(el, unlockBody) {
  if (!el) return;
  if (el.id === LOADING_ID) stopLoadingWave();
  el.classList.add("saindo");
  setTimeout(() => {
    el.remove();
    if (unlockBody && !document.getElementById(LOADING_ID) && !document.getElementById(SPLASH_ID)) {
      document.body.classList.remove("mobbi-loader-travado");
    }
  }, 260);
}

export function startMobbiSplash(text = "Carregando Mobbi...") {
  if (!document.body) return null;
  const existing = document.getElementById(SPLASH_ID);
  if (existing) return existing;

  splashOpenedAt = Date.now();
  document.body.classList.add("mobbi-loader-travado");

  const overlay = createElement(`
    <div id="${SPLASH_ID}" class="mobbi-splash-overlay" role="status" aria-live="polite">
      <div class="mobbi-splash-conteudo mobbi-splash-conteudo--core">
        ${splashSvg}
        <div class="mobbi-splash-texto"></div>
      </div>
    </div>
  `);

  overlay.querySelector(".mobbi-splash-texto")?.replaceChildren(document.createTextNode(text));
  document.body.appendChild(overlay);
  return overlay;
}

export function finishMobbiSplash(force = false) {
  const overlay = document.getElementById(SPLASH_ID);
  if (!overlay) return;

  const minimum = 1600;
  const elapsed = Date.now() - splashOpenedAt;
  const delay = force ? 0 : Math.max(0, minimum - elapsed);

  setTimeout(() => removeWithTransition(overlay, true), delay);
}

export function showMobbiLoading(text = "Carregando...") {
  if (!document.body) return null;

  const splashActive = document.getElementById(SPLASH_ID);
  if (splashActive) {
    const label = splashActive.querySelector(".mobbi-splash-texto");
    if (label && text) label.textContent = text;
    return splashActive;
  }

  const existing = document.getElementById(LOADING_ID);
  if (existing) {
    const label = existing.querySelector(".mobbi-loading-texto");
    if (label) label.textContent = text;
    return existing;
  }

  document.body.classList.add("mobbi-loader-travado");
  loadingOpenedAt = Date.now();

  const overlay = createElement(`
    <div id="${LOADING_ID}" class="mobbi-loading-overlay" role="status" aria-live="polite">
      <div class="mobbi-loading-conteudo">
        <div class="mobbi-loading-liquid" aria-hidden="true">${aquaSvg(criarAquaId())}</div>
        <div class="mobbi-loading-texto"></div>
      </div>
    </div>
  `);

  overlay.querySelector(".mobbi-loading-texto")?.replaceChildren(document.createTextNode(text));
  document.body.appendChild(overlay);
  startLoadingWave(overlay);
  return overlay;
}

export function hideMobbiLoading(force = false) {
  const overlay = document.getElementById(LOADING_ID);
  if (!overlay) return;

  const minimum = 0; // Mobbi 2: sem atraso artificial após resposta da operação
  const elapsed = Date.now() - loadingOpenedAt;
  const delay = force ? 0 : Math.max(0, minimum - elapsed);

  setTimeout(() => removeWithTransition(overlay, true), delay);
}
