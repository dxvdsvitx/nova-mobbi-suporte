// Formatação e paginação locais. Não consultam o servidor nem autorizam leituras.
import {DISPAROS,DISPAROS_FINANCEIROS,DISPAROS_DELIVERY} from './catalogo.model.mjs';
export const LIMITE_SININHO=10;
export const AVISOS_POR_PAGINA=15;
// O filtro usa o código estável do disparo, não o título, nem o tipo de atendimento.
// Delivery de um pedido continua sendo Gestão de pedidos, até existir disparo do módulo Delivery.
export function avisosDaSecao(avisos,secao='todas'){
 if(secao==='todas')return avisos;
 const codigos=new Set(Object.values({...DISPAROS,...DISPAROS_FINANCEIROS,...DISPAROS_DELIVERY}).filter(d=>d.secao===secao).map(d=>d.codigo));
 return avisos.filter(a=>codigos.has(a.codigo));
}
export function paginarAvisos(avisos,pagina=1){
 const totalPaginas=Math.max(1,Math.ceil(avisos.length/AVISOS_POR_PAGINA));
 const atual=Math.min(totalPaginas,Math.max(1,Number.isInteger(pagina)?pagina:1));
 const offset=(atual-1)*AVISOS_POR_PAGINA;
 const itens=avisos.slice(offset,offset+AVISOS_POR_PAGINA);
 return {itens,pagina:atual,totalPaginas,inicio:itens.length?offset+1:0,fim:offset+itens.length};
}
export function formatarDataAviso(data){
 return new Date(data).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
}
// Somente resumo já autorizado da fila. Não copiar endereço, referência livre,
// dados de cliente, observações, comentários de cancelamento ou pagamento.
export function descreverPedidoAviso(p,exibirValores=false){
 const tipo=({local:'Consumo local',retirada:'Retirada',entrega:'Delivery'})[p.atendimento?.tipo];
 const itens=Array.isArray(p.itens)?p.itens:[];
 const nomes=itens.slice(0,2).map(i=>`${i.quantidade}× ${i.nome}`).join(', ');
 const resumo=nomes+(itens.length>2?` +${itens.length-2} ${itens.length===3?'item':'itens'}`:'');
 const valor=exibirValores===true&&Number.isSafeInteger(p.totalCentavos)&&p.totalCentavos>=0?(p.totalCentavos/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'';
 return [tipo,resumo,valor].filter(Boolean).join(' · ')||'Consulte os pedidos para mais detalhes.';
}
