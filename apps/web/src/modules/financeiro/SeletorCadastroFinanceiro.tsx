import {useState} from 'react';
import {Button,SelectField,TextField} from '@mobbi/ui';
import {buscarOpcoesCadastro,type BaseCadastros,type Rascunho} from './cadastros.model.mjs';
import type {SecaoCadastro} from './financeiro.routes.mjs';
import {EditorCadastro} from './CadastrosPage';
/** Componente controlado: usa a mesma base e o mesmo editor; quem o integra fornece a operação central autorizada. */
export function SeletorCadastroFinanceiro({base,secao,label,value,onChange,tipo='',podeCriar=false,criar}:{base:BaseCadastros;secao:SecaoCadastro;label:string;value:string;onChange:(id:string)=>void;tipo?:string;podeCriar?:boolean;criar?:(secao:SecaoCadastro,id:string,draft:Rascunho)=>Promise<void>}){
 const [busca,setBusca]=useState(''),[aberto,setAberto]=useState(false),[erro,setErro]=useState(''),[ocupado,setOcupado]=useState(false);
 const opcoes=buscarOpcoesCadastro(base,secao,busca,tipo),selecionado=base[secao].find(r=>r.id===value);
 if(selecionado&&!opcoes.some(o=>o.value===value))opcoes.unshift({value,label:selecionado.nome+(selecionado.ativo?'':' (inativo)')});
 return <div className="web-cadfin__form"><TextField label={`Buscar ${label.toLowerCase()}`} type="search" value={busca} onChange={e=>setBusca(e.target.value)}/><div className="web-cadfin__form-dupla"><SelectField label={label} value={value} onChange={e=>onChange(e.target.value)} options={[{value:'',label:'Selecionar'},...opcoes]}/>{podeCriar&&criar&&<Button variant="secondary" onClick={()=>{setErro('');setAberto(true);}}>+ Cadastrar</Button>}</div>{aberto&&podeCriar&&criar&&<EditorCadastro secao={secao} base={base} erro={erro} ocupado={ocupado} onClose={()=>setAberto(false)} onSave={async draft=>{if(ocupado)return;setOcupado(true);setErro('');const id=crypto.randomUUID();try{await criar(secao,id,draft);setBusca('');onChange(id);setAberto(false);}catch(e){setErro(e instanceof Error?e.message:'Cadastro não confirmado.');}finally{setOcupado(false);}}}/>}</div>;
}
