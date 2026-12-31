export type PeriodoVisao='mes'|'anterior'|'semana';
export const PERMISSAO_VISAO_GERAL_PREVISTA:readonly [string,string];
export const PERIODOS_VISAO:ReadonlyArray<{value:PeriodoVisao;label:string}>;
export function ambienteVisaoGeralLocal(p:{dev:boolean;mode:string;projeto:unknown;origem:string;sessao:unknown;flag:unknown}):boolean;
export function acessoVisaoGeralLocal(ambiente:boolean,tenant:string,responsavel:boolean):boolean;
export type CategoriaVisao={nome:string;valor:number};
export function resumoVisaoGeral(periodo?:PeriodoVisao,preenchido?:boolean):{datas:string;comparacao:string;grupos:string[];entradas:number[];saidas:number[];totalEntradas:number;totalSaidas:number;resultado:number;variacao:number|null;receitas:CategoriaVisao[];despesas:CategoriaVisao[];contas:CategoriaVisao[];saldo:number;alertas:{receber:number;receberQtd:number;receberVencidos:number;vencidos:number;vencidosQtd:number;semana:number;semanaQtd:number;movimentos:number;repasses:number}};
export function atalhoVisaoGeral(busca:string,permitido:boolean):''|'pendentes'|'recebidos'|'nova-receita'|'pagos'|'vencido'|'semana'|'conciliar';

export function composicaoSaldoVisao(contas:CategoriaVisao[]):(CategoriaVisao & {percentual:number})[] | null;
