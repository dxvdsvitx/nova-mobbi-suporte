export function receitaEfetiva(t:string,rid:string,base:Record<string,any>|null,shadow:Record<string,any>|null):Record<string,any>|null;
export function prepararCarDireto(p:Record<string,any>):{id:string,intent:Record<string,any>,head:Record<string,any>,shadow:Record<string,any>,resultado:{id:string,revisao:number,estado:string,repetida:boolean}};
export function repetirCarDireto(d:Record<string,any>,entrada:Record<string,any>,uid:string,email:string,t:string):{id:string,revisao:number,estado:string,repetida:boolean};
