export type DadosFreteAvulso={valorCentavos:number;tempoMin:number;tempoMax:number};
export type FreteAvulso=DadosFreteAvulso&{tipo:'avulso';revisao:number;revisaoOrigem:number;distanciaKm:null;autorUid:string};
export type FretePedido=DadosFreteAvulso&{bairroId:string;revisao:number;distanciaKm:number}|FreteAvulso;
export function dadosFreteAvulsoValidos(f:unknown):f is DadosFreteAvulso;
export function freteAvulso(f:unknown):f is FreteAvulso;
export function fretePedidoValido(f:unknown):f is FretePedido;
export function mesmoFrete(a:unknown,b:unknown):boolean;
