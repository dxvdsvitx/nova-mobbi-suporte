import type {ControleCaixa,SessaoCaixa,TentativaCaixa} from './caixa.model.mjs';
import type {CaixaUxEstado} from './caixa-ux.model.mjs';
export type ParCaixa={controle:ControleCaixa|null;sessao:SessaoCaixa|null};
export function pilotoCaixaHabilitado(config:{dev:boolean;ativo?:string;criacao?:string;integracao?:string;numeracao?:string;tenant?:string;uid?:string},tenant:string,uid:string,papel:string):boolean;
export function conferirParCaixa(controle:ControleCaixa|null,sessao:SessaoCaixa|null):ParCaixa;
export function tentativaCaixaReal(par:ParCaixa,acao:'abrir'|'fechar',gerarId:()=>string):TentativaCaixa;
export function apresentarCaixaReal(par:ParCaixa,uid:string,nome:string):CaixaUxEstado;
