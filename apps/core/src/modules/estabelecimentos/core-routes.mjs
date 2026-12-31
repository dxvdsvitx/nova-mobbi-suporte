/** URLs reais sem instalar novo roteador; Vite atende deep links via SPA fallback. */
export const CORE_HOME = '/core/inicio.html';
export const CORE_LISTA = '/core/estabelecimentos.html';
export const CORE_NOVO = '/core/estabelecimentos/novo.html';
export const CORE_ARMAZENAMENTO = '/core/armazenamento.html';
export const CORE_INFRAESTRUTURA = '/core/infraestrutura.html';
export const ABAS = ['visao-geral','plano-recursos','usuarios','situacao','consumo','historico','editar'];
export function urlAba(id, aba='visao-geral') {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id) || !ABAS.includes(aba)) throw new Error('Endereço de estabelecimento inválido.');
  return `/core/estabelecimentos/${id}/${aba}.html`;
}
export function resolverRota(pathname) {
  if (pathname === '/' || pathname === '/index.html' || pathname === '/core' || pathname === '/core/' || pathname === CORE_HOME) return { tipo:'inicio' };
  if (pathname === CORE_LISTA) return { tipo:'lista' };
  if (pathname === CORE_NOVO) return { tipo:'novo' };
  if (pathname === CORE_INFRAESTRUTURA) return { tipo:'infraestrutura' };
  if (pathname === CORE_ARMAZENAMENTO) return { tipo:'armazenamento' };
  const match = /^\/core\/estabelecimentos\/([a-zA-Z0-9_-]{1,128})\/([a-z-]+)\.html$/.exec(pathname);
  // Link legado da aba Cadastro: mantém favoritos antigos válidos, mas exibe o editor fora das abas.
  if (match && match[2] === 'cadastro') return { tipo:'estabelecimento', id:match[1], aba:'editar' };
  if (match && ABAS.includes(match[2])) return { tipo:'estabelecimento', id:match[1], aba:match[2] };
  return { tipo:'nao-encontrada' };
}
/** Bloqueios de alterações não salvas não dependem de componentes nem de bibliotecas. */
let guard = null;
export function instalarGuardaNavegacao(nextGuard) {
  guard = nextGuard;
  return () => { if (guard === nextGuard) guard = null; };
}
export function podeSairPara(target, deslocamento = 0) { return !guard || guard(target, deslocamento) !== false; }
// Índice acompanha Back/Forward (inclusive quando há formulário não salvo).
export function indiceHistorico() {
  const value = window.history.state?.__mobbiIndice;
  return Number.isSafeInteger(value) ? value : 0;
}
export function prepararHistoricoCore() {
  if (!Number.isSafeInteger(window.history.state?.__mobbiIndice)) {
    window.history.replaceState({...window.history.state,__mobbiIndice:0}, '', window.location.href);
  }
}
export function irParaCore(target, replace = false) {
  if (!target.startsWith('/core/') || !podeSairPara(target)) return false;
  if (window.location.pathname + window.location.search === target) return true;
  const index = indiceHistorico();
  const state = {...window.history.state,__mobbiIndice:replace ? index : index+1};
  if (replace) window.history.replaceState(state, '', target);
  else window.history.pushState(state, '', target);
  window.dispatchEvent(new Event('mobbi:core-navigate'));
  return true;
}
