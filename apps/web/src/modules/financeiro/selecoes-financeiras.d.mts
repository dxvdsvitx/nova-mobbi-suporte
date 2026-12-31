import type {AbaRecebimentos} from './recebimentos.service';
import type {PeriodoFinanceiro,JanelaFinanceira} from './periodo.model.mjs';
import type {ItemCar} from './simulacao-recebimentos.mjs';
export const SITUACOES_CAR:readonly AbaRecebimentos[];
export function alternarFiltro<T extends string,N extends string>(atual:string,escolhido:T,neutro:N):T|N;
type Pagina={itens:ItemCar[];cursor:string|null;janela:JanelaFinanceira;periodo:PeriodoFinanceiro};
export function listarTodasSituacoesCar(listar:(aba:AbaRecebimentos,cursor:string|null,periodo:PeriodoFinanceiro|null)=>Pagina|Promise<Pagina>,periodo:PeriodoFinanceiro|null,cursor?:string|null):Promise<Omit<Pagina,'periodo'>&{periodo:PeriodoFinanceiro|null}>;
