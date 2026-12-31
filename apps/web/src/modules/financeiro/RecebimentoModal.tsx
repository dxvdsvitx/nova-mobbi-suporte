import {CampoMonetario} from './CampoMonetario';
import {useRef,useState} from 'react';
import {Button,InlineNotice,Modal,SelectField,TextAreaField,CheckboxField,StatusBadge} from '@mobbi/ui';
import {formatoValorPedido,rotuloPedidoFila,pillFinanceiraPedido,type ResumoFilaPedido} from '../pedidos/pedidosFila.model.mjs';
import {acaoRecebimento,METODOS_RECEBIMENTO,parcelasValidas} from './recebimentos.model.mjs';
import type {EntradaSimulacao} from './simulacao-recebimentos.mjs';
import {confirmarRecebimento} from './recebimentos.service';
import {demoVisual,capLocal} from '../../services/firebase-auth';
import {carPilotoAtivo} from './car-local.service';
import {PixDemo} from './PixDemo';
import {opcoesDestinoDemo,resolverDestinoDemo,destinosDemoValidos,rotuloDestinoDemo} from './destinos-demo.model.mjs';
import './financeiro.css';
import './recebimento-modal.css';
const rotulos:Record<string,string>={dinheiro:'Dinheiro',debito_presencial:'Débito presencial',credito_presencial:'Crédito presencial',pix_presencial:'Pix',pix_online:'Pix (DEMO)'};
const emCentavos=(s:string)=>{const v=s.trim().replace(',','.');return /^\d+(\.\d{1,2})?$/.test(v)?Math.round(Number(v)*100):NaN;};
export function RecebimentoModal({pedido,tenant,uid,origem,fuso,onClose,onSaved,simular}:{pedido:ResumoFilaPedido;tenant:string;uid:string;origem:'pedidos'|'financeiro';fuso?:string;onClose:()=>void;onSaved:()=>void;simular?:(entrada:EntradaSimulacao)=>void|Promise<void>}){
 const acao=acaoRecebimento(pedido),total=pedido.totalCentavos??0,planejadas=pedido.parcelas??[];
 const persistente=capLocal&&import.meta.env.VITE_MOBBI_CAR_LOCAL==='1'||carPilotoAtivo(tenant);
 const ambienteFicticio=!persistente&&(demoVisual||Boolean(simular));
 const opcoes=ambienteFicticio?[...METODOS_RECEBIMENTO,'pix_online']:METODOS_RECEBIMENTO;
 const pixAntecipado=origem==='pedidos'&&demoVisual&&acao==='receber'&&pedido.momentoPagamento==='antes'&&planejadas.length===1&&planejadas[0].metodo==='pix_online';
 const [metodo,setMetodo]=useState(opcoes.includes(planejadas[0]?.metodo)?planejadas[0].metodo:'');
 const [qr,setQr]=useState<'formulario'|'aguardando'|'expirado'>(pixAntecipado?'aguardando':'formulario');
 const [dividido,setDividido]=useState(planejadas.length===2&&planejadas.every(p=>METODOS_RECEBIMENTO.includes(p.metodo)));
 const [segundo,setSegundo]=useState(METODOS_RECEBIMENTO.includes(planejadas[1]?.metodo)?planejadas[1].metodo:'');
 const [primeiro,setPrimeiro]=useState(((planejadas[0]?.valorCentavos??Math.floor(total/2))/100).toFixed(2).replace('.',','));
 const [motivo,setMotivo]=useState(''),[ocupado,setOcupado]=useState(false),[erro,setErro]=useState(''),[confirmado,setConfirmado]=useState(false);const trava=useRef(false);
 const valor1=dividido?emCentavos(primeiro):total,parcelas=dividido?[{metodo,valorCentavos:valor1},{metodo:segundo,valorCentavos:total-valor1}]:[{metodo,valorCentavos:total}];
 const usarDestinos=ambienteFicticio&&origem==='financeiro'&&acao==='receber';
 const [conta1,setConta1]=useState(''),[conta2,setConta2]=useState('');
 const destinosDemo=parcelas.map((p,i)=>resolverDestinoDemo(p.metodo,i===0?conta1:conta2));
 const valido=acao==='receber'?parcelasValidas(parcelas,total,{pixDemo:ambienteFicticio})&&(!usarDestinos||destinosDemoValidos(parcelas,destinosDemo)):acao==='estornar'&&confirmado&&motivo.trim().length>=3;
 async function salvar(){if(trava.current||!valido||!acao||qr==='expirado')return;if(origem==='pedidos'&&acao==='receber'&&metodo==='pix_online'&&qr==='formulario'){setQr('aguardando');return;}trava.current=true;setOcupado(true);setErro('');try{const entrada:EntradaSimulacao=acao==='receber'?{acao,parcelas,...(usarDestinos?{destinosDemo}:{})}:{acao,motivo};if(simular)await simular(entrada);else await confirmarRecebimento(tenant,uid,pedido,origem,entrada);onSaved();}catch(e){setErro(e instanceof Error?e.message:'Operação não confirmada. Consulte novamente.');}finally{trava.current=false;setOcupado(false);}}
 const estorno=acao==='estornar';
 const titulo=estorno?'Confirmar estorno':qr==='formulario'?(origem==='financeiro'?'Confirmar recebimento':'Cobrar pedido'):'Pagamento via Pix';
 const botao=estorno?'Registrar estorno':origem==='pedidos'&&metodo==='pix_online'?(qr==='formulario'?'Gerar QR Code':'Simular pagamento aprovado'):origem==='financeiro'?'Confirmar recebimento':'Registrar recebimento';
 const referencia=pedido.atendimento?.referencia?.trim();
 const pill=pillFinanceiraPedido(pedido);
 // Data do registro do pedido, não data de uma transação bancária.
 const dataPedido=origem==='financeiro'&&acao==='receber'&&fuso&&pedido.criadoEmMs!==null&&Number.isFinite(pedido.criadoEmMs)?new Intl.DateTimeFormat('pt-BR',{timeZone:fuso,dateStyle:'short',timeStyle:'short'}).format(pedido.criadoEmMs):null;
 return <Modal open title={titulo} className="web-recebimento-dialog" busy={ocupado}
  onRequestClose={()=>{if(!ocupado)onClose();}}
  footer={<>
   <Button variant="secondary" disabled={ocupado} onClick={onClose}>Voltar</Button>
   <Button className="web-recebimento-dialog__principal" loading={ocupado} loadingLabel="Confirmando…" disabled={ocupado||!valido||qr==='expirado'} onClick={()=>void salvar()}>
    <span className="web-recebimento-dialog__botao">{!(origem==='pedidos'&&metodo==='pix_online'&&qr==='formulario'&&!estorno)&&<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6"/></svg>}{botao}</span>
   </Button>
  </>}>
  <div className="web-recebimento-dialog__conteudo">
   <div className="web-recebimento-dialog__resumo">
    <div className="web-recebimento-dialog__identidade">
     {Number.isInteger(pedido.numeroPedido)?<span className="web-recebimento-dialog__ticket">#{String(pedido.numeroPedido).padStart(3,'0')}</span>:null}
     <div className="web-recebimento-dialog__referencia">
      <strong>{referencia||(!Number.isInteger(pedido.numeroPedido)?rotuloPedidoFila(pedido):'Pedido')}</strong>
      {dataPedido&&<small className="web-recebimento-dialog__data">Pedido em {dataPedido}</small>}
      {qr==='formulario'&&pill&&<div><StatusBadge tone={pill.tom}>{pill.rotulo}</StatusBadge></div>}
     </div>
    </div>
    {qr==='formulario'&&<div className="web-recebimento-dialog__valor"><small>{estorno?'Valor a devolver':'Valor a receber'}</small><strong>{formatoValorPedido(total)}</strong></div>}
   </div>
   {qr!=='formulario'?<PixDemo total={total} expirado={qr==='expirado'} ocupado={ocupado} onExpirar={()=>setQr('expirado')} onGerar={()=>setQr('aguardando')}/>:<>
    {acao==='receber'?<div className="web-recebimento-dialog__campos">
     <SelectField label="Forma de pagamento" placeholder="Selecione" disabled={ocupado} value={metodo} onChange={e=>{setMetodo(e.target.value);setConta1('');setConta2('');setConfirmado(false);if(e.target.value==='pix_online'){setDividido(false);setSegundo('');}if(e.target.value===segundo)setSegundo('');}} options={opcoes.map(m=>({value:m,label:rotulos[m]}))}/>
     {usarDestinos&&metodo&&<DestinoDemo metodo={metodo} selecionado={conta1} onChange={setConta1} disabled={ocupado} label={dividido?'Recebido em · primeira forma':'Recebido em'}/>}
     {metodo!=='pix_online'&&<CheckboxField label="Dividir em duas formas" checked={dividido} onChange={e=>{setDividido(e.target.checked);setConta2('');setConfirmado(false);}} disabled={ocupado}/>}
     {dividido&&<div className="web-recebimento-dialog__divisao">
      <CampoMonetario label="Valor da primeira forma (R$)" value={primeiro} onValueChange={v=>{setPrimeiro(v);setConfirmado(false);}} disabled={ocupado}/>
      <SelectField label="Segunda forma" placeholder="Selecione" disabled={ocupado} value={segundo} onChange={e=>{setSegundo(e.target.value);setConta2('');setConfirmado(false);}} options={METODOS_RECEBIMENTO.filter(m=>m!==metodo).map(m=>({value:m,label:rotulos[m]}))}/>
      {usarDestinos&&segundo&&<DestinoDemo metodo={segundo} selecionado={conta2} onChange={setConta2} disabled={ocupado} label="Recebido em · segunda forma"/>}
      <div className="web-recebimento-dialog__restante"><span>Valor restante</span><strong>{formatoValorPedido(total-valor1)}</strong></div>
     </div>}
    </div>:<div className="web-recebimento-dialog__campos">
     <section className="web-recebimento-dialog__origem" aria-label="Pagamento original">
      <h3>Pagamento original</h3>
      {planejadas.map((p,i)=><div className="web-recebimento-dialog__parcela" key={`${p.metodo}-${i}`}><span>{rotulos[p.metodo]??p.metodo}</span>{(planejadas.length!==1||p.valorCentavos!==total)&&<strong>{formatoValorPedido(p.valorCentavos)}</strong>}</div>)}
      {!planejadas.length&&<small>Forma de pagamento não disponível.</small>}
     </section>
     <TextAreaField label="Motivo do estorno" placeholder="Informe o motivo" required value={motivo} onChange={e=>{setMotivo(e.target.value);setConfirmado(false);}} disabled={ocupado} maxLength={300} rows={2}/>
     <CheckboxField className="web-recebimento-dialog__confirmacao" label="Confirmo que o valor foi devolvido integralmente." checked={confirmado} onChange={e=>setConfirmado(e.target.checked)} disabled={ocupado}/>
    </div>}
    <div className="web-recebimento-dialog__orientacao">
     <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg>
     <span>{simular&&!persistente?'Simulação local: nenhuma operação real será efetuada.':estorno?'Registre após devolver o valor fora da Mobbi. Este registro não transfere dinheiro.':origem==='pedidos'&&metodo==='pix_online'?'Pix simulado no DEMO, sem movimentação real.':'Confirme após receber o valor. Este registro não realiza uma transação bancária.'}</span>
    </div>
   </>}
   {erro&&<InlineNotice tone="danger">{erro}</InlineNotice>}
  </div>
 </Modal>;
}

function DestinoDemo({metodo,selecionado,onChange,disabled,label}:{metodo:string;selecionado:string;onChange:(v:string)=>void;disabled:boolean;label:string}){
 const opcoes=opcoesDestinoDemo(metodo),valor=resolverDestinoDemo(metodo,selecionado);
 if(!opcoes.length)return null;
 if(opcoes.length===1)return <div className="web-recebimento-dialog__destino-fixo"><small>{label}</small><span>{rotuloDestinoDemo(valor)}</span></div>;
 return <SelectField label={label} placeholder="Selecione a conta" disabled={disabled} value={valor} onChange={e=>onChange(e.target.value)} options={opcoes.map(x=>({value:x.value,label:x.label}))}/>;
}
