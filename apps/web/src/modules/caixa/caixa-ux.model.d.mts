export type CaixaUxSessao={id:string;abertoEm:number;abertoPor:string;fechadoEm:number|null;fechadoPor:string|null};
export type CaixaUxEstado={atual:CaixaUxSessao|null;historico:CaixaUxSessao[];proximoId:number};
export function criarSimulacaoCaixa():CaixaUxEstado;
export function simularOperacaoCaixa(estado:CaixaUxEstado,acao:'abrir'|'fechar',agora:number):CaixaUxEstado;
