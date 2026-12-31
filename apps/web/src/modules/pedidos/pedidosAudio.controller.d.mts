import type {ModoSomPedido, TipoSomPedido} from './pedidosSom.model.mjs';
export type OrigemSomPedido='teste'|'real';
export type DependenciasAudioPedidos={
  criarAudio?:(arquivo:string)=>HTMLAudioElement;
  agendar?:(acao:()=>void,ms:number)=>ReturnType<typeof setTimeout>;
  cancelar?:(id:ReturnType<typeof setTimeout>)=>void;
  aoEstado?:(tipo:TipoSomPedido,ativo:boolean)=>void;
  aoErro?:(tipo:TipoSomPedido,causa:unknown,origem:OrigemSomPedido)=>void;
};
export declare function criarControladorAudioPedidos(opcoes?:DependenciasAudioPedidos):{
  tocar:(tipo:TipoSomPedido,modo:ModoSomPedido,origem?:OrigemSomPedido)=>Promise<boolean>;
  parar:(tipo?:TipoSomPedido)=>void;
  estaAtivo:(tipo?:TipoSomPedido,origem?:OrigemSomPedido)=>boolean;
  destruir:()=>void;
};
