/** Domínios que dependem das mesmas operações financeiras ou de pedidos.
 * Conservador para escritas; navegação e filtros não invalidam outros domínios. */
export function dominiosAfetadosWeb(dominios){
 const afetaCar=dominios.some(d=>['cem','pagar','cadastros','visao-geral','car'].includes(d));
 const todos=new Set(dominios);
 if(dominios.some(d=>['car','cem','pagar','cadastros'].includes(d)))for(const d of ['cadastros','pagar','pagar-detalhe','pagar-versao','cem','conciliacao'])todos.add(d);
 if(dominios.some(d=>['cem','pagar','cadastros','conciliacao'].includes(d)))todos.add('visao-geral');
 if(afetaCar){todos.add('car');todos.add('visao-geral');todos.add('delivery-entregas');}
 return [...todos];
}
