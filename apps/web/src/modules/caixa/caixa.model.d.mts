import type {Timestamp,FieldValue} from 'firebase/firestore';
export type SituacaoCaixa='aberto'|'fechado';
export type TentativaCaixa={sessaoId:string;versaoEsperada:number};
export type ControleCaixa={sessaoId:string;situacao:SituacaoCaixa;versao:number;atualizadoEm:Timestamp};
export type SessaoCaixa={estabelecimentoId:string;sessaoId:string;versaoAbertura:number;situacao:SituacaoCaixa;abertoEm:Timestamp;abertoPorUid:string;fechadoEm:Timestamp|null;fechadoPorUid:string|null;ultimoNumeroPedido:number;ultimoPedidoId?:string};
export type ComprovanteCaixa={sessaoId:string;situacao:SituacaoCaixa;versao:number;repetido:boolean};
export class FalhaCaixa extends Error {codigo:string;constructor(codigo:string,mensagem:string);}
export function validarContextoCaixa(tenant:string,uid:string):void;
export function validarTentativaCaixa(a:TentativaCaixa):void;
export function caminhosCaixa(tenant:string,sessaoId?:string):{controle:string;colecao:string;sessao?:string};
export function validarControleCaixa(d:unknown):ControleCaixa|null;
export function validarSessaoCaixa(d:unknown,tenant:string,id:string):SessaoCaixa;
type Entrada={tenant:string;uid:string;tentativa:TentativaCaixa;controle:ControleCaixa|null;sessao:SessaoCaixa|null;agora:FieldValue};
type Plano=ComprovanteCaixa&{controle?:Omit<ControleCaixa,'atualizadoEm'>&{atualizadoEm:FieldValue};sessao?:Omit<SessaoCaixa,'abertoEm'|'fechadoEm'>&{abertoEm:Timestamp|FieldValue;fechadoEm:Timestamp|FieldValue|null}};
export function planejarAberturaCaixa(a:Entrada):Plano;
export function planejarFechamentoCaixa(a:Entrada):Plano;
