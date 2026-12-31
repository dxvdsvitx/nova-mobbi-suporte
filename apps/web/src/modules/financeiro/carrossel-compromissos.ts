import {cardsCarrossel,mostrarCardCarrossel} from './carrossel-financeiro.mjs';
export function animarResumoCompromisso(container: HTMLDivElement | null, botao: HTMLButtonElement) {
 if(container)mostrarCardCarrossel(container,cardsCarrossel(container).indexOf(botao));
}
