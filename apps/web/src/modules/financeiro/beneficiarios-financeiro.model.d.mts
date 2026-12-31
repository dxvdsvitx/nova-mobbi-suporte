import type {Obrigacao} from './contas-pagar.model.mjs';
export type PosicaoBeneficiario={total:number;pago:number;principal:number;aberto:number;quantidade:number;abertas:number;vencidas:number;valorVencido:number;primeiroVencido:string;aVencer:number;valorAVencer:number;vencemHoje:number;proximo:{id:string;descricao:string;vencimento:string;saldo:number;previsto:boolean}|null;previstas:number;canceladas:number};
export type GrupoBeneficiario={id:string;nome:string;tipo:'pessoas'|'fornecedores';ocorrencias:Obrigacao[];resumo:PosicaoBeneficiario};
export type PeriodoBeneficiario={inicio:string;fim:string};
export function posicaoBeneficiario(ocorrencias:Obrigacao[],hoje:string):PosicaoBeneficiario;
export function agruparBeneficiarios(registros:Obrigacao[],hoje:string,cadastros?:{chave:string;nome:string}[]):GrupoBeneficiario[];
export function filtrarBeneficiarios(grupos:GrupoBeneficiario[],busca?:string,tipo?:string):GrupoBeneficiario[];
export function periodoBeneficiario(hoje:string,modo:string,inicio?:string,fim?:string):PeriodoBeneficiario|null;
export function historicoBeneficiario(grupo:GrupoBeneficiario,hoje:string,periodo:PeriodoBeneficiario|null,filtros?:{busca?:string;situacao?:string;tipo?:string;categoria?:string;subcategoria?:string}):Obrigacao[];
