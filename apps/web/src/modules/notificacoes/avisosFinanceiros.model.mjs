import {DISPAROS_FINANCEIROS} from './catalogo.model.mjs';
import {vinculoPendencia} from './cicloVida.model.mjs';
import {dataPedidoMs} from '../pedidos/pedidosFila.model.mjs';
export const JANELA_FINANCEIRA=16;
export const CONSULTAS_FINANCEIRAS=Object.freeze({recebimento_pendente:Object.freeze({situacao:'finalizado',pagamento:'a_confirmar'}),estorno_pendente:Object.freeze({situacao:'cancelado',pagamento:'confirmado'})});
const idValido=id=>typeof id==='string'&&/^fin-(recebimento_pendente|estorno_pendente)-p_[a-f0-9]{48}$/.test(id);
// A existência da projeção terminal pendente é a própria fonte do aviso. Não há segunda fila nem gravação de aviso.
export function avisoFinanceiro(tenant,id,d,tipo){
 const c=CONSULTAS_FINANCEIRAS[tipo],data=dataPedidoMs(d?.atualizadoEm);
 if(!c||!/^p_[a-f0-9]{48}$/.test(id)||d?.estabelecimentoId!==tenant||d.esquemaProjecao!==1||d.situacao!==c.situacao||d.pagamento?.situacao!==c.pagamento||!Number.isSafeInteger(d.numeroPedido)||d.numeroPedido<1||typeof d.caixaSessaoId!=='string'||!Number.isFinite(data))return null;
 const chave=`fin-${tipo}-${id}`;
 return {id:chave,pedidoId:id,tipo,codigo:DISPAROS_FINANCEIROS[tipo].codigo,data,referencia:`Pedido nº ${String(d.numeroPedido).padStart(3,'0')}`,descricao:tipo==='recebimento_pendente'?'Pagamento aguardando confirmação. Consulte Financeiro.':'Estorno aguardando registro. Consulte Financeiro.',cicloVida:vinculoPendencia('financeiro',chave)};
}
export function mesclarLeiturasFinanceiras(anteriores,novas,visiveis){const permitidas=new Set(visiveis.filter(idValido));const ids=[...new Set([...anteriores.filter(idValido),...novas.filter(id=>permitidas.has(id))])];return [...ids.filter(id=>!permitidas.has(id)),...ids.filter(id=>permitidas.has(id))].slice(-200);}
