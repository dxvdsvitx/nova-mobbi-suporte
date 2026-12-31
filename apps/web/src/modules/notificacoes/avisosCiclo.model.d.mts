import type {EventoPedido} from './eventosPedidos.model.mjs';
export function criarEventosCiclo():{limpar:()=>void;receber:(e:EventoPedido)=>void;publicar:(pronto:boolean,contagem:number|null,ultimoNumero:number|null)=>EventoPedido[]};
