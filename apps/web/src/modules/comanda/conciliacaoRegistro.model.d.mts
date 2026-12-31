export type StorageTentativa=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export type ResultadoConciliacao={resultado:'encerrada';pedidoId:string}|{resultado:'registrada';pedidoId:string;situacao:'novo'|'confirmado'|'finalizado'|'cancelado';totalCentavos:number;provisorio?:true;caixaSessaoId?:string;numeroPedido?:number};
export function armazenamentoTentativa(local:StorageTentativa|null,sessao:StorageTentativa|null):StorageTentativa|null;
export function comTravaRegistro<T>(locks:LockManager|undefined,key:string,fn:()=>Promise<T>):Promise<T>;
export function interpretarConciliacao(resposta:Response,uid:string,chave:string):Promise<ResultadoConciliacao>;
export function conciliarMarcador(o:{storage:StorageTentativa|null;key:string;enviar:(chave:string,hash:string)=>Promise<ResultadoConciliacao>;limparRascunho:()=>void}):Promise<ResultadoConciliacao>;
