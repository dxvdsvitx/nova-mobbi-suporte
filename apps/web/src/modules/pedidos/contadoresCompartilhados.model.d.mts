import type {Contadores3F} from './contadoresFila.model.mjs';
export type AssinarContadores=(fn:(r:Contadores3F|null)=>void)=>()=>void;
export function criarContadoresCompartilhados(observar:AssinarContadores,autorizado?:()=>boolean):{assinar:AssinarContadores;limpar:()=>void};
