// Geometria compartilhada; a seleção explícita pelo indicador usa a ação original do card.
export function destinoCarrossel(atual, inicio, borda, larguraMaxima) {
 return Math.max(0,Math.min(larguraMaxima,atual+inicio-borda));
}
export function indiceCarrossel(atual,destinos) {
 if(!destinos.length)return 0;
 return destinos.reduce((melhor,d,i)=>Math.abs(d-atual)<Math.abs(destinos[melhor]-atual)?i:melhor,0);
}
export function cardsCarrossel(container) {
 return Array.from(container.children).filter(el=>el.matches('button,div'));
}
export function posicoesCarrossel(container) {
 const inicio=container.getBoundingClientRect().left+container.clientLeft,max=Math.max(0,container.scrollWidth-container.clientWidth);
 return cardsCarrossel(container).map(card=>destinoCarrossel(container.scrollLeft,card.getBoundingClientRect().left,inicio,max));
}
export function carrosselRolavel(container) {
 return Boolean(container&&container.scrollWidth>container.clientWidth+1&&(typeof getComputedStyle!=='function'||['auto','scroll'].includes(getComputedStyle(container).overflowX)));
}
export function mostrarCardCarrossel(container,indice,imediato=false) {
 if(!carrosselRolavel(container))return;
 const destino=posicoesCarrossel(container)[indice];
 if(destino===undefined||Math.abs(destino-container.scrollLeft)<1)return;
 container.scrollTo({left:destino,behavior:imediato||window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}

// Indicadores são ações explícitas. Arrastar apenas percorre os resumos.
export function ativarIndicadorCarrossel(container,indice,informativo=false) {
 if(!carrosselRolavel(container)||!Number.isInteger(indice)||indice<0)return;
 const card=cardsCarrossel(container)[indice];
 if(!card)return;
 if(!informativo&&card.matches('button[aria-pressed="false"]')&&!card.disabled&&typeof card.click==='function'){
  card.click();
 }
 mostrarCardCarrossel(container,indice);
}
