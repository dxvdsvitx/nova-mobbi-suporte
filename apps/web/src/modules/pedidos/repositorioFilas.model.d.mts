import type {EstadoFilas} from './filasSincronizadas.model.mjs';
import type {SituacaoFilaPedido,ResumoFilaPedido} from './pedidosFila.model.mjs';
export const RETENCAO_FILA_MS:300000;
export type RepositorioFilas={assinar:(fn:()=>void)=>()=>void;obter:()=>EstadoFilas;carregarMais:(s:SituacaoFilaPedido,encontrar?:(p:ResumoFilaPedido)=>boolean)=>Promise<void>;reconsultar:()=>void;limpar:()=>void};
export function criarRepositorioFilas(deps:{criarControle:(publicar:(filas:EstadoFilas)=>void)=>{parar:()=>void;carregarMais:(s:SituacaoFilaPedido,encontrar?:(p:ResumoFilaPedido)=>boolean)=>Promise<void>};autorizado?:()=>boolean;agendar?:(fn:()=>void,ms:number)=>ReturnType<typeof setTimeout>;cancelar?:(id:ReturnType<typeof setTimeout>)=>void;agora?:()=>number}):RepositorioFilas;
