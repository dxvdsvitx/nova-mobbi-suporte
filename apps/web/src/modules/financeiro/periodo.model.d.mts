export type PeriodoFinanceiro={inicio:string;fim:string}|{antigas:true}|{todas:true;fim?:string};
export type JanelaFinanceira={hoje:string;minimo:string;fuso:string};
export function dataValida(d:unknown):boolean;
export function somarDias(d:string,n:number):string;
export function janelaFinanceira(fuso:string,agora?:Date):JanelaFinanceira;
export function abaPendente(aba:string):boolean;
export function campoDataFinanceiro(aba:string):string;
export function periodoValido(p:unknown):boolean;
export function inicioDiaUtc(d:string,fuso:string):string;
export function resolverPeriodo(aba:string,p:PeriodoFinanceiro|null|undefined,fuso:string,agora?:Date):{janela:JanelaFinanceira;campo:string;de:string|null;ate:string;periodo:PeriodoFinanceiro};
export function cursorFinanceiroValido(c:unknown):boolean;

export const PAGINA_FINANCEIRO:10;
export function intervaloFinanceiroAtalho(janela:JanelaFinanceira,atalho:'hoje'|'semana'|'quinze'|'trinta'):{inicio:string;fim:string};
export function intervaloFinanceiroValido(janela:JanelaFinanceira|null,p:{inicio:string;fim:string}):boolean;
