import {PEDIDOS_FILA_PAGINA} from './pedidosFila.model.mjs';
/** Pesquisa apenas resumos já carregados, sem novas leituras ou dados pessoais. */
function texto(valor){return String(valor??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();}
export function filtrarPedidosFila(pedidos,busca='',tipo='todos'){
  const termo=texto(busca);
  const numero= /^#?\s*\d+$/.test(termo)?Number(termo.replace('#','').trim()):null;
  return pedidos.filter(p=>{
    if(tipo!=='todos'&&p.atendimento?.tipo!==tipo)return false;
    if(!termo)return true;
    if(numero!==null&&p.numeroPedido===numero)return true;
    if(termo.startsWith('#'))return p.numeroPedido===undefined&&texto(p.id.slice(-8))===termo.slice(1).trim();
    return [p.nomeClientePrevia,p.atendimento?.referencia,p.atendimento?.bairro,p.numeroPedido===undefined?p.id.slice(-8):''].some(v=>texto(v).includes(termo));
  });
}

/** Prévia completa; real usa página confirmada ou resumo autoritativo.
 * Nunca converter falha/ausência de consulta em zero. */
export function contadorAbaPedidos(situacao,ativa,previa,habilitada,fila,contagens){
  if(previa){const n=previa.filter(p=>p.situacao===situacao).length;return {texto:String(n),descricao:`${n} pedidos na prévia, sem filtros`};}
  if(!habilitada||fila.erro)return {texto:'—',descricao:'Total ainda não confirmado'};
  if(situacao!==ativa||fila.carregando){
    const n=contagens?.[situacao];
    if(!Number.isInteger(n)||n<0||n>PEDIDOS_FILA_PAGINA+1)return {texto:'—',descricao:'Total ainda não confirmado'};
    return n>PEDIDOS_FILA_PAGINA?{texto:`${PEDIDOS_FILA_PAGINA}+`,descricao:`Mais de ${PEDIDOS_FILA_PAGINA} pedidos na última consulta; total não apurado`}:{texto:String(n),descricao:`${n} pedidos na última consulta ao servidor, sem filtros`};
  }
  if(Number.isSafeInteger(fila.totalConfirmado)&&fila.totalConfirmado>=0)return {texto:String(fila.totalConfirmado),descricao:`${fila.totalConfirmado} pedidos confirmados no servidor, sem filtros`};
  if(Object.hasOwn(fila,'totalConfirmado'))return {texto:'—',descricao:'Total ainda não confirmado'};
  if(fila.mais||fila.pedidos.length>PEDIDOS_FILA_PAGINA)return {texto:'—',descricao:`Mais de ${PEDIDOS_FILA_PAGINA} pedidos; total ainda não confirmado`};
  const n=fila.pedidos.length;return {texto:String(n),descricao:`${n} pedidos na fila confirmada, sem filtros`};
}
