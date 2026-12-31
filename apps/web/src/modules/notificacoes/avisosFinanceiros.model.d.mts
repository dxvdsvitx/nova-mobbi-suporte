import type {TipoAvisoFinanceiro} from './catalogo.model.mjs';
import type {VinculoPendencia} from './cicloVida.model.mjs';
export type EventoFinanceiro={id:string;pedidoId:string;tipo:TipoAvisoFinanceiro;codigo:string;data:number;referencia:string;descricao:string;cicloVida:VinculoPendencia};
export type AvisoFinanceiro=EventoFinanceiro&{lida:boolean};
export const JANELA_FINANCEIRA:number;
export const CONSULTAS_FINANCEIRAS:Readonly<Record<TipoAvisoFinanceiro,{situacao:string;pagamento:string}>>;
export function avisoFinanceiro(tenant:string,id:string,d:unknown,tipo:TipoAvisoFinanceiro):EventoFinanceiro|null;
export function mesclarLeiturasFinanceiras(anteriores:string[],novas:string[],visiveis:string[]):string[];
