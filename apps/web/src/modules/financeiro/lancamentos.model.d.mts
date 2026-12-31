import type {Obrigacao,Situacao,Tipo} from './contas-pagar.model.mjs';
export type LancamentoAgrupado={alvo:Obrigacao;ocorrencias:Obrigacao[];valor:number;saldo:number;principal:number;previstas:number;situacao:Situacao};
export function agruparLancamentos(registros:Obrigacao[],hoje:string):LancamentoAgrupado[];
export function filtrarLancamentos(grupos:LancamentoAgrupado[],hoje:string,f?:{tipo?:string;situacao?:string;busca?:string;categoria?:string;subcategoria?:string;beneficiario?:string;inicio?:string;fim?:string}):LancamentoAgrupado[];
export function resumoLancamentos(grupos:LancamentoAgrupado[]):Record<Tipo,{valor:number;quantidade:number}>;
export function ocorrenciasParaPagar(registros:Obrigacao[],origem:string,podeConfirmar:boolean):Obrigacao[];
