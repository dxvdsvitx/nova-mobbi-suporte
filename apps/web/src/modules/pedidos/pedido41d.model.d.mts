export type EscolhasPedido=Record<string,Record<string,number>>;
export type LinhaIntencao={itemId:string;quantidade:number;variacaoId:string;sabores:string[];selecao:EscolhasPedido};
export type LinhaRascunhoPedido=LinhaIntencao & {chaveLocal:string;nome:string;imagemUrl?:string;variacaoNome:string;resumo:string;unitarioCentavos:number};
export type IntencaoPedido={estabelecimentoId:string;chaveIdempotencia:string;itens:LinhaIntencao[]};
export function montarIntencaoPedido(estabelecimentoId:string,linhas:readonly LinhaIntencao[],chaveIdempotencia:string):IntencaoPedido;
export function somarPreviaPedido(linhas:readonly {unitarioCentavos:number;quantidade:number}[]):number|null;
export function formatarReais(centavos:number|null|undefined):string;
