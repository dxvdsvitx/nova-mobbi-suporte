type ContaDemo={readonly value:string;readonly label:string};
export const CONTAS_DEMO:readonly ContaDemo[];
export function opcoesDestinoDemo(metodo:string,contas?:readonly ContaDemo[]):readonly ContaDemo[];
export function resolverDestinoDemo(metodo:string,selecionado:string,contas?:readonly ContaDemo[]):string;
export function destinosDemoValidos(parcelas:unknown,destinos:unknown):boolean;
export function rotuloDestinoDemo(id:string):string|null;
