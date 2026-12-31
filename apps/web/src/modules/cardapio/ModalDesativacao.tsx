import { useEffect, useState } from 'react';
import { Button, InlineNotice, Modal, ValidationSummary } from '@mobbi/ui';
import { consultarFusoCardapio } from './cardapio.service';
import type { DuracaoDesativacao } from './cardapio.model.mjs';

type Props={open:boolean;nome:string;estabelecimentoId:string;quantidade?:number;
  onCancel:()=>void;onConfirm:(modo:DuracaoDesativacao,fuso:string)=>Promise<void>};
/** Modal único aprovado, reutilizado no item principal e nos menus internos. */
export function ModalDesativacao({open,nome,estabelecimentoId,quantidade=1,onCancel,onConfirm}:Props){
  const [modo,setModo]=useState<DuracaoDesativacao>('manual');
  const [fuso,setFuso]=useState<string|null>(null);
  const [buscando,setBuscando]=useState(false);
  const [salvando,setSalvando]=useState(false);
  const [erro,setErro]=useState('');
  useEffect(()=>{
    if(!open)return;
    let ativo=true;
    setModo('manual');setFuso(null);setErro('');setBuscando(true);
    void consultarFusoCardapio(estabelecimentoId).then(z=>{if(ativo)setFuso(z);})
      .catch(()=>{if(ativo)setFuso(null);}).finally(()=>{if(ativo)setBuscando(false);});
    return ()=>{ativo=false;};
  },[open,estabelecimentoId]);
  async function confirmar(){
    if(salvando||(modo==='hoje'&&!fuso))return;
    setSalvando(true);setErro('');
    try{await onConfirm(modo,fuso||'');}
    catch(e){setErro(e instanceof Error?e.message:'Não foi possível desativar.');}
    finally{setSalvando(false);}
  }
  return <Modal open={open} title={quantidade===1?'Desativar item':'Desativar itens'} onRequestClose={onCancel} busy={salvando}
    footer={<><Button variant="secondary" disabled={salvando} onClick={onCancel}>Cancelar</Button>
      <Button disabled={salvando||(modo==='hoje'&&!fuso)} loading={salvando} loadingLabel="Salvando..." onClick={()=>void confirmar()}>Confirmar desativação</Button></>}>
    {erro&&<ValidationSummary>{erro}</ValidationSummary>}
    <div className="web-card__disable-dialog">
      <p className="web-card__disable-description">{quantidade>1?`${quantidade} ocorrências selecionadas`:<strong>{nome}</strong>} · Escolha por quanto tempo ficará indisponível.</p>
      <label className="web-card__disable-option"><input type="radio" name="desativacao-duracao" checked={modo==='hoje'}
        disabled={!fuso||buscando} onChange={()=>setModo('hoje')}/><span><strong>Somente hoje</strong><small>Retorna automaticamente amanhã, no horário local do estabelecimento.</small></span></label>
      <label className="web-card__disable-option"><input type="radio" name="desativacao-duracao" checked={modo==='manual'}
        onChange={()=>setModo('manual')}/><span><strong>Até reativação manual</strong><small>Permanece indisponível até alguém reativar.</small></span></label>
      {!fuso&&!buscando&&<InlineNotice>Para usar “Somente hoje”, solicite a conferência do fuso horário do estabelecimento e salve o cadastro do estabelecimento. A opção manual continua disponível.</InlineNotice>}
    </div>
  </Modal>;
}
