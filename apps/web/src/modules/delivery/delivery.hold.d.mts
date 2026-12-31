export const DURACAO_ACEITE_MS:1400;
export type PressaoAceite={iniciar(chave:string,concluir:()=>void):boolean;cancelar(chave?:string):boolean;ativa():boolean};
export function criarPressaoAceite(agendar?:(fn:()=>void,ms:number)=>number,limpar?:(id:number)=>void):PressaoAceite;
export type ProgressoAceite={iniciar(atualizar:(percentual:number)=>void):void;parar():void};
export function criarProgressoAceite(agendar?:(fn:(tempo:number)=>void)=>number,limpar?:(id:number)=>void,agora?:()=>number):ProgressoAceite;
