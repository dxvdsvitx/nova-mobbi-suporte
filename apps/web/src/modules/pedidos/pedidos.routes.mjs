/** Etapa 4.1A: navegação de Pedidos. Não consulta nem cria pedidos. */
export const PEDIDOS_HOME = '/web/pedidos.html';
export const PEDIDOS_ABAS = Object.freeze([
  {key:'novos',situacao:'novo',label:'Novos',href:PEDIDOS_HOME},
  {key:'confirmados',situacao:'confirmado',label:'Em execução',href:'/web/pedidos/confirmados.html'},
  {key:'finalizados',situacao:'finalizado',label:'Finalizados',href:'/web/pedidos/finalizados.html'},
  {key:'cancelados',situacao:'cancelado',label:'Cancelados',href:'/web/pedidos/cancelados.html'}
]);
/** Somente rotas explícitas; desconhecidas mantêm o tratamento 404 do Web. */
export function resolverRotaPedidosWeb(path) {
  return PEDIDOS_ABAS.find(aba=>aba.href===path)?.key ?? null;
}
