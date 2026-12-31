export type Pendencia={estabelecimentoId:string;pedidoId:string;path:string;codigo?:string};
export type ProgressoLote={conciliados:number;divergentes:number};
export const TAMANHO_PAGINA_PENDENCIAS:number;
export const LIMITE_EXECUCAO:number;
export function identificarPendencia(path:string,d:unknown,estado?:'pendente'|'divergente'):Pendencia;
export function agruparPendencias(linhas:Pendencia[]):{estabelecimentoId:string;quantidade:number}[];
export function executarLotePendencias(op:{listar:()=>Promise<Pendencia[]>;processar:(p:Pendencia)=>Promise<{pedidoId:string;situacao:'conciliado'|'divergente'}>;progresso?:(p:ProgressoLote)=>void;interromper?:()=>boolean;limite?:number}):Promise<ProgressoLote&{estado:'pausado'|'concluido'}>;
