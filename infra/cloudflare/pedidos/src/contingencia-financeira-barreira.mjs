import {FalhaPedido} from './operacao.mjs';
/** Barreira na MESMA transação de domínio. Não bloqueia o próprio recuperador.
 * O marcador é exclusivo da escrita privilegiada juntamente com cada recibo. */
export async function exigirRazaoRecuperado(tx,t){
 const b='estabelecimentos/'+t+'/financeiroContingenciaControle/';
 const [modo,head,aplicado]=await tx.ler(['infraestrutura/pedidosContingencia',b+'atual',b+'aplicado']);
 if(modo?.ativa!==false)return;
 if(head&&(head.esquema!==2||!Number.isSafeInteger(head.ordem)||head.ordem<1||aplicado?.esquema!==2||head.ordem!==aplicado.ordem||head.ultimoId!==aplicado.ultimoId))throw new FalhaPedido(409,'Atualização financeira em andamento. Tente novamente em instantes.','financeiro_recuperacao_pendente');
 if(!head&&aplicado)throw new FalhaPedido(409,'Dados financeiros indisponíveis.','financeiro_recuperacao_pendente');
}
