import {useEffect,useRef,useState} from 'react';
import {Button,InlineNotice,MobbiAqua,SectionHeader,PlanBadge,StatusBadge,TextField,SelectField,useToast} from '@mobbi/ui';
import {localizarEnderecoLoja,type OrigemMapa} from '../delivery/delivery.mapa.mjs';
import {consultarViaCep} from '../comanda/consultaCep.service';
import {mascaraCep,soDigitos} from '../comanda/finalizacaoPedido.model.mjs';
import {chaveEndereco,normalizarEndereco,validarEndereco,validarNome,UFS,type EnderecoLoja} from './configuracoes.model.mjs';
import {configuracoesAtivas,lojaRequest,type ConsultaLoja} from './configuracoes.service';
import './configuracoes.css';
const campos:{key:keyof EnderecoLoja;label:string;classe:string;max:number}[]=[{key:'cep',label:'CEP',classe:'cep',max:9},{key:'logradouro',label:'Rua / Avenida',classe:'rua',max:120},{key:'numero',label:'Número',classe:'numero',max:20},{key:'complemento',label:'Complemento',classe:'complemento',max:120},{key:'bairro',label:'Bairro',classe:'bairro',max:120},{key:'cidade',label:'Cidade',classe:'cidade',max:120}];
const cep=mascaraCep;
const plano=(v:string)=>(({essencial:'Mobbi Essencial',plus:'Mobbi Plus',pro:'Mobbi Pro'} as Record<string,string>)[v]||'Não informado');
export function DadosLojaPage({tenant,uid,permitido}:{tenant:string;uid:string;permitido:boolean}){
 const [consulta,setConsulta]=useState<ConsultaLoja|null>(null),[nome,setNome]=useState(''),[endereco,setEndereco]=useState<EnderecoLoja>(normalizarEndereco()),[erro,setErro]=useState(''),[ocupado,setOcupado]=useState(false),[cepConsulta,setCepConsulta]=useState(''),[cepStatus,setCepStatus]=useState(''),[buscandoCep,setBuscandoCep]=useState(false);const vigente=useRef(false),trava=useRef(false),cepSequencia=useRef(0),toast=useToast();
 const cancelarCep=()=>{cepSequencia.current++;setCepConsulta('');setBuscandoCep(false);setCepStatus('');};
 const aplicar=(d:ConsultaLoja)=>{cancelarCep();setConsulta(d);setNome(d.dados?.nome??d.oficial.nome);setEndereco({...(d.dados?.endereco??d.oficial.endereco),cep:cep((d.dados?.endereco??d.oficial.endereco).cep)});};
 const carregar=async(forcar=false)=>{if(trava.current)return;trava.current=true;setOcupado(true);setErro('');try{const d=await lojaRequest(tenant,uid,{acao:'consultar'},forcar);if(vigente.current)aplicar(d);}catch(e){if(vigente.current)setErro(e instanceof Error?e.message:'Consulta indisponível.');}finally{trava.current=false;if(vigente.current)setOcupado(false);}};
 useEffect(()=>{vigente.current=true;if(permitido&&configuracoesAtivas(tenant))void carregar();return()=>{vigente.current=false;};},[tenant,uid,permitido]);
 useEffect(()=>{
  if(!cepConsulta||!permitido||!consulta?.podeEditar)return;
  const sequencia=cepSequencia.current,ctrl=new AbortController();
  let ativo=true;const vigenteCep=()=>ativo&&vigente.current&&cepSequencia.current===sequencia;
  let limite:ReturnType<typeof setTimeout>|undefined;
  const timer=setTimeout(()=>{
   limite=setTimeout(()=>ctrl.abort(),10000);
   void consultarViaCep(cepConsulta,ctrl.signal).then(v=>{
    if(!vigenteCep())return;
    setEndereco(a=>soDigitos(a.cep,8)!==cepConsulta?a:{...a,logradouro:v.logradouro.slice(0,120),bairro:v.bairro.slice(0,120),cidade:v.cidade.slice(0,120),uf:v.uf});
    setCepStatus('');
   }).catch(e=>{if(vigenteCep())setCepStatus(e?.name==='AbortError'?'Consulta de CEP indisponível. Preencha o endereço manualmente.':e instanceof Error?e.message:'Consulta de CEP indisponível. Preencha o endereço manualmente.');})
   .finally(()=>{clearTimeout(limite);if(vigenteCep())setBuscandoCep(false);});
  },350);
  return()=>{ativo=false;clearTimeout(timer);clearTimeout(limite);ctrl.abort();};
 },[cepConsulta,permitido,consulta?.podeEditar]);
 const limpar=()=>{setErro('');};
 const alterar=(k:keyof EnderecoLoja,v:string)=>{
  limpar();
  if(k==='cep'){
   const valor=mascaraCep(v),digitos=soDigitos(valor,8);
   if(soDigitos(endereco.cep,8)===digitos)return;
   cancelarCep();
   setEndereco(a=>({...a,cep:valor,logradouro:'',bairro:'',cidade:'',uf:''}));
   if(digitos.length===8){setBuscandoCep(true);setCepStatus('Consultando CEP…');setCepConsulta(digitos);}
   return;
  }
  // Edição manual de campos consultados prevalece; número e complemento podem ser digitados durante a consulta.
  if(['logradouro','bairro','cidade','uf'].includes(k)&&buscandoCep)cancelarCep();
  setEndereco(a=>({...a,[k]:v}));
 };
 const salvar=async()=>{
  if(!consulta?.podeEditar||trava.current||buscandoCep)return;
  const e=normalizarEndereco(endereco),n=nome.trim();if(!validarNome(n)||!validarEndereco(e)){setErro('Confira o nome da loja e todos os campos obrigatórios do endereço.');return;}
  trava.current=true;setOcupado(true);setErro('');
  try{
   // A localização é derivada automaticamente. Se o serviço falhar, salva-se o endereço e o mapeamento tentará novamente.
   let localizacao:OrigemMapa|null=null;
   if(consulta.dados?.localizacao&&chaveEndereco(e)===chaveEndereco(consulta.dados.endereco))localizacao=consulta.dados.localizacao;
   else try{localizacao=await localizarEnderecoLoja(e);}catch{/* endereço válido independente da disponibilidade do mapa */}
   if(!vigente.current)return;
   const d=await lojaRequest(tenant,uid,{acao:'salvar',revisao:consulta.dados?.revisao??0,nome:n,endereco:e,localizacao});
   if(vigente.current){aplicar(d);toast.success('Dados da loja salvos.');}
  }catch(e){if(vigente.current)setErro(e instanceof Error?e.message:'Não foi possível salvar.');}finally{trava.current=false;if(vigente.current)setOcupado(false);}
 };
 if(!permitido||!configuracoesAtivas(tenant))return <InlineNotice>Seção não habilitada para este acesso.</InlineNotice>;
 if(!consulta)return <section className="web-configuracoes"><h1>Dados da loja</h1>{erro?<><InlineNotice tone="danger">{erro}</InlineNotice><Button variant="secondary" disabled={ocupado} onClick={()=>void carregar(true)}>Atualizar</Button></>:<MobbiAqua/>}</section>;
 const cadastroDisponivel=consulta.cadastroDisponivel!==false;
 const o=consulta.oficial,a=o.endereco,d=consulta.dados,editavel=consulta.podeEditar,alterouEndereco=!d||chaveEndereco(normalizarEndereco(endereco))!==chaveEndereco(d.endereco);
 return <section className="web-configuracoes">
  <header><h1>Dados da loja</h1><p>Consulte o cadastro do estabelecimento e gerencie as informações usadas na operação.</p></header>
  {cadastroDisponivel?<section className="web-configuracoes__panel"><div className="web-configuracoes__perfil"><span className="web-configuracoes__symbol"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 10v11h16V10M3 4h18l1 6H2l1-6ZM9 21v-7h6v7"/></svg></span><div><h2>{o.nome||'Estabelecimento'}</h2><p>Cadastro do estabelecimento</p></div><div className="web-configuracoes__plan"><PlanBadge plan={o.plano}/><StatusBadge tone="success">Ativo</StatusBadge></div></div>
  <dl className="web-configuracoes__facts"><div><dt>Responsável principal</dt><dd>{o.responsavel||'Não informado'}</dd></div><div><dt>E-mail cadastrado</dt><dd>{o.email||'Não informado'}</dd></div><div><dt>Plano contratado</dt><dd>{plano(o.plano)}</dd></div><div><dt>Site / cardápio online</dt><dd><StatusBadge tone="neutral">Em breve</StatusBadge></dd></div><div><dt>Endereço cadastrado</dt><dd>{[a.logradouro,a.numero].filter(Boolean).join(', ')}{a.bairro?' · '+a.bairro:''}{!a.logradouro?'Não informado':''}<span>{[a.cidade&&[a.cidade,a.uf].filter(Boolean).join(' – '),a.cep&&'CEP '+cep(a.cep)].filter(Boolean).join(' · ')}</span></dd></div><div><dt>Cadastro oficial</dt><dd className="web-configuracoes__muted">Somente consulta</dd></div></dl></section>:<InlineNotice>Cadastro oficial temporariamente indisponível. Os dados da operação continuam acessíveis.</InlineNotice>}
  <form className="web-configuracoes__panel" onSubmit={e=>{e.preventDefault();void salvar();}}>
  <div className="web-configuracoes__body"><SectionHeader>Dados da loja</SectionHeader><TextField label="Nome da loja" maxLength={120} required value={nome} disabled={!editavel||ocupado} onChange={e=>{limpar();setNome(e.target.value);}} hint="Nome utilizado na comanda e futuramente no cardápio online."/>
  <div className="web-configuracoes__sub"><h3>Endereço da operação</h3>{editavel&&cadastroDisponivel&&<Button type="button" variant="quiet" disabled={ocupado} onClick={()=>{limpar();cancelarCep();setEndereco({...o.endereco,cep:cep(o.endereco.cep)});}}>Usar endereço do cadastro</Button>}</div>
  <div className="web-configuracoes__grid">{campos.map(c=><div key={c.key} className={'web-configuracoes__'+c.classe}><TextField label={c.label} value={endereco[c.key]} placeholder={c.key==='complemento'?'Opcional':undefined} maxLength={c.max} inputMode={c.key==='cep'?'numeric':undefined} hint={c.key==='cep'&&cepStatus?cepStatus:undefined} required={c.key!=='complemento'} disabled={!editavel||ocupado} onChange={e=>alterar(c.key,e.target.value)}/></div>)}<div className="web-configuracoes__uf"><SelectField label="UF" value={endereco.uf} disabled={!editavel||ocupado} options={[{value:'',label:'Selecione'},...UFS.map(x=>({value:x,label:x}))]} onChange={e=>alterar('uf',e.target.value)}/></div></div>
  <div className="web-configuracoes__place"><span className="web-configuracoes__symbol"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg></span><div><strong>Endereço de referência para o cálculo dos fretes</strong><small>Alterar esses dados não modifica o cadastro oficial.</small></div></div>
  {d&&alterouEndereco&&<InlineNotice>Alterar o endereço pode exigir a revisão das distâncias e fretes de bairros já cadastrados.</InlineNotice>}
  {erro&&<InlineNotice tone="danger">{erro}</InlineNotice>}{!editavel&&<InlineNotice>Dados disponíveis somente para consulta.</InlineNotice>}</div>
  {editavel&&<div className="web-configuracoes__actions"><Button type="button" variant="secondary" disabled={ocupado} onClick={()=>{limpar();aplicar(consulta);}}>Cancelar</Button><Button type="submit" disabled={ocupado||buscandoCep}>{ocupado?'Salvando…':'Salvar alterações'}</Button></div>}</form>
 </section>;
}
