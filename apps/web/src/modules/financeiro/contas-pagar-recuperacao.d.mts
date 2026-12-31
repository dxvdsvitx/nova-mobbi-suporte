import type {AcaoCadastro} from './cadastros.service';
export type CorpoPagar=Record<string,unknown>&{acao:string;operacaoId:string;origem:string};
export type EnvioPagar={tipo:'pagar';chave:string;corpo:CorpoPagar}|{tipo:'cadastro';chave:string;corpo:AcaoCadastro};
export function chaveFilaPagar(sessao:string,tenant:string,uid:string):string;
export function lerFilaPagar(storage:Storage,k:string):EnvioPagar|null;
export function reservarFilaPagar(storage:Storage,k:string,envio:EnvioPagar):EnvioPagar;
export function concluirFilaPagar(storage:Storage,k:string,envio:EnvioPagar):void;
export function rejeicaoDefinitivaPagar(e:unknown):boolean;
