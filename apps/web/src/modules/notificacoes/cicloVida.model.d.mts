export type VinculoCiclo={natureza:'por-ciclo';caixaSessaoId:string|null};
export type VinculoPorCaixa={natureza:'por-caixa';caixaSessaoId:string};
export type VinculoCondicional={natureza:'condicional';secao:string;condicaoId:string;cienciaEncerra:boolean};
export type VinculoPendencia={natureza:'persistente';secao:string;pendenciaId:string};
export type VinculoNotificacao=VinculoCiclo|VinculoPorCaixa|VinculoCondicional|VinculoPendencia;
export type CategoriaVinculo='condicional'|'por-caixa'|'persistente';
export type EventoEncerramento=
 |{tipo:'caixa-fechado';estabelecimentoId:string;caixaSessaoId:string}
 |{tipo:'pendencia-resolvida';estabelecimentoId:string;secao:string;pendenciaId:string}
 |{tipo:'condicao-encerrada';estabelecimentoId:string;secao:string;condicaoId:string}
 |{tipo:'ciencia';estabelecimentoId:string;secao:string;condicaoId:string};
export function vinculoCicloPedido(caixaSessaoId?:string|null):VinculoCiclo;
export function vinculoPorCaixa(caixaSessaoId:string):VinculoPorCaixa;
export function vinculoCondicional(secao:string,condicaoId:string,opcoes?:{cienciaEncerra?:boolean}):VinculoCondicional;
export function vinculoPendencia(secao:string,pendenciaId:string):VinculoPendencia;
export function categoriaDoVinculo(vinculo:VinculoNotificacao|null|undefined):CategoriaVinculo|null;
export function encerraAviso(vinculo:VinculoNotificacao|null|undefined,tenant:string,event:EventoEncerramento):boolean;