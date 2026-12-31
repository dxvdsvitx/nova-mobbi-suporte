export function destinoCarrossel(atual:number,inicio:number,borda:number,larguraMaxima:number):number;
export function indiceCarrossel(atual:number,destinos:number[]):number;
export function cardsCarrossel(container:HTMLElement):Element[];
export function posicoesCarrossel(container:HTMLElement):number[];
export function mostrarCardCarrossel(container:HTMLElement|null,indice:number,imediato?:boolean):void;
export function carrosselRolavel(container:HTMLElement|null):boolean;
export function ativarIndicadorCarrossel(container:HTMLElement|null,indice:number,informativo?:boolean):void;
