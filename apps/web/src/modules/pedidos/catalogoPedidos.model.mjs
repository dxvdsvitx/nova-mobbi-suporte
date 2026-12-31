/**
 * Seleciona uma página de catálogo a partir de lotes LIMITADOS e ordenados pelo
 * Firestore (ID do documento), sem varreduras ilimitadas nem suposições de índice
 * composto. O cursor é SEMPRE o último documento examinado, evitando saltos.
 * O leitor é injetado para testar paginação/custos sem Firebase real.
 */
export async function coletarPaginaCategoria(lerLote, termo, cursor, tamanho=15, maxLotes=3){
  if(!Number.isInteger(tamanho)||tamanho<1||tamanho>30||!Number.isInteger(maxLotes)||maxLotes<1||maxLotes>3)
    throw new Error('Limite de consulta inválido.');
  let ultimo=cursor;
  let haMais=false;
  const itens=[];
  for(let rodada=0;rodada<maxLotes;rodada++){
    const docs=await lerLote(ultimo,tamanho+1);
    if(!Array.isArray(docs)||docs.length>tamanho+1)throw new Error('Página do catálogo inválida.');
    const lidos=docs.slice(0,tamanho);
    haMais=docs.length>tamanho;
    for(let i=0;i<lidos.length;i++){
      const registro=lidos[i];
      if(!registro||!registro.valor||registro.cursor===undefined)throw new Error('Item do catálogo inválido.');
      ultimo=registro.cursor;
      if(!termo||typeof registro.valor.nomeBusca==='string'&&registro.valor.nomeBusca.startsWith(termo)){
        itens.push(registro.valor);
        if(itens.length===tamanho)
          return {itens:itens.sort((a,b)=>a.nomeBusca.localeCompare(b.nomeBusca,'pt-BR')),
            proximo:(i<lidos.length-1||haMais)?ultimo:undefined};
      }
    }
    if(!haMais)break;
  }
  return {itens:itens.sort((a,b)=>a.nomeBusca.localeCompare(b.nomeBusca,'pt-BR')),
    proximo:haMais?ultimo:undefined};
}
