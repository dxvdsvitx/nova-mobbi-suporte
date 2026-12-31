import type {ConsultaLoja,DadosLoja} from './configuracoes.service';
export function prepararDadosLojaDireta(tenant:string,uid:string,p:Omit<DadosLoja,'revisaoOrigem'>,ant:unknown,agora:number):DadosLoja&{esquema:number;estabelecimentoId:string;atualizadoPorUid:string;atualizadoEm:number};
export function projetarDadosLojaDireta(tenant:string,oficial:unknown,d:unknown,podeEditar:boolean,fallback?:{nome:unknown}):ConsultaLoja;
