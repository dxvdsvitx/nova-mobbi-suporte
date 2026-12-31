import type {SimulacaoRecebimentos,OpcoesCarPersistidas} from './simulacao-recebimentos.mjs';
export function carregarCarLocal(chamar:(entrada:object)=>Promise<any>,integrado?:boolean):Promise<{opcoes:OpcoesCarPersistidas;registros:any[];pedidos:any[]}>;
export function projetarCarLocal(registros:any[],opcoes:OpcoesCarPersistidas,pedidos?:any[]):Pick<SimulacaoRecebimentos,'listar'|'resumo'|'clientes'|'lancamentos'|'historico'>;
export function criarExecutorCarLocal(o:{storage:Storage;chave:string;chamar:(entrada:object)=>Promise<any>;gerarId:()=>string}):{pendente:()=>boolean;executar:(entrada:object)=>Promise<{id:string;revisao:number;estado:string}>;recuperar:()=>Promise<unknown>};
