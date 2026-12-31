type Dados=Record<string,any>;
export function consultarPedidosCarDireto(p:{tenant:string,entrada:Dados,ler:(c:string,i:string)=>Promise<Dados|null>,listarPedidos:(tipo:string,caixa:Dados)=>Promise<{id:string,dados:Dados}[]>,estado:()=>Promise<Dados>}):Promise<Dados>;
