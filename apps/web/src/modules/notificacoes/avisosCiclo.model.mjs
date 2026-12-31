// Coordena streams de aviso e resumo autoritativo, sem temporizador.
// O total do resumo equivale ao último ticket nesta etapa (caixa não fecha).
export function criarEventosCiclo(){
 let pendente=null,novo=null,finalizado=null;
 return {
  limpar(){pendente=null;novo=null;finalizado=null;},
  receber(e){if(e.tipo==='novo'){if(!pendente||e.numeroPedido>=pendente.numeroPedido)pendente=e;}else if(e.tipo==='finalizado')finalizado=e;},
  publicar(pronto,contagem,ultimoNumero){
   if(!pronto||contagem===null)return [];
   if(pendente&&Number.isSafeInteger(ultimoNumero)&&ultimoNumero>=pendente.numeroPedido){
    if(contagem>0)novo=pendente;
    pendente=null; // zero confirmado e ticket já incluído: não emitir aviso atrasado
   }
   return [novo,finalizado].filter(Boolean);
  }
 };
}
