import type {ReactNode} from 'react';
import {Button} from '@mobbi/ui';
import {PedidoDetalhes} from '../pedidos/PedidoDetalhes';
import type {ResumoFilaPedido} from '../pedidos/pedidosFila.model.mjs';
export function DetalhesRecebimento({pedido,fuso,onClose,onCobrar,rotuloAcao,simulado=false,extra}:{pedido:ResumoFilaPedido&{financeiroDataMs:number|null};fuso:string;onClose:()=>void;onCobrar?:()=>void;rotuloAcao:string;simulado?:boolean;extra?:ReactNode}){
 return <PedidoDetalhes key={pedido.id} pedido={pedido} simulado={simulado} fuso={fuso} financeiroDataMs={pedido.financeiroDataMs} onClose={onClose} extra={extra} acoes={onCobrar&&<Button onClick={onCobrar}>{rotuloAcao==='Confirmar'?'✓ Confirmar':rotuloAcao}</Button>}/>;
}
