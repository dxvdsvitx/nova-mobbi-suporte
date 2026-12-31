export type SituacaoFilaPedido='novo'|'confirmado'|'finalizado'|'cancelado';
export type TipoEventoPedido='novo'|'finalizado';
export type ParcelaRepasse={metodo:string;formaId:string;formaNome?:string;contaId:string;contaNome?:string;brutoCentavos:number;taxaCentavos:number;liquidoCentavos:number;previstaEm:string;estado:'aguardando'|'liquidada'|'cancelada'|'devolvida';valorLiquidadoCentavos?:number;taxaEfetivaCentavos?:number;valorDevolvidoCentavos?:number;liquidadaEm?:string|null};
export type ResumoFilaPedido={id:string;frete?:import('../delivery/frete-pedido.model.mjs').FretePedido;repasses?:{revisao:number;parcelas:ParcelaRepasse[]};inconsistente?:boolean;pagamentoVerificado?:boolean;financeiroIndisponivel?:boolean;estadoConciliacao?:'pendente';estimativa?:{totalPrevistoCentavos:number;subtotaisPrevistosCentavos:number[];momentoPagamento:'antes'|'depois'|null;parcelasPrevistas:{metodo:string;valorCentavos:number}[]};caixaSessaoId?:string;numeroPedido?:number;situacao:SituacaoFilaPedido;totalCentavos?:number;itens:{nome:string;quantidade:number;subtotalCentavos?:number;variacao:string|null;escolhas:{nome:string;quantidade:number}[]}[];criadoEmMs:number|null;atualizadoEmMs:number|null;versao:number;pagamento?:string;revisaoFinanceira?:number;destinosDemo?:string[];atendimento?:{tipo:'local'|'retirada'|'entrega';referencia:string;previsao:string;bairro:string;observacoesCozinha:string}|null;momentoPagamento?:'antes'|'depois'|null;parcelas?:{metodo:string;valorCentavos:number}[];motivoCancelamento?:string;comentarioCancelamento?:string;nomeClientePrevia?:string;canceladoPorPrevia?:'atendimento'|'cozinha'};
export type EventoFilaPedido={tipo:TipoEventoPedido;id:string};
export const PEDIDOS_FILA_PAGINA:number;
export const PEDIDOS_FILA_SITUACOES:readonly SituacaoFilaPedido[];
export function dataPedidoMs(valor:unknown):number|null;
export function normalizarResumoPedido(id:string,origem:unknown,semValores?:boolean):ResumoFilaPedido|null;
export function decidirAlertasFila(p:{inicial?:boolean;anteriorMaisRecente?:number|null;alteracoes?:{tipo:string;pedido:ResumoFilaPedido}[];situacao?:SituacaoFilaPedido}):EventoFilaPedido[];
export function maiorDataFila(lista:ResumoFilaPedido[],situacao:SituacaoFilaPedido):number|null;
export function formatoValorPedido(cent:number|undefined):string;
export function rotuloPedidoFila(p:ResumoFilaPedido):string;

export function pillFinanceiraPedido(p:Pick<ResumoFilaPedido,'situacao'|'pagamento'|'pagamentoVerificado'|'financeiroIndisponivel'|'estadoConciliacao'|'revisaoFinanceira'|'momentoPagamento'|'parcelas'>|null,semValores?:boolean):{rotulo:string;tom:'warning'|'success'|'neutral'}|null;
