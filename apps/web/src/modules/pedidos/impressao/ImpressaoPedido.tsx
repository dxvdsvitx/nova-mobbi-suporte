import {useEffect,useId,useMemo,useState} from 'react';
import {Button,InlineNotice,Modal,SelectField} from '@mobbi/ui';
import {doc,getDocFromServer} from 'firebase/firestore';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp} from '../../../services/firebase-auth';
import {getWebFirestore} from '../../../services/firebase-firestore';
import type {ResumoFilaPedido} from '../pedidosFila.model.mjs';
import {normalizarImpressao,montarRecibo,htmlRecibo,type ConfigImpressao,type Via} from './recibo.model.mjs';
import {consultarDetalhesImpressao,impressaoDetalhesAtiva} from './detalhes-impressao.service';
import './impressao.css';

const chave=(escopo:string,via:Via)=>`mobbi:impressao:v1:${escopo}:${via}`;

export function lerImpressao(escopo:string,via:Via){
  try{return normalizarImpressao(JSON.parse(localStorage.getItem(chave(escopo,via))||'null'));}
  catch{return normalizarImpressao(null);}
}
function salvar(escopo:string,via:Via,c:ConfigImpressao){localStorage.setItem(chave(escopo,via),JSON.stringify(c));}

let logoPromise:Promise<string>|null=null;
function carregarLogo(){
  return logoPromise??=(fetch('/brand/mobbi-logo.svg').then(r=>{if(!r.ok)throw Error();return r.text();}).then(s=>'data:image/svg+xml,'+encodeURIComponent(s)).catch(()=>''));
}

function esperar(ms:number){return new Promise(resolve=>setTimeout(resolve,ms));}
async function aguardarConteudo(frame:HTMLIFrameElement){
  const doc=frame.contentDocument;
  const win=frame.contentWindow;
  if(!doc||!win)throw Error();
  if(doc.readyState!=='complete')await new Promise<void>(resolve=>frame.addEventListener('load',()=>resolve(),{once:true}));
  await new Promise<void>(resolve=>win.requestAnimationFrame(()=>win.requestAnimationFrame(()=>resolve())));
  const imagens=[...doc.images].filter(img=>!img.complete);
  if(imagens.length){
    await Promise.race([
      Promise.allSettled(imagens.map(img=>new Promise<void>(resolve=>{
        img.addEventListener('load',()=>resolve(),{once:true});
        img.addEventListener('error',()=>resolve(),{once:true});
      }))),
      esperar(500)
    ]);
  }
  await esperar(120);
}

function montarHtmlSeguro(pedido:ResumoFilaPedido,via:Via,config:ConfigImpressao,detalhes:unknown,logo:string,nomeEstabelecimento:string,teste=false){
  try{return htmlRecibo(montarRecibo(pedido,via,config,detalhes,nomeEstabelecimento),config,logo,teste);}
  catch{return '<!doctype html><html lang="pt-BR"><body style="margin:0;font-family:Arial,sans-serif;padding:16px;color:#4b5563;background:#fff">Prévia indisponível no momento.</body></html>';}
}

// Browser mantém a seleção da impressora. Não usar kiosk, bridge ou fingir impressão silenciosa.
export async function imprimirVia(p:ResumoFilaPedido,via:Via,c:ConfigImpressao,detalhes:unknown=null,teste=false,nomeEstabelecimento=''){
  const html=htmlRecibo(montarRecibo(p,via,c,detalhes,nomeEstabelecimento),c,await carregarLogo(),teste);
  const frame=document.createElement('iframe');
  frame.title='Via de impressão Mobbi';
  frame.style.cssText='position:fixed;width:1px;height:1px;left:-10000px;top:0;border:0';
  return new Promise<void>((resolve,reject)=>{
    let finalizado=false;
    const limpar=()=>{if(finalizado)return;finalizado=true;frame.remove();};
    frame.onload=()=>{void (async()=>{
      try{
        await aguardarConteudo(frame);
        const w=frame.contentWindow;
        if(!w)throw Error();
        w.addEventListener('afterprint',()=>limpar(),{once:true});
        w.focus();
        w.print();
        resolve();
        setTimeout(limpar,60000);
      }catch{
        limpar();
        reject(Error('Não foi possível abrir a impressão. Use Imprimir novamente.'));
      }
    })();};
    frame.srcdoc=html;
    document.body.appendChild(frame);
  });
}

export function ImpressaoPedido({pedido,via,escopo,tenant,uid,gestor,nomeEstabelecimento,onClose}:{pedido:ResumoFilaPedido;via:Via;escopo:string;tenant:string;uid:string;gestor:boolean;nomeEstabelecimento:string;onClose:()=>void}){
  const [config,setConfig]=useState(()=>lerImpressao(escopo,via));
  const [predefinicoes,setPredefinicoes]=useState(()=>lerImpressao(escopo,via));
  const [aba,setAba]=useState<'impressao'|'predefinicoes'>('impressao');
  const abasId=useId();
  const [logo,setLogo]=useState('');
  const exigeDetalhes=via==='cliente'&&impressaoDetalhesAtiva(tenant);
  const chaveDetalhes=JSON.stringify([tenant,uid,via,pedido.id,pedido.versao,pedido.revisaoFinanceira??0,pedido.caixaSessaoId,pedido.estadoConciliacao]);
  const [registro,setRegistro]=useState<{chave:string;dados:unknown}|null>(null);
  const detalhes=registro?.chave===chaveDetalhes?registro.dados:null;
  const [tentativa,setTentativa]=useState(0);
  const [aviso,setAviso]=useState('');
  const [ocupado,setOcupado]=useState(false);
  const [avisoPreferencias,setAvisoPreferencias]=useState('');

  useEffect(()=>{let ativo=true;void carregarLogo().then(s=>{if(ativo)setLogo(s);});return()=>{ativo=false;};},[]);
  useEffect(()=>{
    setAviso('');
    setRegistro(null);
    if(via!=='cliente')return;
    let ativo=true;
    if(exigeDetalhes){
      void consultarDetalhesImpressao(tenant,uid,pedido).then(d=>{
        if(ativo&&getAuth(getWebFirebaseApp()).currentUser?.uid===uid)setRegistro({chave:chaveDetalhes,dados:d});
      }).catch(e=>{if(ativo)setAviso(e instanceof Error?e.message:'Não foi possível consultar os dados da expedição.');});
    }else if(gestor){
      void getDocFromServer(doc(getWebFirestore(),'estabelecimentos',tenant,'pedidos',pedido.id)).then(s=>{
        if(ativo&&getAuth(getWebFirebaseApp()).currentUser?.uid===uid&&s.exists())setRegistro({chave:chaveDetalhes,dados:s.data()});
      }).catch(()=>{if(ativo)setAviso('Dados completos indisponíveis. A via utilizará apenas as informações autorizadas da fila.');});
    }
    return()=>{ativo=false;};
  },[gestor,via,chaveDetalhes,exigeDetalhes,tentativa]);

  const previaHtml=useMemo(()=>exigeDetalhes&&!detalhes?'<html lang="pt-BR"><body style="margin:0;padding:16px;font:14px Arial;color:#555">Aguardando confirmação dos dados de expedição.</body></html>':montarHtmlSeguro(pedido,via,config,detalhes,logo,nomeEstabelecimento),[pedido,via,config,detalhes,logo,exigeDetalhes,nomeEstabelecimento]);
  const alterar=(v:Partial<ConfigImpressao>)=>setConfig(c=>({...c,...v}));
  const alterarPredefinicoes=(v:Partial<ConfigImpressao>)=>{setPredefinicoes(c=>({...c,...v}));setAvisoPreferencias('');};
  function salvarPreferencias(){
    if(ocupado||getAuth(getWebFirebaseApp()).currentUser?.uid!==uid)return;
    try{salvar(escopo,via,normalizarImpressao(predefinicoes));setAvisoPreferencias('Preferências salvas neste dispositivo. Valem para as próximas impressões.');}
    catch{setAvisoPreferencias('Não foi possível salvar as preferências.');}
  }
  async function imprimir(){
    if(ocupado||(exigeDetalhes&&!detalhes)||getAuth(getWebFirebaseApp()).currentUser?.uid!==uid)return;
    setOcupado(true);
    try{
      if(exigeDetalhes){
        const dados=await consultarDetalhesImpressao(tenant,uid,pedido);
        await imprimirVia(pedido,via,config,dados,false,nomeEstabelecimento);
      }else await imprimirVia(pedido,via,config,detalhes,false,nomeEstabelecimento);
    }catch(e){if(exigeDetalhes)setRegistro(null);setAviso(e instanceof Error?e.message:'Impressão indisponível.');}
    finally{setOcupado(false);}
  }

  return <Modal open title={via==='cozinha'?'Via da cozinha':'Via do cliente / expedição'} className="web-impressao-modal" onRequestClose={onClose} busy={ocupado}
    footer={aba==='impressao'?<Button disabled={ocupado||(exigeDetalhes&&!detalhes)} onClick={()=>void imprimir()}>Imprimir avulso</Button>:<Button disabled={ocupado} onClick={salvarPreferencias}>Salvar preferências</Button>}>
    <div className="mb-tabs web-impressao-abas" role="tablist" aria-label="Impressão e predefinições">
      {([{id:'impressao',titulo:'Impressão'},{id:'predefinicoes',titulo:'Predefinições'}] as const).map(a=><button key={a.id} type="button" role="tab" id={`${abasId}-${a.id}`} aria-selected={aba===a.id} aria-controls={`${abasId}-${a.id}-painel`} tabIndex={aba===a.id?0:-1} disabled={ocupado} className={`mb-tabs__link${aba===a.id?' is-active':''}`} onClick={()=>setAba(a.id)} onKeyDown={e=>{
        if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
        e.preventDefault();const destino=e.key==='Home'?'impressao':e.key==='End'?'predefinicoes':a.id==='impressao'?'predefinicoes':'impressao';setAba(destino);document.getElementById(`${abasId}-${destino}`)?.focus();
      }}>{a.titulo}</button>)}
    </div>
    {aba==='impressao'?<div role="tabpanel" id={`${abasId}-impressao-painel`} aria-labelledby={`${abasId}-impressao`} className="web-impressao-grid">
      <div className="web-impressao-previa"><iframe srcDoc={previaHtml} title="Prévia da via"/></div>
      <div className="web-impressao-config">
        <InlineNotice tone="info">{via==='cozinha'?'Via sem valores.':'Via não fiscal.'} Selecione a impressora ao imprimir.</InlineNotice>
        <CamposVia config={config} alterar={alterar}/>
        {aviso&&<InlineNotice>{aviso}</InlineNotice>}
        {exigeDetalhes&&!detalhes&&aviso&&<Button variant="secondary" disabled={ocupado} onClick={()=>setTentativa(n=>n+1)}>Consultar novamente</Button>}
      </div>
    </div>:<div role="tabpanel" id={`${abasId}-predefinicoes-painel`} aria-labelledby={`${abasId}-predefinicoes`} className="web-impressao-config web-impressao-predefinicoes">
      <small>Defina o padrão das próximas impressões neste dispositivo.</small>
      <CamposVia config={predefinicoes} alterar={alterarPredefinicoes}/>
      <h3>Impressão automática</h3>
      <label className="web-impressao-opcao"><span>{via==='cozinha'?'Imprimir automaticamente ao aceitar':'Imprimir automaticamente ao finalizar'}</span><input type="checkbox" checked={predefinicoes.automatico} onChange={e=>alterarPredefinicoes({automatico:e.target.checked})}/></label>
      <small>Automático: só no dispositivo que executa a ação autorizada. Não reimprime ao recarregar. Itens, ticket e rodapé são obrigatórios.</small>
      {avisoPreferencias&&<InlineNotice>{avisoPreferencias}</InlineNotice>}
    </div>}
  </Modal>;
}

function CamposVia({config,alterar}:{config:ConfigImpressao;alterar:(v:Partial<ConfigImpressao>)=>void}){
  return <>
    <div className="web-impressao-medidas">
      <SelectField label="Largura do papel" value={String(config.largura)} options={[{value:'58',label:'58 mm'},{value:'80',label:'80 mm'}]} onChange={e=>alterar({largura:e.target.value==='58'?58:80})}/>
      <SelectField label="Tamanho do texto" value={String(config.tamanho)} options={[{value:'1',label:'Normal'},{value:'1.15',label:'Maior'},{value:'1.3',label:'Extra grande'}]} onChange={e=>alterar({tamanho:Number(e.target.value)})}/>
    </div>
    <h3>Informações na via</h3>
    {([{k:'atendimento',t:'Tipo de atendimento'},{k:'referencia',t:'Cliente / referência'},{k:'observacoes',t:'Observações'}] as const).map(opcao=><label className="web-impressao-opcao" key={opcao.k}><span>{opcao.t}</span><input type="checkbox" checked={config[opcao.k]} onChange={e=>alterar({[opcao.k]:e.target.checked})}/></label>)}
  </>;
}
