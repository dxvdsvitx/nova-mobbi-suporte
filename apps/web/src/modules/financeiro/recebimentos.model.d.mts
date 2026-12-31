import type {ResumoFilaPedido} from '../pedidos/pedidosFila.model.mjs';
export const FINANCEIRO_HOME:string;
export const METODOS_RECEBIMENTO:readonly string[];
export const ABAS_RECEBIMENTOS:Readonly<Record<'pendentes'|'estornos'|'recebidos'|'estornados',{situacao:string|readonly string[];pagamento:string}>>;
export function parcelasValidas(parcelas:unknown,total:unknown,opcoes?:{pixDemo?:boolean}):boolean;
export function acaoRecebimento(p:ResumoFilaPedido|null):'receber'|'estornar'|null;
export function planejarRecebimento(p:unknown,entrada:unknown):unknown;

export function normalizarMovimentoCaixa(tenant:string,sid:string,d:unknown):unknown;
export function acumularMovimentoCaixa(tenant:string,sid:string,d:unknown,evento:unknown):unknown;
