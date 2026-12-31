type Dados=Record<string,any>;
export function consultarCarDireto(p:{tenant:string,entrada:Dados,ler:(c:string,i:string)=>Promise<Dados|null>,listar:(c:string,cursor:string,limite:number)=>Promise<{id:string,dados:Dados}[]>,estado:()=>Promise<{ativa:boolean,config:number,versao:number,ordem:number,carRev:number}>,permissoes:string[],hoje:string}):Promise<Dados>;
