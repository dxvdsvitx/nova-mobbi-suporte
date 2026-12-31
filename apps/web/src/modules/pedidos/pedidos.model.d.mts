/** Modelo 4.1B: contrato puro. NÃO é uma autorização de acesso à API. */
export type SituacaoPedido = 'novo' | 'confirmado' | 'finalizado' | 'cancelado';
export type SituacaoPagamentoPedido = 'nao_informado' | 'a_confirmar' | 'confirmado' | 'estornado';
export type AcaoPedido = 'consultar' | 'criar' | 'confirmar' | 'finalizar' | 'cancelar';
export type EscolhaSnapshot = {id:string;nome:string};
export type LinhaPedidoSnapshot = {itemId:string;nome:string;quantidade:number;unitarioCentavos:number;subtotalCentavos:number;escolhas:EscolhaSnapshot[]};
export type PedidoPersistido = {
  esquema:1; estabelecimentoId:string; situacao:SituacaoPedido; origem:'atendimento';
  moeda:'BRL'; criadoPorUid:string; versao:number; chaveIdempotencia:string;
  totalCentavos:number; itens:LinhaPedidoSnapshot[];
  pagamento:{situacao:SituacaoPagamentoPedido};
  criadoEm?:unknown; atualizadoEm?:unknown;
};
export type ContextoAcessoPedido = {
  autenticacao:{uid:string;email:string};
  vinculo:{uid:string;email:string;ativo:boolean;estabelecimentoId:string;papel:'responsavel'|'colaborador';funcao?:string};
  estabelecimento:{situacao:string;plano:string};
  plano:{estabelecimentoId:string;plano:string};
};
export const PEDIDOS_ESQUEMA:1;
export const PEDIDOS_SITUACOES:readonly SituacaoPedido[];
export const PEDIDOS_PAGAMENTOS:readonly SituacaoPagamentoPedido[];
export const PEDIDOS_ACOES:readonly AcaoPedido[];
export const PEDIDOS_MAX_LINHAS:number;
export const PEDIDOS_MAX_QTD_LINHA:number;
export const PEDIDOS_MAX_TOTAL_CENTAVOS:number;
export function idPedidosValido(valor:unknown):boolean;
export function caminhoColecaoPedidos(estabelecimentoId:string):string;
export function caminhoDocumentoPedido(estabelecimentoId:string,pedidoId:string):string;
export function caminhoEventoPedido(estabelecimentoId:string,pedidoId:string,eventoId:string):string;
export const CONTEXTO_CANCELAMENTO_ENTREGA:'cancelamento-entrega';
export function proximaSituacaoPedido(situacao:string,acao:string,contexto?:string|null):SituacaoPedido|null;
export function situacaoPedidoTerminal(situacao:string):boolean;
export function avaliarPermissaoPedido(contexto:ContextoAcessoPedido|null,estabelecimentoId:string,acao:AcaoPedido):{permitido:boolean;motivo:string|null};
export function validarEstruturaPedido(registro:unknown):string[];

export type EventoPedido = {atorUid:string;versao:number;anterior:SituacaoPedido;proxima:SituacaoPedido;acao:'confirmar'|'finalizar'|'cancelar';motivo?:string;criadoEm?:unknown};
export function validarEventoPedido(evento:unknown):string[];
