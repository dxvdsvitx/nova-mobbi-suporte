import {useEffect,useRef,useState} from 'react';
import {Button} from '@mobbi/ui';
import {criarPressaoAceite,criarProgressoAceite,DURACAO_ACEITE_MS} from './delivery.hold.mjs';

type FasePressao='idle'|'holding'|'pending'|'complete';

/** Transformação linear nativa como V1, com fallback contínuo por quadro. */
export function AceitarCorridaButton({aceitar,bloqueado=false,confirmado=false}:{aceitar:()=>boolean|Promise<boolean>;bloqueado?:boolean;confirmado?:boolean}){
 const [fase,setFase]=useState<FasePressao>('idle');
 const controle=useRef(criarPressaoAceite()),visual=useRef(criarProgressoAceite()),barra=useRef<HTMLSpanElement>(null),animacao=useRef<Animation|null>(null);
 const acao=useRef(aceitar);acao.current=aceitar;
 const bloqueio=useRef(bloqueado);bloqueio.current=bloqueado;
 const limparVisual=()=>{visual.current.parar();animacao.current?.cancel();animacao.current=null;barra.current?.style.removeProperty('transform');};
 const cancelar=(chave?:string)=>{if(controle.current.cancelar(chave)){limparVisual();setFase('idle');}};
 const iniciar=(chave:string)=>{
  if(bloqueio.current||fase==='complete'||fase==='pending')return false;
  if(!controle.current.iniciar(chave,async()=>{
   limparVisual();
   // Confirmação verde somente para uma operação realmente aceita.
   setFase('pending');
   const ok=!bloqueio.current&&await Promise.resolve(acao.current()).catch(()=>false);
   setFase(ok?'complete':'idle');
  }))return false;
  const camada=barra.current;
  // V1: transform linear nativo, sem layout por quadro. Não tornar a
  // indicação funcional do tempo restante em saltos de 25%.
  if(camada?.animate){
   try{
    animacao.current=camada.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:DURACAO_ACEITE_MS,easing:'linear',fill:'forwards'});
   }catch{animacao.current=null;}
  }
  if(!animacao.current)visual.current.iniciar(percentual=>{if(camada)camada.style.transform='scaleX('+percentual/100+')';});
  setFase('holding');
  return true;
 };
 useEffect(()=>{
  const ctrl=controle.current,progresso=visual.current;
  const interromper=()=>{if(ctrl.cancelar()){progresso.parar();animacao.current?.cancel();animacao.current=null;barra.current?.style.removeProperty('transform');setFase('idle');}};
  const esconder=()=>{if(document.visibilityState!=='visible')interromper();};
  window.addEventListener('blur',interromper);
  document.addEventListener('visibilitychange',esconder);
  return()=>{ctrl.cancelar();progresso.parar();animacao.current?.cancel();animacao.current=null;barra.current?.style.removeProperty('transform');window.removeEventListener('blur',interromper);document.removeEventListener('visibilitychange',esconder);};
 },[]);
 useEffect(()=>{if(bloqueado&&controle.current.cancelar()){limparVisual();setFase('idle');}},[bloqueado]);
 return <Button className="web-delivery__hold" data-fase={confirmado?'complete':fase} disabled={bloqueado||fase==='complete'||fase==='pending'}
  aria-label={confirmado||fase==='complete'?'Corrida aceita':fase==='holding'?'Continue segurando para aceitar corrida':'Segure para aceitar corrida por 1,4 segundo'}
  onPointerDown={e=>{
   if(bloqueio.current||fase==='complete'||e.isPrimary===false||(e.pointerType==='mouse'&&e.button!==0))return;
   e.preventDefault(); // V1: impede seleção, gesto nativo e mudança de foco involuntária.
   if(!iniciar('p:'+e.pointerId))return;
   try{e.currentTarget.setPointerCapture(e.pointerId);}catch{/* Sem captura, pointerleave ainda cancela. */}
  }}
  onPointerMove={e=>{
   if(!controle.current.ativa())return;
   const r=e.currentTarget.getBoundingClientRect();
   if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)cancelar('p:'+e.pointerId);
  }}
  onPointerUp={e=>cancelar('p:'+e.pointerId)}
  onPointerCancel={e=>cancelar('p:'+e.pointerId)}
  onLostPointerCapture={e=>cancelar('p:'+e.pointerId)}
  onPointerLeave={e=>cancelar('p:'+e.pointerId)}
  onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat)iniciar('k:'+e.key);}}}
  onKeyUp={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();cancelar('k:'+e.key);}}}
  onBlur={()=>cancelar()} onContextMenu={e=>e.preventDefault()}
  onClick={e=>e.preventDefault()}>
  <span ref={barra} aria-hidden="true" className="web-delivery__hold-fill"/><span className="web-delivery__hold-label">{confirmado||fase==='complete'?'Aceita!':fase==='pending'?'Confirmando…':'Segure para aceitar'}</span>
 </Button>;
}
