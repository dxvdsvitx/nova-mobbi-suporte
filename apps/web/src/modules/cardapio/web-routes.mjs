/** Navegação mínima do Web: URLs próprias, histórico e bloqueio de saída do editor. */
let guard = null;
export function instalarGuardaWeb(nextGuard) {
  guard=nextGuard;
  return ()=>{if(guard===nextGuard)guard=null;};
}
export function podeSairWeb(target) {return !guard || guard(target)!==false;}
export function indiceWeb() {const n=window.history.state?.__mobbiWebIndice;return Number.isSafeInteger(n)?n:0;}
export function prepararHistoricoWeb() {
  if(!Number.isSafeInteger(window.history.state?.__mobbiWebIndice))
    window.history.replaceState({...window.history.state,__mobbiWebIndice:0},'',window.location.href);
}
export function irParaWeb(target,replace=false) {
  if(!target.startsWith('/web/') || !podeSairWeb(target))return false;
  if(window.location.pathname+window.location.search===target)return true;
  const n=indiceWeb();
  const state={...window.history.state,__mobbiWebIndice:replace?n:n+1};
  if(replace)window.history.replaceState(state,'',target);
  else window.history.pushState(state,'',target);
  window.dispatchEvent(new Event('mobbi:web-navigate'));
  return true;
}
