import type {EnderecoLoja} from '../configuracoes/configuracoes.model.mjs';
import type {Bairro,ConfigFrete} from './delivery.model.mjs';
export type OrigemMapa={lat:number;lon:number;label:string};
export type ProgressoMapa={fase:"consulta";tentativa:number;totalTentativas:number;servidor:string;local?:boolean}|{fase:"validacao"|"calculo";processados:number;total:number;encontrados:number;nomes:string[]};
export function localizarLoja(endereco:string,fetcher?:typeof fetch,signal?:AbortSignal):Promise<OrigemMapa[]>;
export function pesquisarBairrosOsm(config:ConfigFrete,origem:OrigemMapa,bairros:Bairro[],fetcher?:typeof fetch,opcoes?:{signal?:AbortSignal;progresso?:(p:ProgressoMapa)=>void}):Promise<Bairro[]>;
export function distanciaGeografica(a:OrigemMapa,b:OrigemMapa):number;
export function selecionarOrigemEndereco(endereco:EnderecoLoja,dados:unknown):OrigemMapa|null;
export function localizarEnderecoLoja(endereco:EnderecoLoja,fetcher?:typeof fetch,signal?:AbortSignal):Promise<OrigemMapa|null>;
export function consultaBairrosOsm(config:ConfigFrete,origem:OrigemMapa):string;

export function catalogoMunicipio(endereco:EnderecoLoja|null|undefined):{municipio:{codigo:string;nome:string;uf:string}}|null;
export function bairroAmbiguoCatalogo(endereco:EnderecoLoja|null|undefined,nome:string):boolean;
export function pesquisarBairrosCatalogo(config:ConfigFrete,origem:OrigemMapa,bairros:Bairro[],endereco:EnderecoLoja|null|undefined,opcoes?:{signal?:AbortSignal;progresso?:(p:ProgressoMapa)=>void}):Promise<Bairro[]>;
