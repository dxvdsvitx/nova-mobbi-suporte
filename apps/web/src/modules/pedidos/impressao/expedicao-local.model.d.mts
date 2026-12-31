import type {ResumoFilaPedido} from '../pedidosFila.model.mjs';
export type ExpedicaoLocal={pedidoId:string;situacao:string;caixaSessaoId:string;numeroPedido:number;versao:number;revisaoFinanceira:number;nomeEstabelecimento:string;atendimento:{tipo:string;nomeCliente?:string;telefone?:string;cep?:string;endereco?:string;numero?:string;bairro?:string;cidade?:string;uf?:string;complementoEndereco?:string;observacoesEntrega?:string;previsao?:string;referencia?:string};pagamento:{parcelas:{trocoPrevistoCentavos?:number}[]}};
export function projetarExpedicaoLocal(p:{tenant:string;pedido:ResumoFilaPedido;registro:unknown;projecao:unknown;caixa:unknown;loja:unknown;nomeEstabelecimento?:string}):ExpedicaoLocal;

export function lerExpedicaoApoio(p:{tenant:string;pedido:ResumoFilaPedido;expedicao:unknown;projecao:unknown;caixa:unknown;loja:unknown;nomeEstabelecimento?:string}):ExpedicaoLocal;
