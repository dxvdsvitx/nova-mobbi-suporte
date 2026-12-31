import {deliveryAtivo,deliveryRequest} from '../delivery/delivery.service';
import type {FretePedido,DadosFreteAvulso} from '../delivery/frete-pedido.model.mjs';
import { useCallback, useEffect, useState } from 'react';
import { Button, Modal, useToast } from '@mobbi/ui';
import { formatarReais } from '../pedidos/pedido41d.model.mjs';
import { useComanda } from './ComandaContext';
import { contingenciaWebHabilitada } from '../pedidos/pedidos.service';
import { FinalizarPedidoModal } from './FinalizarPedidoModal';
import {demoVisual} from '../../services/firebase-auth';
import {RecebimentoModal} from '../financeiro/RecebimentoModal';
import type {ResumoFilaPedido} from '../pedidos/pedidosFila.model.mjs';
import './comanda.css';

/** SVG fornecido para a Mobbi, aplicado como máscara para herdar a cor do tema. */
export function IconeComanda({size=22}:{size?:number}){
  return <span className="mobbi-comanda__symbol" style={{width:size,height:size}} aria-hidden="true"/>;
}

export function ComandaFlutuante(){
  const {uid,estabelecimentoId,linhas,quantidade,total,alterarQuantidade,limpar,registroHabilitado,registroPendente,registrando,registrar,conciliar}=useComanda();
  const toast=useToast();
  // Abrir somente por clique explícito no acionador. Adicionar produtos NUNCA abre o painel.
  const [aberta,setAberta]=useState(false);
  const [pix,setPix]=useState<ResumoFilaPedido|null>(null);
  const [confirmarLimpeza,setConfirmarLimpeza]=useState(false);
  const [revisaoWizard,setRevisaoWizard]=useState(0);
  const [retentativa,setRetentativa]=useState(false);
  const fechar=()=>{setRetentativa(false);setAberta(false);};
    // Ao remover a última unidade, fechar os modais: o próximo item não os reabre.
  useEffect(()=>{if(!quantidade){setAberta(false);setConfirmarLimpeza(false);}},[quantidade]);
  const cotarFrete=useCallback((atendimento:{bairro:string;cidade:string;uf:string},subtotalCentavos:number,avulso?:DadosFreteAvulso)=>deliveryRequest<FretePedido>(estabelecimentoId,uid,{acao:'cotar',atendimento,subtotalCentavos,...(avulso?{avulso}:{})}),[estabelecimentoId,uid]);
  const modalPix=pix&&demoVisual?<RecebimentoModal key={pix.id} pedido={pix} tenant={estabelecimentoId} uid={uid} origem="pedidos" onClose={()=>setPix(null)} onSaved={()=>{setPix(null);toast.success('Pix fictício aprovado. Pedido liberado para preparo.');}}/>:null;
  if(!quantidade&&!registroPendente)return modalPix;
  function ajustar(id:string,qtd:number){try{alterarQuantidade(id,qtd);}catch(e){toast.error(e instanceof Error?e.message:'Não foi possível ajustar a quantidade.');}}
  return <>
    <div className="mobbi-comanda__trigger" role="region" aria-label="Pedido em montagem">
      <span className="mobbi-comanda__trigger-icon" aria-hidden="true"><IconeComanda size={25}/></span>
      <div className="mobbi-comanda__trigger-info">
        <strong>Novo pedido</strong>
        <span>{quantidade} {quantidade===1?'unidade':'unidades'} <span className="mobbi-comanda__trigger-subtotal">· Subtotal</span> <b>{formatarReais(total)}</b></span>
      </div>
      <Button className="mobbi-comanda__trigger-action" aria-label={`Ver novo pedido: ${quantidade} ${quantidade===1?'unidade':'unidades'}, subtotal estimado ${formatarReais(total)}`} onClick={()=>{setRetentativa(false);setAberta(true);}}>{registroPendente?'Conferir pedido':'Ver pedido'}</Button>
    </div>
    <FinalizarPedidoModal open={aberta&&!confirmarLimpeza&&(!registroPendente||retentativa)} key={revisaoWizard} linhas={linhas} cotarFrete={import.meta.env.VITE_MOBBI_DELIVERY_FRETE_PEDIDO_ATIVO==='1'&&deliveryAtivo(estabelecimentoId)?cotarFrete:undefined} total={total} quantidade={quantidade}
      registroHabilitado={registroHabilitado} registroPendente={registroPendente} registrando={registrando}
      onRegistrar={async dados=>{const r=await registrar(dados);fechar();if(demoVisual&&!r.provisorio&&r.situacao==='novo'&&r.caixaSessaoId&&dados.momento==='antes'&&dados.metodo1==='pix_online'&&!dados.dividido){setPix({id:r.pedidoId,caixaSessaoId:r.caixaSessaoId,numeroPedido:r.numeroPedido,situacao:r.situacao,totalCentavos:r.totalCentavos,itens:[],criadoEmMs:null,atualizadoEmMs:null,versao:1,pagamento:'a_confirmar',momentoPagamento:'antes',parcelas:[{metodo:'pix_online',valorCentavos:r.totalCentavos}]});}else toast.success('Pedido registrado com sucesso.');}}
      onClose={fechar} onAddMore={fechar} onAjustar={ajustar}
      onLimpar={()=>setConfirmarLimpeza(true)}/>
    {modalPix}
    <Modal open={aberta&&registroPendente&&!retentativa} title="Conferir registro" busy={registrando} className="mobbi-comanda__confirm-modal" onRequestClose={()=>{if(!registrando)fechar();}}
      footer={<><Button variant="secondary" disabled={registrando} onClick={fechar}>Voltar</Button>{contingenciaWebHabilitada()&&quantidade>0&&<Button variant="secondary" disabled={registrando||!registroHabilitado} onClick={()=>setRetentativa(true)}>Retentar mesmos dados</Button>}<Button loading={registrando} disabled={!registroHabilitado} onClick={async()=>{try{const r=await conciliar();toast.success(r.resultado==='registrada'?'Pedido registrado com sucesso.':'Tentativa encerrada sem registrar pedido.');setRevisaoWizard(v=>v+1);fechar();}catch(e){toast.error(e instanceof Error?e.message:'Conferência não confirmada.');}}}>{contingenciaWebHabilitada()?'Conferir tentativa':'Conferir e encerrar tentativa'}</Button></>}>
      <div className="mobbi-comanda__confirm-body"><p>O resultado do registro anterior ainda não foi confirmado. Se o pedido existir, será confirmado e o rascunho local será limpo.</p><p>{contingenciaWebHabilitada()?'Se ainda não houver confirmação, os dados serão preservados ou a tentativa será encerrada com segurança. Você pode retentar com os mesmos dados, sem alterar os itens.':'Se não existir, a tentativa será encerrada no servidor para impedir uma gravação atrasada. Os itens locais serão preservados. Nenhum pedido existente será cancelado.'}</p></div>
    </Modal>
    <Modal open={confirmarLimpeza} title="Limpar pedido?" className="mobbi-comanda__confirm-modal" onRequestClose={()=>setConfirmarLimpeza(false)}
      footer={<><Button variant="secondary" onClick={()=>setConfirmarLimpeza(false)}>Cancelar</Button><Button variant="danger" onClick={()=>{try{limpar();setConfirmarLimpeza(false);setAberta(false);}catch(e){toast.error(e instanceof Error?e.message:'Não foi possível limpar o pedido.');}}}>Limpar pedido</Button></>}>
      <div className="mobbi-comanda__confirm-body">
        <p>Remover {quantidade} {quantidade===1?'unidade':'unidades'} deste pedido em preparação?</p>
        <p>Os itens serão retirados apenas deste rascunho. Pedidos já registrados não serão alterados.</p>
      </div>
    </Modal>
  </>;
}
