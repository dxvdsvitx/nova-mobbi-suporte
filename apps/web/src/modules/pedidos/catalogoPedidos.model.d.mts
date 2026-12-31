export function coletarPaginaCategoria<T extends {nomeBusca:string}, C>(
  lerLote:(cursor:C|undefined,limite:number)=>Promise<Array<{valor:T;cursor:C}>>,
  termo:string, cursor?:C, tamanho?:number, maxLotes?:number
):Promise<{itens:T[];proximo?:C}>;
