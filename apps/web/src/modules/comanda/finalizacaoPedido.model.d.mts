export type AtendimentoPedido='local'|'retirada'|'entrega';
export type MomentoPagamento='antes'|'depois';
export type MetodoPagamento=''|'dinheiro'|'debito_presencial'|'credito_presencial'|'credito_online'|'pix_online';
import type {FretePedido} from '../delivery/frete-pedido.model.mjs';
export type FinalizacaoRascunho={
  frete?:FretePedido;
  atendimento:AtendimentoPedido;nomeCliente:string;telefone:string;cep:string;endereco:string;numero:string;bairro:string;cidade:string;uf:string;complementoEndereco:string;referencia:string;
  previsao:string;observacoesCozinha:string;observacoesEntrega:string;momento:MomentoPagamento;
  metodo1:MetodoPagamento;dividido:boolean;metodo2:MetodoPagamento;primeiraParte:string;recebido1:string;recebido2:string;
};
export type ParcelaFinalizacao={metodo:string;valorCentavos:number;recebidoCentavos?:number|null;trocoCentavos:number};
export type CalculoFinalizacao={erros:string[];parcelas:ParcelaFinalizacao[];trocoCentavos:number;integracaoPendente:boolean};
export const TIPOS_ATENDIMENTO:ReadonlyArray<AtendimentoPedido>;
export const MOMENTOS_PAGAMENTO:ReadonlyArray<MomentoPagamento>;
export const METODOS_PAGAMENTO:ReadonlyArray<Exclude<MetodoPagamento,''>>;
export const METODOS_ONLINE:ReadonlyArray<'credito_online'|'pix_online'>;
export function rascunhoFinalizacaoInicial():FinalizacaoRascunho;
export function interpretarReais(valor:string):number|null;
export function calcularPagamentoFinalizacao(dados:FinalizacaoRascunho,totalCentavos:number|null):CalculoFinalizacao;
export function validarFinalizacaoPedido(dados:FinalizacaoRascunho,totalCentavos:number|null):{valido:boolean;erros:string[];pagamento:CalculoFinalizacao};

export function validarAtendimentoFinalizacao(dados:FinalizacaoRascunho):{valido:boolean;erros:string[]};
export function validarPagamentoFinalizacao(dados:FinalizacaoRascunho,totalCentavos:number|null):{valido:boolean;erros:string[];pagamento:CalculoFinalizacao};

export function soDigitos(valor:unknown,limite?:number):string;
export function mascaraCep(valor:unknown):string;
export function mascaraTelefone(valor:unknown):string;
export function mascaraHorario(valor:unknown):string;
export function horarioValido(valor:string):boolean;
