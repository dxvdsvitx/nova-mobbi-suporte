import type {TipoAvisoFinanceiro} from './catalogo.model.mjs';
import type {VinculoPendencia} from './cicloVida.model.mjs';
export type PendenciaAgrupada={id:string}|string;
export type AvisoAgrupado={
 id:string;tipo:TipoAvisoFinanceiro;codigo:string;data:number;referencia:string;descricao:string;
 quantidade:number;marcador:string;lida:boolean;cicloVida:VinculoPendencia;
};
export const PREFIXO_GRUPO:string;
export const LIMITE_MARCADOR:number;
export function idAvisoAgrupado(tipo:TipoAvisoFinanceiro):string;
export function marcadorAgrupado(pendencias:PendenciaAgrupada[]):string;
export function novasPendencias(marcadorAnterior:string,marcadorAtual:string):string[];
export function calcularAvisoAgrupado(entrada:{tipo:TipoAvisoFinanceiro;pendencias:PendenciaAgrupada[];agora?:number;lido?:boolean;marcadorLido?:string;data?:number}):AvisoAgrupado|null;