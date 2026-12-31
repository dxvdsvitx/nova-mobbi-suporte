import {alterarCacheWeb} from '../../services/cache-sessao';
import {contingenciaIntegradaHabilitada,contingenciaIntegradaSDK} from './contingencia-integrada.service';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {endpointPedidos} from './pedidos.service';
import {comandoPedidos,TIPOS_PEDIDOS} from './pedidos-comandos.service';
import type {ResumoFilaPedido} from './pedidosFila.model.mjs';
import type {AcaoPreviaPedido,CancelamentoPrevia} from './pedidosUx.model.mjs';
const pedidosFundacaoAtiva=()=>import.meta.env.VITE_MOBBI_PEDIDOS_FUNDACAO_ATIVA==='1';
export function transicoes3CDAtivas(tenant:string){return (import.meta.env.DEV||import.meta.env.VITE_MOBBI_DELIVERY_ATIVO==='1')&&import.meta.env.VITE_MOBBI_PEDIDOS_TRANSICOES_3CD_ATIVAS==='1'&&((import.meta.env.VITE_MOBBI_PEDIDOS_CRIACAO_ATIVA==='0'&&import.meta.env.VITE_MOBBI_NUMERACAO_CAIXA_ATIVA==='0')||(import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO==='1'&&import.meta.env.VITE_MOBBI_PEDIDOS_CRIACAO_ATIVA==='1'&&import.meta.env.VITE_MOBBI_NUMERACAO_CAIXA_ATIVA==='1'))&&tenant===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT&&Boolean(endpointPedidos());}
export async function operarPedido3CD(tenant:string,uid:string,p:ResumoFilaPedido,acao:AcaoPreviaPedido,cancelamento?:CancelamentoPrevia){
 if(!transicoes3CDAtivas(tenant))throw Error('Operação ainda não habilitada.');
 const auth=getAuth(getWebFirebaseApp()),u=auth.currentUser;
 if(!u||u.uid!==uid)throw Error('Sessão alterada.');
 if(pedidosFundacaoAtiva())return alterarCacheWeb(['visao-geral'],async()=>{
  const r=await comandoPedidos(tenant,TIPOS_PEDIDOS.TRANSICAO,{pedidoId:p.id,versao:p.versao,acao,...(acao==='cancelar'?{motivo:cancelamento?.motivo,comentario:cancelamento?.comentario}:{})});
  return Number(r.versao)===p.versao+1;
 });
 if(contingenciaIntegradaHabilitada(tenant)){
  const sdk=contingenciaIntegradaSDK(tenant,uid),politica=await sdk.politica();
  if(politica.ativa){if(import.meta.env.VITE_MOBBI_DELIVERY_ATIVO==='1'&&p.atendimento?.tipo==='entrega'&&acao==='finalizar'&&import.meta.env.VITE_MOBBI_DELIVERY_CONTINGENCIA_ATIVA!=='1')throw Error('Finalização desta entrega indisponível no momento.');await alterarCacheWeb(['visao-geral','delivery-entregas'],()=>sdk.operar({estabelecimentoId:tenant,pedidoId:p.id,versao:p.versao,acao,...(acao==='cancelar'?{motivo:cancelamento?.motivo,comentario:cancelamento?.comentario}:{})},politica));return true;}
 }
 const token=await u.getIdToken();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
 const r=await alterarCacheWeb(['visao-geral'],()=>fetch(`${endpointPedidos()}/v2/pedidos/transicao-3cd`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({estabelecimentoId:tenant,pedidoId:p.id,versao:p.versao,acao,...(acao==='cancelar'?{motivo:cancelamento?.motivo,comentario:cancelamento?.comentario}: {})}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)}));
 if(!r.ok)throw Error(r.status===403?'Ação não autorizada para sua conta.':'Operação não confirmada. Consulte a fila antes de tentar novamente.');
 const d=await r.json();if(auth.currentUser?.uid!==uid||d.id!==p.id||!Number.isSafeInteger(d.versao)||d.versao<p.versao+1)throw Error('Operação não confirmada. Consulte a fila.');
 return d.repetida!==true&&d.versao===p.versao+1;
}
