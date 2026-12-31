import type {VinculoCiclo} from './cicloVida.model.mjs';
import type {EstadoFilas} from '../pedidos/filasSincronizadas.model.mjs';
import type {Destinatarios,TipoAviso} from './catalogo.model.mjs';
export type EventoPedido={id:string;pedidoId:string;numeroPedido?:number;perfilAutor?:'cozinha'|'atendimento';cicloVida?:VinculoCiclo;tipo:TipoAviso;codigo:string;data:number;referencia:string;descricao:string};
export type AvisoPedido=EventoPedido&{lida:boolean};
export type Resultado={eventos:EventoPedido[];resolvidos:string[];pronto:boolean;novos:number|null};
export const LIMITE_AVISOS:number;
export function criarDetectorPedidos(deps?:{agora?:()=>number;exibirValores?:boolean}):{atualizar:(filas:EstadoFilas)=>Resultado;limpar:()=>void};
export function atualizarAvisos(anteriores:AvisoPedido[],resultado:Resultado,destinos:Destinatarios):AvisoPedido[];
