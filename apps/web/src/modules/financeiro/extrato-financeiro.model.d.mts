import type {BaseMov,ContaMov,Movimento} from './contas-movimentacoes.model.mjs';
export type PeriodoExtrato={inicio:string;fim:string};
export type LinhaExtrato={movimento:Movimento;id:string;valorCentavos:number;saldoCentavos:number};
export function periodoExtrato(base:BaseMov,conta:ContaMov,modo?:'30'|'mes'|'hoje'|'7'):PeriodoExtrato;
export function consultarExtrato(base:BaseMov,contaId:string,f:PeriodoExtrato&{busca?:string;direcao?:''|'entrada'|'saida';origem?:string;tipo?:string;minimo?:number|null;maximo?:number|null}):{saldoAnterior:number;saldoFinal:number;dataSaldoAnterior:string;aberturaInicial:boolean;quantidadeCreditos:number;quantidadeDebitos:number;entradas:number;saidas:number;liquido:number;totalPeriodo:number;linhas:LinhaExtrato[]}|null;
export function agruparExtrato(linhas:LinhaExtrato[]):{data:string;linhas:LinhaExtrato[]}[];

export function limiteExtrato(valor:string):number|null;
