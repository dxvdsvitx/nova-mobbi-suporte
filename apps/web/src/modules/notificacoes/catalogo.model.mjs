// Catálogo executável: um ID estável por disparo; não contém dados de clientes.
// Categorias de ciclo de vida: condicional | por-caixa | persistente.
export const CATEGORIAS=Object.freeze({condicional:'condicional',porCaixa:'por-caixa',persistente:'persistente'});
export const DISPAROS=Object.freeze({
 novo:Object.freeze({secao:'pedidos',categoria:'condicional',natureza:'por-ciclo',identidade:'caixaSessaoId',encerramento:'caixa-fechado',encerraPor:Object.freeze(['aceite','cancelamento']),cienciaEncerra:false,codigo:'MOB-NOT-0001',titulo:'Novo pedido',destino:'aceite',aba:'novo',som:'novo',resolverEm:Object.freeze(['confirmado','finalizado','cancelado'])}),
 finalizado:Object.freeze({secao:'pedidos',categoria:'por-caixa',natureza:'por-ciclo',identidade:'caixaSessaoId',encerramento:'caixa-fechado',encerraPor:Object.freeze(['fechamento-caixa']),cienciaEncerra:false,codigo:'MOB-NOT-0002',titulo:'Pedido finalizado',destino:'atendimento',aba:'finalizado',som:'finalizado'}),
 cancelado:Object.freeze({secao:'pedidos',categoria:'por-caixa',natureza:'por-ciclo',identidade:'caixaSessaoId',encerramento:'caixa-fechado',encerraPor:Object.freeze(['fechamento-caixa']),cienciaEncerra:false,codigo:'MOB-NOT-0003',titulo:'Pedido cancelado',destino:'atendimento',aba:'cancelado',som:null,destinoPorAutor:Object.freeze({atendimento:'cozinha',cozinha:'atendimento'})}),
 confirmado:Object.freeze({secao:'pedidos',categoria:'condicional',natureza:'por-ciclo',identidade:'caixaSessaoId',encerramento:'caixa-fechado',encerraPor:Object.freeze(['ciencia','finalizacao','cancelamento']),cienciaEncerra:true,codigo:'MOB-NOT-0004',titulo:'Pedido aceito',destino:'aceite',aba:'confirmado',som:null}),
});
export const DISPAROS_DELIVERY=Object.freeze({
 nova_corrida:Object.freeze({secao:'delivery',categoria:'condicional',natureza:'por-evento',identidade:'corridaId',encerramento:'corrida-aceita',encerraPor:Object.freeze(['aceite','cancelamento']),cienciaEncerra:false,codigo:'MOB-NOT-0007',titulo:'Nova corrida',som:'nova_corrida'}),
 corrida_sem_aceite:Object.freeze({secao:'delivery',categoria:'condicional',natureza:'por-evento',identidade:'corridaId',encerramento:'corrida-aceita',encerraPor:Object.freeze(['aceite','cancelamento']),cienciaEncerra:false,codigo:'MOB-NOT-0010',titulo:'Corrida sem aceite',som:null}),
 corrida_atrasada:Object.freeze({secao:'delivery',categoria:'condicional',natureza:'por-evento',identidade:'corridaId',encerramento:'corrida-encerrada',encerraPor:Object.freeze(['resolucao']),cienciaEncerra:false,codigo:'MOB-NOT-0008',titulo:'Corrida atrasada',som:null}),
 corrida_devolvida:Object.freeze({secao:'delivery',categoria:'condicional',natureza:'por-evento',identidade:'corridaId',encerramento:'corrida-aceita',encerraPor:Object.freeze(['aceite','cancelamento']),cienciaEncerra:false,codigo:'MOB-NOT-0009',titulo:'Corrida devolvida',som:null})
});
export const DISPAROS_FINANCEIROS=Object.freeze({
 recebimento_pendente:Object.freeze({secao:'financeiro',categoria:'persistente',natureza:'persistente',identidade:'pendenciaId',encerramento:'pendencia-resolvida',encerraPor:Object.freeze(['resolucao']),cienciaEncerra:false,agrupado:false,codigo:'MOB-NOT-0005',titulo:'Recebimento pendente',som:null,destino:Object.freeze({rota:'contas-a-receber',filtro:'pendentes'})}),
 estorno_pendente:Object.freeze({secao:'financeiro',categoria:'persistente',natureza:'persistente',identidade:'pendenciaId',encerramento:'pendencia-resolvida',encerraPor:Object.freeze(['resolucao']),cienciaEncerra:false,agrupado:false,codigo:'MOB-NOT-0006',titulo:'Estorno pendente',som:null,destino:Object.freeze({rota:'contas-a-receber',filtro:'estornos'})}),
 recebimento_vencido:Object.freeze({secao:'financeiro',categoria:'persistente',natureza:'persistente',identidade:'pendenciaId',encerramento:'pendencia-resolvida',encerraPor:Object.freeze(['resolucao']),cienciaEncerra:false,agrupado:true,codigo:'MOB-NOT-0011',titulo:'Recebimento vencido',som:null,destino:Object.freeze({rota:'contas-a-receber',filtro:'vencido'})}),
 pagamento_vencido:Object.freeze({secao:'financeiro',categoria:'persistente',natureza:'persistente',identidade:'pendenciaId',encerramento:'pendencia-resolvida',encerraPor:Object.freeze(['resolucao']),cienciaEncerra:false,agrupado:true,codigo:'MOB-NOT-0012',titulo:'Pagamento vencido',som:null,destino:Object.freeze({rota:'contas-a-pagar',filtro:'vencido'})}),
 divergencia_financeira:Object.freeze({secao:'financeiro',categoria:'persistente',natureza:'persistente',identidade:'pendenciaId',encerramento:'pendencia-resolvida',encerraPor:Object.freeze(['resolucao']),cienciaEncerra:false,agrupado:true,codigo:'MOB-NOT-0013',titulo:'Divergência financeira',som:null,destino:Object.freeze({rota:'conciliacao-financeira',filtro:'estornos'})})
});
// Tipos financeiros com fonte viva hoje (os agrupados entram na Etapa 2).
export const TIPOS_FINANCEIROS_ATIVOS=Object.freeze(['recebimento_pendente','estorno_pendente']);
export const TIPOS_FINANCEIROS_AGRUPADOS=Object.freeze(['recebimento_vencido','pagamento_vencido','divergencia_financeira']);
// Seções de apresentação. Só o catálogo de disparos define a seção de um aviso real.
export const SECOES_NOTIFICACOES=Object.freeze([
 Object.freeze({id:'todas',rotulo:'Todas as seções'}),
 Object.freeze({id:'pedidos',rotulo:'Gestão de pedidos'}),
 Object.freeze({id:'financeiro',rotulo:'Financeiro'}),
 Object.freeze({id:'delivery',rotulo:'Delivery'}),
 Object.freeze({id:'estoque',rotulo:'Estoque'})
]);
export function disparoDoTipo(tipo){
 if(typeof tipo!=='string')return null;
 if(Object.hasOwn(DISPAROS,tipo))return DISPAROS[tipo];
 if(Object.hasOwn(DISPAROS_FINANCEIROS,tipo))return DISPAROS_FINANCEIROS[tipo];
 if(Object.hasOwn(DISPAROS_DELIVERY,tipo))return DISPAROS_DELIVERY[tipo];
 return null;
}
export function categoriaDoTipo(tipo){
 return disparoDoTipo(tipo)?.categoria??null;
}
export function destinatariosPedidos(papel,concessoes){
 return {aceite:papel==='responsavel'||(concessoes?.consultar===true&&concessoes?.aceitar===true),atendimento:papel==='responsavel'||(concessoes?.consultar===true&&concessoes?.valores===true)};
}