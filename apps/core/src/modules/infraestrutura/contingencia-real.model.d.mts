export type ControleReal = {ativa:boolean;versao:number;tipo:'inicializacao'|'ativacao'|'encerramento';motivo:string;atorUid:string;eventoId:string;atualizadoEm:{toMillis():number}};
export const CAMINHO_CONTINGENCIA:string;
export const ROTA_ALTERNATIVA_HOMOLOGADA:false;
export const LIMITE_HISTORICO_REAL:number;
export function validarControleReal(d:unknown):d is ControleReal;
export function planejarControleReal(atual:ControleReal|null,dados:{versaoEsperada:number;ativa:boolean;motivo:string;atorUid:string;eventoId:string},permitirAtivacao?:boolean):Omit<ControleReal,'atualizadoEm'>;

export const HISTORICO_POR_PAGINA:5;
export type PaginaHistoricoReal={registros:ControleReal[];proximo:number|null};
export function validarCursorHistorico(antesDe?:number):void;
export function paginarHistoricoReal(registros:ControleReal[],antesDe?:number):PaginaHistoricoReal;
