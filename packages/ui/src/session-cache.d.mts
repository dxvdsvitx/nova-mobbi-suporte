export type EstadoCache={escopo:string|null;geracao:number};
export type MetricasCache={dominio:string;hits:number;consultas:number;unidas:number;erros:number;ms:number;invalidacoes:number;mediaMs:number};
export function criarCacheSessao(opcoes?:{agora?:()=>number;maxEntradas?:number;maxBytes?:number}):{
 definirEscopo:(escopo:string|null)=>void;limpar:()=>void;invalidar:(...dominios:string[])=>void;
 consultar:<T>(dominio:string,chave:unknown,carregar:()=>Promise<T>,opcoes?:{ttl?:number;forcar?:boolean;permitido?:boolean})=>Promise<T>;
 alterar:<T>(dominios:string[],operar:()=>Promise<T>)=>Promise<T>;
 anterior:<T>(dominio:string,chave:unknown,contar?:boolean)=>T|undefined;guardar:<T>(dominio:string,chave:unknown,valor:T,ttl:number)=>void;
 estado:()=>EstadoCache;valido:(s:EstadoCache)=>boolean;metricas:()=>MetricasCache[];zerarMetricas:()=>void;
};
