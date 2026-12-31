import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Modal, TextAreaField, TextField } from '@mobbi/ui';
import {demoVisual} from '../../services/firebase-auth';
import type { LinhaRascunhoPedido } from '../pedidos/pedido41d.model.mjs';
import { consultarViaCep } from './consultaCep.service';
import { formatarReais } from '../pedidos/pedido41d.model.mjs';
import {
  calcularPagamentoFinalizacao, rascunhoFinalizacaoInicial,
  validarAtendimentoFinalizacao, validarPagamentoFinalizacao, validarFinalizacaoPedido,
  mascaraCep, mascaraTelefone, mascaraHorario, soDigitos, interpretarReais,
  type FinalizacaoRascunho, type MetodoPagamento, type AtendimentoPedido, type MomentoPagamento,
} from './finalizacaoPedido.model.mjs';

import {DeliveryErro} from '../delivery/delivery.service';
import {estadoFreteCep} from './freteCep.model.mjs';
import {fretePedidoValido,freteAvulso,dadosFreteAvulsoValidos,type DadosFreteAvulso,type FretePedido} from '../delivery/frete-pedido.model.mjs';

type Props={cotarFrete?:(a:{bairro:string;cidade:string;uf:string},subtotal:number,avulso?:DadosFreteAvulso)=>Promise<FretePedido>;open:boolean;linhas:LinhaRascunhoPedido[];total:number|null;quantidade:number;
  registroHabilitado:boolean;registroPendente:boolean;registrando:boolean;onRegistrar:(dados:FinalizacaoRascunho)=>Promise<void>;
  onClose:()=>void;onAddMore:()=>void;onAjustar:(id:string,quantidade:number)=>void;onLimpar:()=>void};
type Etapa=0|1|2|3|4;
type CanalPagamento='local'|'online'|null;
type CanalSegundo='local'|'online'|null;
type Icone='pedido'|'loja'|'retirada'|'entrega'|'antecipado'|'depois'|'dinheiro'|'debito'|'credito'|'pix'|'online'|'dividir'|'check';

function IconeOpcao({nome}: {nome:Icone}){
  const comum={width:23,height:23,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.75,strokeLinecap:'round' as const,strokeLinejoin:'round' as const,'aria-hidden':true as const};
  const desenho:Record<Icone,ReactNode>={
    pedido:<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3h6M9 9h6M9 13h6M9 17h3"/></>,
    loja:<><path d="M3 10 5 4h14l2 6v2a3 3 0 0 1-5 2 3 3 0 0 1-4 0 3 3 0 0 1-4 0 3 3 0 0 1-5-2v-2ZM5 15v6h14v-6M10 21v-5h4v5"/></>,
    retirada:<><path d="M4.5 9h15l-1.2 11H5.7L4.5 9Z"/><path d="M9 9V7a3 3 0 0 1 6 0v2"/><path d="M9 13v1.5M15 13v1.5"/></>,
    entrega:<><path d="M2 6h12v12H2zM14 10h4l4 4v4h-8V10Z"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="19" r="2"/><path d="M16 13h4"/></>,
    antecipado:<><rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M7 3h10M7 15h4"/></>,
    depois:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 3"/></>,
    dinheiro:<><rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M5 8h2M17 16h2"/></>,
    debito:<><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h5"/></>,
    credito:<><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h5M17 14v4m-2-2h4"/></>,
    pix:<><path d="m12 2 4 4-4 4-4-4 4-4ZM6 8l4 4-4 4-4-4 4-4Zm12 0 4 4-4 4-4-4 4-4Zm-6 6 4 4-4 4-4-4 4-4Z"/></>,
    online:<><rect x="2" y="4" width="20" height="15" rx="2"/><path d="M2 9h20M7 14h6m4-1 2 2-2 2M8 22h8"/></>,
    dividir:<><circle cx="7" cy="12" r="4"/><circle cx="17" cy="12" r="4"/><path d="M12 4v16"/></>,
    check:<><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
  };
  return <svg {...comum}>{desenho[nome]}</svg>;
}

function IconeLixeira(){return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4.5 7h15M9 7V4.5h6V7M7 7l.7 12.3a1.6 1.6 0 0 0 1.6 1.5h5.4a1.6 1.6 0 0 0 1.6-1.5L17 7M10 11v6M14 11v6"/></svg>;}

function Opcao({selecionada,icone,titulo,detalhe,etiqueta,onClick}: {
  selecionada:boolean;icone:Icone;titulo:string;detalhe?:string;etiqueta?:string;onClick:()=>void;
}){
  return <button type="button" className={`mobbi-finalizacao__card${selecionada?' is-active':''}`} aria-pressed={selecionada} onClick={onClick}>
    <span className="mobbi-finalizacao__card-icone"><IconeOpcao nome={icone}/></span>
    <span className="mobbi-finalizacao__card-info"><strong>{titulo}</strong>{detalhe&&<small>{detalhe}</small>}{etiqueta&&<em>{etiqueta}</em>}</span>
    <span className="mobbi-finalizacao__card-marca" aria-hidden="true">{selecionada?'✓':''}</span>
  </button>;
}
/** Cada observação é independente e permanece recolhida quando vazia. */
function ObservacaoExpansivel({titulo,valor,onChange,maxLength,placeholder}:{
  titulo:string;valor:string;onChange:(valor:string)=>void;maxLength:number;placeholder:string;
}){
  const [expandida,setExpandida]=useState(()=>Boolean(valor.trim()));
  return <details className="mobbi-finalizacao__observacao" open={expandida} onToggle={e=>setExpandida(e.currentTarget.open)}>
    <summary><span className="mobbi-finalizacao__observacao-chevron" aria-hidden="true"/><strong>{titulo}</strong>{valor.trim()&&<span className="mobbi-finalizacao__observacao-preenchida">Preenchida</span>}</summary>
    <div className="mobbi-finalizacao__observacao-corpo"><TextAreaField label={titulo} value={valor} rows={3} maxLength={maxLength} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/></div>
  </details>;
}
const meios:{valor:Exclude<MetodoPagamento,''>;titulo:string;detalhe:string;icone:Icone;etiqueta?:string}[]=[
  {valor:'dinheiro',titulo:'Dinheiro',detalhe:'Pagamento em espécie',icone:'dinheiro'},
  {valor:'debito_presencial',titulo:'Débito',detalhe:'Maquininha presencial',icone:'debito'},
  {valor:'credito_presencial',titulo:'Crédito',detalhe:'Maquininha presencial',icone:'credito'},
  {valor:'pix_online',titulo:'Pix online',detalhe:'Cobrança digital',icone:'pix',etiqueta:demoVisual?'DEMO':'Integração futura'},
  {valor:'credito_online',titulo:'Crédito online',detalhe:'Pagamento por link',icone:'online',etiqueta:'Integração futura'},
];
const rotuloMetodo=(metodo:string)=>meios.find(m=>m.valor===metodo)?.titulo||'A definir';
const rotuloAtendimento:Record<AtendimentoPedido,string>={local:'Consumo no local',retirada:'Retirada',entrega:'Entrega / Delivery'};

/** V101: fluxo em etapas inspirado na organização do checkout Mobbi-site, mas com UI administrativa.
 * V118: delega o registro ao provider, somente quando habilitado. Nenhuma cobrança.
 */
export function FinalizarPedidoModal({open,linhas,total:subtotal,quantidade,cotarFrete,onClose,onAddMore,onAjustar,onLimpar,registroHabilitado,registroPendente,registrando,onRegistrar}:Props){
  const [dados,setDados]=useState<FinalizacaoRascunho>(rascunhoFinalizacaoInicial);
  const [cotando,setCotando]=useState(false);
  const chaveConsulta=JSON.stringify([dados.atendimento,dados.cep,dados.bairro.trim(),dados.cidade.trim(),dados.uf.trim().toUpperCase(),subtotal]);
  const [consulta,setConsulta]=useState<{chave:string;estado:'consultando'|'cadastrado'|'ausente'|'erro';mensagem?:string}|null>(null);
  const [avulso,setAvulso]=useState({valor:'',min:'25',max:'40'});
  const consultaAtual=consulta?.chave===chaveConsulta?consulta:null;
  const [enderecoManual,setEnderecoManual]=useState(false);
  const avulsoAtivo=enderecoManual&&consultaAtual?.estado==='ausente';
  const chaveCotacao=JSON.stringify([chaveConsulta,avulsoAtivo?avulso:null]);
  const atualCotacao=useRef(chaveCotacao);atualCotacao.current=chaveCotacao;
  const [chaveConfirmada,setChaveConfirmada]=useState('');
  const frete=dados.atendimento==='entrega'&&chaveConfirmada===chaveCotacao?dados.frete:undefined;
  const total=subtotal===null?null:subtotal+(frete?.valorCentavos??0);
  const conteudoRef=useRef<HTMLDivElement>(null);
  const [etapa,setEtapa]=useState<Etapa>(0);
  // Recolhimento visual apenas no mobile; seleção de canal de pagamento em qualquer tela.
  const [atendimentoEscolhido,setAtendimentoEscolhido]=useState(false);
  const [momentoEscolhido,setMomentoEscolhido]=useState(false);
  const [metodoEscolhido,setMetodoEscolhido]=useState(false);
  const [segundoMetodoEscolhido,setSegundoMetodoEscolhido]=useState(false);
  // V113: mesmos canais e validação, sem recolher os cards no desktop.
  const [canalPagamento,setCanalPagamento]=useState<CanalPagamento>(null);
  const [canalSegundo,setCanalSegundo]=useState<CanalSegundo>(null);
  const [cepStatus,setCepStatus]=useState('');
  const [consultandoCep,setConsultandoCep]=useState(false);
  const [enderecoLiberado,setEnderecoLiberado]=useState(false);
  const [cepFalhou,setCepFalhou]=useState(false);
  const [tentativaConsulta,setTentativaConsulta]=useState(0);
  const regiaoCompleta=!!dados.bairro.trim()&&!!dados.cidade.trim()&&/^[A-Z]{2}$/i.test(dados.uf.trim());
  const fluxoCep=estadoFreteCep({habilitado:!!cotarFrete,cepResolvido:enderecoLiberado,cepFalhou,manual:enderecoManual,regiaoCompleta,estadoConsulta:consultaAtual?.estado});
  const cacheCep=useRef(new Map<string,{logradouro:string;bairro:string;cidade:string;uf:string}>());
  const [erros,setErros]=useState<string[]>([]);
  const pagamento=useMemo(()=>calcularPagamentoFinalizacao(dados,total),[dados,total]);
  useEffect(()=>{if(open){setEtapa(0);setChaveConfirmada('');setErros([]);setCepStatus('');setEnderecoLiberado(false);setEnderecoManual(false);setAvulso({valor:'',min:'25',max:'40'});setConsulta(null);setCepFalhou(false);
    setAtendimentoEscolhido(false);setMomentoEscolhido(false);setMetodoEscolhido(false);setSegundoMetodoEscolhido(false);
    setCanalPagamento(null);setCanalSegundo(null);
  }},[open]);
  // Busca após completar oito dígitos (máscara 00000-000), com debounce/abort de consultas antigas.
  // Localização pública não libera o endereço automaticamente; a cotação decide.
  useEffect(()=>{
    if(!open||etapa!==1||dados.atendimento!=='entrega'||enderecoManual||soDigitos(dados.cep,20).length!==8){setCepStatus(enderecoManual?'Preenchimento manual. Confira todos os dados.':'');setConsultandoCep(false);return;}
    const cep=soDigitos(dados.cep,8);
    const aplicar=(v:{logradouro:string;bairro:string;cidade:string;uf:string})=>{
      setDados(atual=>soDigitos(atual.cep,8)===cep?{...atual,endereco:atual.endereco||v.logradouro,bairro:v.bairro,cidade:v.cidade,uf:v.uf}:atual);
      setEnderecoLiberado(true);setCepFalhou(false);setConsultandoCep(false);setCepStatus(cotarFrete?'CEP localizado.':'CEP localizado. Confira o endereço e informe o número.');
    };
    const salvo=cacheCep.current.get(cep);
    if(salvo){aplicar(salvo);return;}
    let ativo=true;const ctrl=new AbortController();
    setConsultandoCep(true);setCepFalhou(false);setCepStatus('Consultando CEP…');
    const tempo=window.setTimeout(()=>{
      void consultarViaCep(cep,ctrl.signal).then(v=>{if(!ativo)return;cacheCep.current.set(cep,v);if(cacheCep.current.size>6)cacheCep.current.delete(cacheCep.current.keys().next().value!);aplicar(v);})
      .catch(e=>{if(ativo&&!ctrl.signal.aborted){setCepFalhou(true);setCepStatus(e instanceof Error?e.message:'Consulta indisponível. Preencha manualmente.');}})
      .finally(()=>{if(ativo)setConsultandoCep(false);});
    },450);
    return ()=>{ativo=false;window.clearTimeout(tempo);ctrl.abort();};
  },[open,etapa,dados.cep,dados.atendimento,enderecoManual,cotarFrete]);
  // Consultar somente uma região completa, sem converter falha de rede ou bairro inativo em autorização.
  useEffect(()=>{
    if(!open||etapa!==1||dados.atendimento!=='entrega'||!cotarFrete||!enderecoLiberado||!regiaoCompleta||subtotal===null||subtotal<=0)return;
    let ativo=true;
    setConsulta({chave:chaveConsulta,estado:'consultando'});
    const tempo=window.setTimeout(()=>{
      void cotarFrete({bairro:dados.bairro.trim(),cidade:dados.cidade.trim(),uf:dados.uf.trim().toUpperCase()},subtotal)
        .then(f=>{if(ativo){if(!fretePedidoValido(f)||freteAvulso(f))throw Error('Cotação inválida.');setConsulta({chave:chaveConsulta,estado:'cadastrado'});setAvulso({valor:'',min:'25',max:'40'});}})
        .catch(e=>{if(ativo)setConsulta({chave:chaveConsulta,estado:e instanceof DeliveryErro&&e.codigo==='frete_bairro_nao_cadastrado'?'ausente':'erro',mensagem:e instanceof Error?e.message:'Não foi possível consultar o frete.'});});
    },400);
    return ()=>{ativo=false;window.clearTimeout(tempo);};
  },[open,etapa,cotarFrete,enderecoLiberado,regiaoCompleta,chaveConsulta,dados.atendimento,dados.bairro,dados.cidade,dados.uf,subtotal,tentativaConsulta]);
  // Alterar região ou subtotal invalida o valor, mas não fecha o formulário manual.
  useEffect(()=>{setAvulso({valor:'',min:'25',max:'40'});},[chaveConsulta]);
  function iniciarAvulso(){
    setEnderecoManual(true);setEnderecoLiberado(true);setCepFalhou(false);setCepStatus('Confira ou complete o endereço.');
    setAvulso({valor:'',min:'25',max:'40'});setErros([]);
  }
  function editarAvulso(campo:'valor'|'min'|'max',valor:string){
    setAvulso(a=>({...a,[campo]:valor}));setErros([]);
  }
  // Cada etapa começa no topo; o scroll pertence ao Modal global, não ao formulário.
  useEffect(()=>{if(open){const corpo=conteudoRef.current?.closest('.mb-modal__body');if(corpo)corpo.scrollTop=0;}},[open,etapa]);
  function alterar<K extends keyof FinalizacaoRascunho>(campo:K,valor:FinalizacaoRascunho[K]){
    setDados(atual=>({...atual,[campo]:valor}));setErros([]);
  }
  function alterarCep(entrada:string){
    const cep=mascaraCep(entrada);
    setDados(atual=>({...atual,cep,...(soDigitos(atual.cep,8).length===8&&atual.cep!==cep?{endereco:'',bairro:'',cidade:'',uf:''}:{})}));
    setEnderecoLiberado(false);setEnderecoManual(false);setCepFalhou(false);setCepStatus('');setErros([]);setAvulso({valor:'',min:'25',max:'40'});setConsulta(null);
  }
  function escolherAtendimento(valor:AtendimentoPedido){
    alterar('atendimento',valor);setAtendimentoEscolhido(true);
  }
  function escolherMomento(valor:MomentoPagamento){
    if(momentoEscolhido&&dados.momento===valor)return;
    // Não deixa um meio anterior escondido após mudar a condição de pagamento.
    setDados(atual=>({...atual,momento:valor,metodo1:'',metodo2:'',dividido:false,primeiraParte:'',recebido1:'',recebido2:''}));
    setMomentoEscolhido(true);setCanalPagamento(null);setCanalSegundo(null);
    setMetodoEscolhido(false);setSegundoMetodoEscolhido(false);setErros([]);
  }
  function escolherCanalPagamento(canal:Exclude<CanalPagamento,null>){
    if(canalPagamento===canal)return;
    setCanalPagamento(canal);setMetodoEscolhido(false);setSegundoMetodoEscolhido(false);setCanalSegundo(null);
    // Trocar o canal descarta os meios e valores anteriores.
    setDados(atual=>({...atual,metodo1:'',metodo2:'',dividido:false,primeiraParte:'',recebido1:'',recebido2:''}));setErros([]);
  }
  function mudarMetodo(valor:Exclude<MetodoPagamento,''>){
    if(metodoEscolhido&&dados.metodo1===valor)return;
    // Evita aproveitar valor recebido ou divisão de um método que foi trocado.
    setDados(atual=>({...atual,metodo1:valor,dividido:false,metodo2:'',primeiraParte:'',recebido1:'',recebido2:''}));
    setCanalPagamento(['dinheiro','debito_presencial','credito_presencial'].includes(valor)?'local':'online');
    setMetodoEscolhido(true);setSegundoMetodoEscolhido(false);setCanalSegundo(null);setErros([]);
  }
  function escolherCanalSegundo(canal:Exclude<CanalSegundo,null>){
    if(canalSegundo===canal)return;
    setCanalSegundo(canal);setSegundoMetodoEscolhido(false);
    setDados(atual=>({...atual,metodo2:'',recebido2:''}));setErros([]);
  }
  function escolherSegundoMetodo(valor:Exclude<MetodoPagamento,''>){
    if(segundoMetodoEscolhido&&dados.metodo2===valor)return;
    setDados(atual=>({...atual,metodo2:valor,recebido2:''}));setSegundoMetodoEscolhido(true);setErros([]);
  }
  async function avancar(){
    if(cotando)return;
    if(etapa===0){if(quantidade>0)setEtapa(1);return;}
    if(etapa===1){
      // Só exige confirmação explícita no mobile; não altera o fluxo aprovado no desktop.
      if(window.matchMedia('(max-width: 600px)').matches&&!atendimentoEscolhido){setErros(['Selecione o tipo de atendimento.']);return;}
      if(cotarFrete&&dados.atendimento==='entrega'&&!fluxoCep.mostrarEndereco){setErros(['Confirme um bairro cadastrado pelo CEP ou escolha o preenchimento manual.']);return;}
      const r=validarAtendimentoFinalizacao(dados);setErros(r.erros);if(!r.valido)return;
      if(cotarFrete&&dados.atendimento==='entrega'){
        if(!fluxoCep.podeContinuar){setErros([consultaAtual?.mensagem||'Aguarde a verificação do bairro nos fretes.']);return;}
        if(subtotal===null||subtotal<=0){setErros(['Revise os itens do pedido.']);return;}
        let entradaAvulsa:DadosFreteAvulso|undefined;
        if(avulsoAtivo){
          const valor=interpretarReais(avulso.valor);
          const tentativa={valorCentavos:valor,tempoMin:Number(avulso.min),tempoMax:Number(avulso.max)};
          if(!avulso.valor.trim()||!avulso.min.trim()||!avulso.max.trim()||!dadosFreteAvulsoValidos(tentativa)){setErros(['Informe o valor do frete e um intervalo de previsão válido (em minutos).']);return;}
          entradaAvulsa=tentativa;
        }
        setCotando(true);
        try{
          const cotacao=await cotarFrete({bairro:dados.bairro.trim(),cidade:dados.cidade.trim(),uf:dados.uf.trim().toUpperCase()},subtotal,entradaAvulsa);
          if(!fretePedidoValido(cotacao)||Boolean(entradaAvulsa)!==freteAvulso(cotacao))throw Error('Cotação inválida. Tente novamente.');
          if(atualCotacao.current!==chaveCotacao){setErros(['Endereço ou itens alterados. Calcule novamente.']);return;}
          setDados(d=>({...d,frete:cotacao,...(d.frete?.valorCentavos!==cotacao.valorCentavos?{recebido1:'',recebido2:'',primeiraParte:''}:{})}));setChaveConfirmada(chaveCotacao);
        }catch(e){
          if(atualCotacao.current===chaveCotacao&&e instanceof DeliveryErro&&e.codigo==='frete_bairro_nao_cadastrado')setConsulta({chave:chaveConsulta,estado:'ausente'});
          else if(atualCotacao.current===chaveCotacao&&entradaAvulsa&&e instanceof DeliveryErro&&e.codigo==='frete_alterado'){setAvulso({valor:'',min:'25',max:'40'});setConsulta(null);setTentativaConsulta(n=>n+1);}
          setErros([e instanceof Error?e.message:'Não foi possível consultar o frete.']);return;
        }
        finally{setCotando(false);}
      }else{setDados(d=>({...d,frete:undefined}));setChaveConfirmada('');}
      setEtapa(2);return;
    }
    if(etapa===2){
      if(!momentoEscolhido||(dados.momento==='antes'&&(!canalPagamento||!metodoEscolhido||(dados.dividido&&(!canalSegundo||!segundoMetodoEscolhido))))){
        setErros([!momentoEscolhido?'Escolha o momento do pagamento.':'Confirme as formas de pagamento antes de continuar.']);return;
      }
      if(demoVisual&&dados.momento==='antes'&&dados.dividido&&[dados.metodo1,dados.metodo2].includes('pix_online')){setErros(['No DEMO, use Pix integral, sem divisão.']);return;}const r=validarPagamentoFinalizacao(dados,total);setErros(r.erros);if(r.valido)setEtapa(3);return;
    }
    if(etapa===3){const r=validarFinalizacaoPedido(dados,total);setErros(r.erros);if(r.valido)setEtapa(4);}
  }
  async function confirmarRegistro(){
    if(cotarFrete&&dados.atendimento==='entrega'&&!frete){setEtapa(1);setErros(['Calcule o frete novamente.']);return;}
    const r=validarFinalizacaoPedido(dados,total);
    if(!r.valido){setErros(r.erros);return;}
    setErros([]);
    try{await onRegistrar({...dados,frete});setDados(rascunhoFinalizacaoInicial());}catch(e){setErros([e instanceof Error?e.message:'Registro não confirmado. Tente novamente com os mesmos dados.']);}
  }
  function voltar(){setErros([]);if(etapa===0)onClose();else setEtapa(e=>(e-1) as Etapa);}
  const passos=['Novo pedido','Atendimento','Pagamento','Resumo','Finalizar'];
  const atual=etapa;
  // Mobile: o mesmo estado do wizard alimenta as cinco faixas e indica a próxima etapa.
  const proximaEtapa=etapa<4?passos[etapa+1]:null;
  const etapaTitulo=etapa===0?'Itens do pedido':etapa===1?'Onde o pedido será atendido?':etapa===2?'Como será o pagamento?':etapa===3?'Resumo para finalização':'Finalizar pedido';
  const etapaSub=etapa===0?'Revise os produtos e as quantidades.':etapa===1?'Escolha o atendimento e preencha os dados necessários.':etapa===2?'Escolha quando o pedido será pago.':etapa===3?'Confira os dados da operação.':registroHabilitado?'Confirme o registro do pedido.':'Registro seguro ainda não habilitado.';
  const validacao=etapa>=3?validarFinalizacaoPedido(dados,total):null;
  return <Modal open={open} title="Novo pedido" className="mobbi-finalizacao__modal" onRequestClose={onClose} busy={registrando||cotando}
    footer={<>
      <Button variant="secondary" disabled={registrando||cotando||(etapa===0&&registroPendente)} onClick={etapa===0?onAddMore:voltar}>{etapa===0?'Adicionar itens':'Voltar'}</Button>
      {etapa<4?<Button loading={cotando} loadingLabel="Calculando frete…" onClick={avancar}>Continuar</Button>:
        registroHabilitado?<Button loading={registrando} loadingLabel="Registrando…" disabled={!quantidade} onClick={confirmarRegistro}>Registrar pedido</Button>:
        <Button disabled title="Registro indisponível no momento">Registrar pedido</Button>}
    </>}>
    <div ref={conteudoRef} className="mobbi-finalizacao__body">
      {frete&&etapa===2&&<div className="mobbi-finalizacao__resumo-total"><span><small>Produtos: {formatarReais(subtotal)}</small><small>{freteAvulso(frete)?'Frete avulso':'Frete'}: {frete.valorCentavos===0?'Grátis':formatarReais(frete.valorCentavos)} · {frete.tempoMin}–{frete.tempoMax} min</small><strong>Total com entrega</strong></span><b>{formatarReais(total)}</b></div>}
      {registroPendente&&<div className="mobbi-finalizacao__erros" role="status">Registro sem confirmação. Não crie outro pedido. Retente com os mesmos dados; se recarregou a página, preencha novamente atendimento e pagamento originais. Se não conseguir, solicite conferência ao responsável.</div>}
      <nav className="mobbi-finalizacao__progresso" aria-label="Etapas da finalização">
        {passos.map((nome,i)=><div key={nome} className={`mobbi-finalizacao__passo${i===atual?' is-active':''}${i<atual?' is-done':''}${i===4&&etapa<4?' is-pending':''}`} aria-current={i===atual?'step':undefined}>
          <span className="mobbi-finalizacao__passo-numero">{i<atual?'✓':i+1}</span><span className="mobbi-finalizacao__passo-texto">{nome}</span>
        </div>)}
      </nav>
      <nav className="mobbi-finalizacao__progresso-mobile" aria-label="Progresso da finalização no celular">
        <div className="mobbi-finalizacao__mobile-cabecalho">
          <strong>Etapa {etapa+1} de {passos.length}</strong>
        </div>
        <div className="mobbi-finalizacao__mobile-barra" role="progressbar" aria-label="Progresso do pedido"
          aria-valuemin={1} aria-valuemax={passos.length} aria-valuenow={etapa+1}
          aria-valuetext={`Etapa ${etapa+1} de ${passos.length}: ${passos[etapa]}`}>
          {passos.map((nome,i)=><span key={nome} className={`mobbi-finalizacao__mobile-segmento${i<=etapa?' is-preenchido':''}`} aria-hidden="true"/>)}
        </div>
        <div className="mobbi-finalizacao__mobile-legenda">
          <span className="mobbi-finalizacao__mobile-atual" aria-current="step">
            <span className="mobbi-finalizacao__mobile-numero">{etapa+1}</span>
            <strong>{passos[etapa]}</strong>
          </span>
          <span className="mobbi-finalizacao__mobile-proxima">{proximaEtapa?`Próxima: ${proximaEtapa}`:'Etapa final'}</span>
        </div>
      </nav>
      <div className="mobbi-finalizacao__etapa-cabecalho">
        <div><small>ETAPA {etapa+1} DE 5</small><h3>{etapaTitulo}</h3><p>{etapaSub}</p></div>
      </div>

      {etapa===0&&<div className="mobbi-finalizacao__etapa" data-finalizacao-etapa="pedido">
        <div className="mobbi-comanda__conteudo">
        <div className="mobbi-comanda__status" role="status">
        <div className="mobbi-comanda__status-texto"><strong>Itens selecionados</strong></div>
        <span className="mobbi-comanda__status-count">{quantidade} {quantidade===1?'unidade':'unidades'}</span>
        </div>
        <div className="mobbi-comanda__lista" role="list" aria-label="Itens do novo pedido">
        {linhas.map(l=><div key={l.chaveLocal} className="mobbi-comanda__linha" role="listitem">
        {l.imagemUrl?.startsWith('https://')?<img src={l.imagemUrl} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<div className="mobbi-comanda__sem-foto" aria-hidden="true"><span className="mobbi-comanda__symbol" style={{width:18,height:18}} aria-hidden="true"/></div>}
        <div className="mobbi-comanda__info">
        <strong>{l.nome}</strong>
        {l.variacaoNome&&<small>{l.variacaoNome}</small>}
        {l.resumo&&<small>{l.resumo}</small>}
        <div className="mobbi-comanda__acoes" role="group" aria-label={`Quantidade de ${l.nome}`}>
        <button type="button" onClick={()=>onAjustar(l.chaveLocal,l.quantidade-1)} disabled={registroPendente||l.quantidade<=1} aria-label={`Diminuir ${l.nome}`}>−</button>
        <output aria-label={`${l.quantidade} unidades`}>{l.quantidade}</output>
        <button type="button" onClick={()=>onAjustar(l.chaveLocal,l.quantidade+1)} disabled={registroPendente||l.quantidade>=99} aria-label={`Aumentar ${l.nome}`}>+</button>
        </div>
        </div>
        <div className="mobbi-comanda__direita">
        <strong className="mobbi-comanda__preco">{formatarReais(l.unitarioCentavos*l.quantidade)}</strong>
        <button type="button" className="mobbi-comanda__excluir" disabled={registroPendente} onClick={()=>onAjustar(l.chaveLocal,0)} aria-label={`Remover ${l.nome} do pedido`} title={`Remover ${l.nome}`}><IconeLixeira/></button>
        </div>
        </div>)}
        </div>
        <div className="mobbi-comanda__total">
        <div className="mobbi-comanda__total-texto"><strong>Total estimado</strong></div>
        <strong className="mobbi-comanda__total-valor">{formatarReais(total)}</strong>
        </div>
        <div className="mobbi-comanda__rodape-nota">
        <p className="mobbi-comanda__aviso">{registroHabilitado?'Rascunho local · confira antes de registrar.':'Rascunho local · registro indisponível nesta etapa.'}</p>
        <button type="button" className="mobbi-comanda__limpar" disabled={registroPendente} onClick={onLimpar}>Limpar pedido</button>
        </div>
        </div>
      </div>}

      {etapa===1&&<div className="mobbi-finalizacao__etapa" data-finalizacao-etapa="atendimento">
        <div className={`mobbi-finalizacao__grade mobbi-finalizacao__grade--atendimento${atendimentoEscolhido?' is-mobile-collapsed':' is-mobile-awaiting'}`} role="group" aria-label="Tipo de atendimento">
          <Opcao selecionada={dados.atendimento==='local'} icone="loja" titulo="Consumo no local" detalhe="Salão ou balcão" onClick={()=>escolherAtendimento('local')}/>
          <Opcao selecionada={dados.atendimento==='retirada'} icone="retirada" titulo="Retirada" detalhe="Cliente busca no local" onClick={()=>escolherAtendimento('retirada')}/>
          <Opcao selecionada={dados.atendimento==='entrega'} icone="entrega" titulo="Entrega / Delivery" detalhe="Enviar ao cliente" onClick={()=>escolherAtendimento('entrega')}/>
        </div>
        {atendimentoEscolhido&&<button type="button" className="mobbi-finalizacao__selecionar-outra" onClick={()=>{setAtendimentoEscolhido(false);setErros([]);}}>Selecionar outro atendimento</button>}
        <section className={`mobbi-finalizacao__detalhes${!atendimentoEscolhido?' is-mobile-waiting':''}`} aria-label="Dados do atendimento">
          {dados.atendimento==='local'&&<>
            <div className="mobbi-finalizacao__subtitulo"><strong>Consumo no local</strong><small>A vinculação às mesas será habilitada no módulo Mesas.</small></div>
            <TextField label="Mesa / referência (opcional)" value={dados.referencia} onChange={e=>alterar('referencia',e.target.value)} maxLength={120} placeholder="Ex.: mesa 3, balcão"/>
            <ObservacaoExpansivel titulo="Observações para a cozinha" valor={dados.observacoesCozinha} maxLength={400} onChange={v=>alterar('observacoesCozinha',v)} placeholder="Ex.: sem cebola"/>
          </>}
          {dados.atendimento==='retirada'&&<>
            <div className="mobbi-finalizacao__subtitulo"><strong>Informações da retirada</strong><small>Identifique quem vai buscar o pedido.</small></div>
            <div className="mobbi-finalizacao__campos">
              <TextField required label="Nome para retirada" value={dados.nomeCliente} onChange={e=>alterar('nomeCliente',e.target.value)} maxLength={100} placeholder="Nome do cliente"/>
              <TextField label="Horário previsto (opcional)" value={dados.previsao} onChange={e=>alterar('previsao',mascaraHorario(e.target.value))} maxLength={5} inputMode="numeric" placeholder="--:--"/>
            </div>
            <ObservacaoExpansivel titulo="Observações para a cozinha" valor={dados.observacoesCozinha} maxLength={400} onChange={v=>alterar('observacoesCozinha',v)} placeholder="Ex.: embalagem separada"/>
          </>}
          {dados.atendimento==='entrega'&&<>
            <div className="mobbi-finalizacao__grupo-titulo"><IconeOpcao nome="loja"/><strong>Local de entrega</strong></div>
            <div className="mobbi-finalizacao__cep-primeiro">
              <TextField required label="CEP" value={dados.cep} inputMode="numeric" onChange={e=>alterarCep(e.target.value)} maxLength={9} placeholder="00000-000"/>
              <div className="mobbi-finalizacao__cep-auxiliar">
                <span className="mobbi-finalizacao__cep-status" role="status" aria-live="polite">{consultandoCep?'Consultando CEP…':fluxoCep.cadastrado?(enderecoManual?'Bairro cadastrado nos fretes. Frete automático.':'CEP localizado. Bairro cadastrado nos fretes.'):cotarFrete&&enderecoLiberado&&!enderecoManual&&regiaoCompleta&&!consultaAtual?'Verificando bairro nos fretes…':cepStatus||'Informe o CEP para localizar o endereço.'}</span>
              </div>
            </div>
            {cotarFrete&&consultaAtual?.estado==='consultando'&&<p className="mobbi-finalizacao__cep-status" role="status">Consultando frete do bairro…</p>}
            {cotarFrete&&(fluxoCep.ausente||fluxoCep.semBairro||cepFalhou&&!enderecoManual)&&<div className="mobbi-finalizacao__frete-avulso-aviso" role="status">
              <strong>{fluxoCep.ausente?<>O bairro “{dados.bairro.trim()}” em {dados.cidade}/{dados.uf} não está cadastrado nos fretes.</>:fluxoCep.semBairro?'Este CEP não identifica um bairro cadastrado nos fretes.':'Não foi possível identificar o bairro pelo CEP.'}</strong>
              <span>Preencha o endereço manualmente e defina um frete avulso somente para este pedido, caso o bairro não esteja cadastrado.</span>
              {fluxoCep.oferecerManual&&<button type="button" className="mobbi-finalizacao__cep-manual" onClick={iniciarAvulso}>Preencher endereço manualmente</button>}
            </div>}
            {!cotarFrete&&fluxoCep.oferecerManual&&<button type="button" className="mobbi-finalizacao__cep-manual" onClick={iniciarAvulso}>Preencher endereço manualmente</button>}
            {consultaAtual?.estado==='erro'&&<div className="mobbi-finalizacao__frete-avulso-aviso" role="status"><strong>Não foi possível confirmar o frete.</strong><span>{consultaAtual.mensagem}</span><button type="button" className="mobbi-finalizacao__cep-manual" onClick={()=>{setConsulta(null);setTentativaConsulta(n=>n+1);}}>Tentar novamente</button></div>}
            {fluxoCep.mostrarEndereco&&<>
              <div className="mobbi-finalizacao__grupo-titulo"><IconeOpcao nome="loja"/><strong>Endereço</strong></div>
              <div className="mobbi-finalizacao__campos mobbi-finalizacao__campos--endereco">
                <TextField required label="Endereço (rua / avenida)" value={dados.endereco} maxLength={200} onChange={e=>alterar('endereco',e.target.value)} placeholder="Rua, avenida ou travessa"/>
                <TextField required label="Número" value={dados.numero} maxLength={15} onChange={e=>alterar('numero',e.target.value)} placeholder="Ex.: 120 ou S/N"/>
                <TextField required label="Bairro" readOnly={!!cotarFrete&&!enderecoManual} value={dados.bairro} maxLength={100} onChange={e=>alterar('bairro',e.target.value)} placeholder="Bairro"/>
                <TextField required label="Cidade" readOnly={!!cotarFrete&&!enderecoManual} value={dados.cidade} maxLength={100} onChange={e=>alterar('cidade',e.target.value)} placeholder="Cidade"/>
                <TextField required label="UF" readOnly={!!cotarFrete&&!enderecoManual} value={dados.uf} maxLength={2} onChange={e=>alterar('uf',e.target.value.toUpperCase().replace(/[^A-Z]/g,''))} placeholder="AC"/>
                <TextField label="Complemento / referência (opcional)" value={dados.complementoEndereco} maxLength={120} onChange={e=>alterar('complementoEndereco',e.target.value)} placeholder="Casa, bloco, ponto de referência"/>
              </div>
            {fluxoCep.mostrarAvulso&&<section className="mobbi-finalizacao__frete-avulso">
              <div className="mobbi-finalizacao__grupo-titulo"><IconeOpcao nome="entrega"/><strong>Frete avulso</strong><button type="button" className="mobbi-finalizacao__cep-manual" onClick={()=>{setEnderecoManual(false);setEnderecoLiberado(false);setCepFalhou(false);setConsulta(null);setDados(d=>({...d,endereco:'',bairro:'',cidade:'',uf:''}));setAvulso({valor:'',min:'25',max:'40'});setErros([]);}}>Cancelar frete avulso</button></div>
              <div className="mobbi-finalizacao__campos">
                <TextField required label="Valor do frete (R$)" inputMode="decimal" placeholder="0,00" value={avulso.valor} maxLength={12} onChange={e=>editarAvulso('valor',e.target.value)}/>
                <div className="mobbi-finalizacao__frete-avulso-prazo">
                  <TextField required label="Tempo mínimo (min)" inputMode="numeric" value={avulso.min} maxLength={4} onChange={e=>editarAvulso('min',soDigitos(e.target.value,4))}/>
                  <TextField required label="Tempo máximo (min)" inputMode="numeric" value={avulso.max} maxLength={4} onChange={e=>editarAvulso('max',soDigitos(e.target.value,4))}/>
                </div>
              </div>
              <small>O valor será somado ao total deste pedido, sem alterar os fretes cadastrados.</small>
            </section>}
            <div className="mobbi-finalizacao__grupo-titulo"><IconeOpcao nome="entrega"/><strong>Dados do destinatário</strong></div>
            <div className="mobbi-finalizacao__campos">
              <TextField required label="Nome do destinatário" value={dados.nomeCliente} onChange={e=>alterar('nomeCliente',e.target.value)} maxLength={100} placeholder="Nome de quem vai receber"/>
              <TextField required label="Telefone com DDD" value={dados.telefone} type="tel" inputMode="tel" onChange={e=>alterar('telefone',mascaraTelefone(e.target.value))} maxLength={15} placeholder="(68) 99999-9999"/>
            </div>
            <div className="mobbi-finalizacao__observacoes">
              <ObservacaoExpansivel titulo="Observações para a cozinha" valor={dados.observacoesCozinha} maxLength={400} onChange={v=>alterar('observacoesCozinha',v)} placeholder="Ex.: sem cebola"/>
              <ObservacaoExpansivel titulo="Observações para a entrega" valor={dados.observacoesEntrega} maxLength={300} onChange={v=>alterar('observacoesEntrega',v)} placeholder="Ex.: tocar interfone, portaria"/>
            </div>
            </>}
          </>}
        </section>
      </div>}

      {etapa===2&&<div className="mobbi-finalizacao__etapa" data-finalizacao-etapa="pagamento">
        <div className="mobbi-finalizacao__subtitulo"><strong>Momento do pagamento</strong><small>O pagamento não será confirmado automaticamente.</small></div>
        <div className={`mobbi-finalizacao__grade mobbi-finalizacao__grade--momento${momentoEscolhido?' is-mobile-collapsed':' is-mobile-awaiting'}`} role="group" aria-label="Quando o pedido será pago">
          <Opcao selecionada={momentoEscolhido&&dados.momento==='antes'} icone="antecipado" titulo="Pagar antecipado" detalhe="Antes do preparo" onClick={()=>escolherMomento('antes')}/>
          <Opcao selecionada={momentoEscolhido&&dados.momento==='depois'} icone="depois" titulo="Pagar depois" detalhe="Após o preparo" onClick={()=>escolherMomento('depois')}/>
        </div>
        {momentoEscolhido&&<button type="button" className="mobbi-finalizacao__selecionar-outra" onClick={()=>{setMomentoEscolhido(false);setCanalPagamento(null);setCanalSegundo(null);setMetodoEscolhido(false);setSegundoMetodoEscolhido(false);setDados(atual=>({...atual,metodo1:'',metodo2:'',dividido:false,primeiraParte:'',recebido1:'',recebido2:''}));setErros([]);}}>Selecionar outro momento</button>}

        {momentoEscolhido&&dados.momento==='antes'&&<>
        {/* Momento → Local/Online → Método, sem duplicar a interface por tela. */}
        <div className="mobbi-finalizacao__pagamento-progressivo">
          <div className="mobbi-finalizacao__subtitulo"><strong>Onde será realizado?</strong><small>Escolha o tipo de pagamento.</small></div>
          <div className={`mobbi-finalizacao__grade mobbi-finalizacao__grade--canais${canalPagamento?' is-mobile-collapsed':''}`} role="group" aria-label="Pagamento local ou online">
            <Opcao selecionada={canalPagamento==='local'} icone="loja" titulo="Local" detalhe="Pagamento presencial" onClick={()=>escolherCanalPagamento('local')}/>
            <Opcao selecionada={canalPagamento==='online'} icone="online" titulo="Online" detalhe="Cobrança digital" onClick={()=>escolherCanalPagamento('online')}/>
          </div>
          {canalPagamento&&<button type="button" className="mobbi-finalizacao__selecionar-outra" onClick={()=>{setCanalPagamento(null);setMetodoEscolhido(false);setCanalSegundo(null);setSegundoMetodoEscolhido(false);setDados(atual=>({...atual,metodo1:'',metodo2:'',dividido:false,primeiraParte:'',recebido1:'',recebido2:''}));setErros([]);}}>Selecionar outro tipo</button>}
          {(canalPagamento==='local'||canalPagamento==='online')&&<div className="mobbi-finalizacao__pagamento-metodos">
            <div className="mobbi-finalizacao__subtitulo"><strong>Forma de pagamento</strong><small>Selecione o meio que será utilizado.</small></div>
            <div className={`mobbi-finalizacao__grade mobbi-finalizacao__grade--metodos${canalPagamento==='online'?' mobbi-finalizacao__grade--metodos-online':''}${metodoEscolhido?' is-mobile-collapsed':''}`} role="group" aria-label={`Meios de pagamento ${canalPagamento==='local'?'local':'online'}`}>
              {meios.filter(m=>canalPagamento==='local'?['dinheiro','debito_presencial','credito_presencial'].includes(m.valor):['pix_online','credito_online'].includes(m.valor)).map(m=><Opcao key={m.valor} selecionada={dados.metodo1===m.valor} icone={m.icone} titulo={m.titulo} detalhe={m.detalhe} etiqueta={m.etiqueta} onClick={()=>mudarMetodo(m.valor)}/>)}
            </div>
            {metodoEscolhido&&<button type="button" className="mobbi-finalizacao__selecionar-outra" onClick={()=>{setMetodoEscolhido(false);setCanalSegundo(null);setSegundoMetodoEscolhido(false);setDados(atual=>({...atual,metodo1:'',metodo2:'',dividido:false,primeiraParte:'',recebido1:'',recebido2:''}));setErros([]);}}>Selecionar outra forma</button>}
          </div>}
        </div>

        {metodoEscolhido&&dados.metodo1&&<div className="mobbi-finalizacao__divisao">
          <button type="button" className={`mobbi-finalizacao__dividir${dados.dividido?' is-active':''}`} aria-pressed={dados.dividido} onClick={()=>{setDados(atual=>({...atual,dividido:!atual.dividido,metodo2:'',primeiraParte:'',recebido2:''}));setSegundoMetodoEscolhido(false);setCanalSegundo(null);setErros([]);}}>
            <span className="mobbi-finalizacao__card-icone"><IconeOpcao nome="dividir"/></span><span><strong>Dividir pagamento</strong><small>Usar duas formas de pagamento</small></span><span className="mobbi-finalizacao__switch" aria-hidden="true"/>
          </button>
          {dados.dividido&&<>
            <TextField label="Valor da primeira parte (R$)" value={dados.primeiraParte} inputMode="decimal" maxLength={20} placeholder="Ex.: 20,00" onChange={e=>alterar('primeiraParte',e.target.value)}/>
            <div className="mobbi-finalizacao__subtitulo"><strong>Segunda forma de pagamento</strong><small>O restante será calculado automaticamente.</small></div>
            <div className="mobbi-finalizacao__segundo-progressivo">
              <div className={`mobbi-finalizacao__grade mobbi-finalizacao__grade--canais${canalSegundo?' is-mobile-collapsed':''}`} role="group" aria-label="Tipo da segunda forma">
                <Opcao selecionada={canalSegundo==='local'} icone="loja" titulo="Local" detalhe="Pagamento presencial" onClick={()=>escolherCanalSegundo('local')}/>
                <Opcao selecionada={canalSegundo==='online'} icone="online" titulo="Online" detalhe="Cobrança digital" onClick={()=>escolherCanalSegundo('online')}/>
              </div>
              {canalSegundo&&<button type="button" className="mobbi-finalizacao__selecionar-outra" onClick={()=>{setCanalSegundo(null);setSegundoMetodoEscolhido(false);setDados(atual=>({...atual,metodo2:'',recebido2:''}));setErros([]);}}>Selecionar outro tipo</button>}
              {canalSegundo&&<div className="mobbi-finalizacao__pagamento-metodos">
                <div className={`mobbi-finalizacao__grade mobbi-finalizacao__grade--metodos${canalSegundo==='online'?' mobbi-finalizacao__grade--metodos-online':''}${segundoMetodoEscolhido?' is-mobile-collapsed':''}`} role="group" aria-label="Meios da segunda forma">
                  {meios.filter(m=>m.valor!==dados.metodo1&&(canalSegundo==='local'?['dinheiro','debito_presencial','credito_presencial']:['pix_online','credito_online']).includes(m.valor)).map(m=><Opcao key={m.valor} selecionada={dados.metodo2===m.valor} icone={m.icone} titulo={m.titulo} detalhe={m.detalhe} etiqueta={m.etiqueta} onClick={()=>escolherSegundoMetodo(m.valor)}/>)}
                </div>
                {segundoMetodoEscolhido&&<button type="button" className="mobbi-finalizacao__selecionar-outra" onClick={()=>{setSegundoMetodoEscolhido(false);setDados(atual=>({...atual,metodo2:'',recebido2:''}));setErros([]);}}>Selecionar outra segunda forma</button>}
              </div>}
            </div>
          </>}
          {pagamento.parcelas.length>0&&<div className="mobbi-finalizacao__parcelas">
            {pagamento.parcelas.map((p,i)=><div key={`${i}-${p.metodo}`}><span>{rotuloMetodo(p.metodo)}{dados.dividido?` · ${i+1}ª parte`:''}</span><strong>{formatarReais(p.valorCentavos)}</strong></div>)}
          </div>}
          {pagamento.parcelas.some(p=>p.metodo==='dinheiro')&&<>
            <div className="mobbi-finalizacao__campos">{pagamento.parcelas.map((p,i)=>p.metodo==='dinheiro'&&<TextField key={`recebido-${i}`} label={`Dinheiro recebido${dados.dividido?` · ${i+1}ª parte`:''} (R$)`} inputMode="decimal" value={i===0?dados.recebido1:dados.recebido2} maxLength={20} placeholder="Ex.: 50,00" onChange={e=>alterar(i===0?'recebido1':'recebido2',e.target.value)}/>)}</div>
            <div className="mobbi-finalizacao__troco"><span>Troco estimado</span><strong>{formatarReais(pagamento.trocoCentavos)}</strong></div>
          </>}
          {pagamento.integracaoPendente&&<p className="mobbi-finalizacao__nota">{demoVisual&&dados.metodo1==='pix_online'&&!dados.dividido?'O QR Code fictício será exibido ao registrar um Pix antecipado.': 'Pix online e crédito online dependem de integração futura. Nenhuma cobrança real será gerada.'}</p>}
        </div>}
        </>}
      </div>}

      {etapa===3&&<div className="mobbi-finalizacao__etapa" data-finalizacao-etapa="resumo">
        <div className="mobbi-finalizacao__resumo-total"><span><small>{quantidade} {quantidade===1?'unidade':'unidades'} selecionadas</small>{frete&&<small>Produtos: {formatarReais(subtotal)} · {freteAvulso(frete)?'Frete avulso':'Frete'}: {frete.valorCentavos===0?'Grátis':formatarReais(frete.valorCentavos)}</small>}<strong>{frete?'Total com entrega':'Total estimado'}</strong></span><b>{formatarReais(total)}</b></div>
        <section className="mobbi-finalizacao__resumo-secao"><div className="mobbi-finalizacao__resumo-titulo"><IconeOpcao nome="loja"/><strong>Atendimento</strong><button type="button" onClick={()=>{setEtapa(1);setErros([]);}}>Editar</button></div>
          <dl><div><dt>Tipo</dt><dd>{rotuloAtendimento[dados.atendimento]}</dd></div>
            {dados.atendimento!=='local'&&dados.nomeCliente.trim()&&<div><dt>Cliente</dt><dd>{dados.nomeCliente.trim()}</dd></div>}
            {dados.telefone.trim()&&dados.atendimento==='entrega'&&<div><dt>Contato</dt><dd>{dados.telefone.trim()}</dd></div>}
            {dados.atendimento==='entrega'&&<><div><dt>CEP</dt><dd>{dados.cep}</dd></div><div><dt>Endereço</dt><dd>{`${dados.endereco}, ${dados.numero} · ${dados.bairro} · ${dados.cidade}/${dados.uf}`}</dd></div></>}
            {dados.complementoEndereco.trim()&&dados.atendimento==='entrega'&&<div><dt>Referência</dt><dd>{dados.complementoEndereco.trim()}</dd></div>}
            {dados.referencia.trim()&&dados.atendimento==='local'&&<div><dt>Referência</dt><dd>{dados.referencia.trim()}</dd></div>}
            {dados.atendimento==='retirada'&&dados.previsao.trim()&&<div><dt>Previsão</dt><dd>{dados.previsao.trim()}</dd></div>}</dl>
        </section>
        <section className="mobbi-finalizacao__resumo-secao"><div className="mobbi-finalizacao__resumo-titulo"><IconeOpcao nome="antecipado"/><strong>Pagamento</strong><button type="button" onClick={()=>{setEtapa(2);setErros([]);}}>Editar</button></div>
          <dl><div><dt>Momento</dt><dd>{dados.momento==='antes'?'Antecipado':'Após o preparo'}</dd></div>
            {dados.momento==='depois'?<div><dt>Pagamento</dt><dd>Pendente · forma definida na hora de pagar</dd></div>:pagamento.parcelas.map((p,i)=><div key={i}><dt>{dados.dividido?`${i+1}ª forma`:'Forma prevista'}</dt><dd>{rotuloMetodo(p.metodo)} · {formatarReais(p.valorCentavos)}</dd></div>)}
            {pagamento.trocoCentavos>0&&<div><dt>Troco previsto</dt><dd>{formatarReais(pagamento.trocoCentavos)}</dd></div>}</dl>
        </section>
        {(dados.observacoesCozinha.trim()||dados.observacoesEntrega.trim())&&<section className="mobbi-finalizacao__resumo-secao"><div className="mobbi-finalizacao__resumo-titulo"><IconeOpcao nome="pedido"/><strong>Observações</strong><button type="button" onClick={()=>{setEtapa(1);setErros([]);}}>Editar</button></div>
          {dados.observacoesCozinha.trim()&&<p><b>Cozinha:</b> {dados.observacoesCozinha.trim()}</p>}
          {dados.observacoesEntrega.trim()&&dados.atendimento==='entrega'&&<p><b>Entrega:</b> {dados.observacoesEntrega.trim()}</p>}</section>}
        <div className="mobbi-finalizacao__aguardando"><IconeOpcao nome="check"/><span><strong>{validacao?.valido?'Informações revisadas':'Informações precisam de revisão'}</strong><small>{registroHabilitado?(import.meta.env.VITE_MOBBI_FINANCEIRO_RECEBIMENTOS_ATIVO==='1'?'Ao registrar um pagamento antecipado presencial, o recebimento é declarado pelo operador.':'Confira antes de registrar. A escolha de pagamento não confirma recebimento.'):'Registro indisponível no momento. Nenhum pedido foi enviado.'}</small></span></div>
      </div>}
      {etapa===4&&<section className="mobbi-finalizacao__etapa" data-finalizacao-etapa="finalizar">
        <div className="mobbi-finalizacao__aguardando"><IconeOpcao nome="check"/><span><strong>{registroHabilitado?'Pronto para registrar':'Pronto para a futura liberação do registro'}</strong><small>{registroHabilitado?'O servidor confere os itens e preços. Nenhuma cobrança é realizada.':'As informações foram validadas localmente. Registro indisponível no momento. Nenhum pedido ou pagamento foi processado.'}</small></span></div>
        <div className="mobbi-finalizacao__resumo-total"><span><small>{quantidade} {quantidade===1?'unidade':'unidades'}</small>{frete&&<small>Produtos: {formatarReais(subtotal)} · {freteAvulso(frete)?'Frete avulso':'Frete'}: {frete.valorCentavos===0?'Grátis':formatarReais(frete.valorCentavos)}</small>}<strong>{frete?'Total com entrega':'Total estimado'}</strong></span><b>{formatarReais(total)}</b></div>
      </section>}
      {erros.length>0&&<div className="mobbi-finalizacao__erros" role="alert"><strong>Revise antes de continuar:</strong><ul>{erros.map((erro,i)=><li key={i}>{erro}</li>)}</ul></div>}
    </div>
  </Modal>;
}
