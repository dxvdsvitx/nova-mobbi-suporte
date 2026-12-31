import {useState} from 'react';
import {Button,SelectField,TextField} from '@mobbi/ui';
import {formatoValorPedido} from '../pedidos/pedidosFila.model.mjs';
import type {ClienteCar,SimulacaoRecebimentos} from './simulacao-recebimentos.mjs';
import type {AbaRecebimentos} from './recebimentos.service';

export function IconeClienteCar({tipo}:{tipo?:ClienteCar['tipo']}){
 return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{tipo==='juridica'?<><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18M3 22h18M10 22v-4h4v4M10 6h.01M14 6h.01M10 10h.01M14 10h.01M10 14h.01M14 14h.01"/></>:<><circle cx="12" cy="8" r="4"/><path d="M4 22v-2a8 8 0 0 1 16 0v2"/></>}</svg>;
}
const situacoes:{value:''|AbaRecebimentos;label:string}[]=[{value:'',label:'Todas'},{value:'pendentes',label:'A receber'},{value:'recebidos',label:'Recebidos'},{value:'estornos',label:'Estornos pendentes'},{value:'estornados',label:'Estornados'}];
export function CarClientes({simulacao,onConsultar,onAtualizar}:{simulacao:SimulacaoRecebimentos|null;onConsultar:(id:string)=>void;onAtualizar:()=>void}){
 const [busca,setBusca]=useState(''),[filtro,setFiltro]=useState(''),[pagina,setPagina]=useState(0);
 const q=busca.trim().toLocaleLowerCase('pt-BR');
 const clientes=simulacao?simulacao.clientes().filter(c=>`${c.nome} ${c.documento??''}`.toLocaleLowerCase('pt-BR').includes(q)).map(c=>({c,resumo:simulacao.resumo(null,c.id)})).filter(({resumo})=>!filtro||Boolean(resumo[filtro as AbaRecebimentos]?.quantidade)).sort((a,b)=>a.c.nome.localeCompare(b.c.nome,'pt-BR')):[];
 const paginaAtual=Math.min(pagina,Math.max(0,Math.ceil(clientes.length/10)-1));
 return <section className="web-financeiro__panel web-car__complementos"><header className="web-car__cabecalho"><div className="web-financeiro__panel-titulo"><h2>Histórico por cliente</h2><p>Acompanhe a relação financeira com seus clientes.</p></div><Button variant="quiet" disabled={!simulacao} onClick={onAtualizar}>Atualizar</Button></header>
 <div className="web-car__filtros"><TextField label="Buscar cliente" type="search" value={busca} onChange={e=>{setBusca(e.target.value);setPagina(0);}} placeholder="Nome ou documento do cliente" maxLength={120}/><SelectField label="Situação" value={filtro} options={situacoes} onChange={e=>{setFiltro(e.target.value);setPagina(0);}}/></div>
 <div className="web-financeiro__contexto"><small>{clientes.length} {clientes.length===1?'cliente':'clientes'}</small><small>Ordem alfabética</small></div>
 <div className="web-car__diretorio" aria-label="Clientes e resumos financeiros">{clientes.length>0&&<div className="web-car__diretorio-cabecalho"><span>Cliente</span><span>A receber</span><span>Recebidos (30 dias)</span><span>Ações</span></div>}{clientes.slice(paginaAtual*10,paginaAtual*10+10).map(({c,resumo})=><article className="web-car__diretorio-linha" key={c.id}>
 <div className="web-financeiro__identidade"><span className="web-financeiro__ticket"><IconeClienteCar tipo={c.tipo}/></span><div className="web-car__diretorio-nome"><strong>{c.nome}</strong>{c.tipo&&<small>{c.tipo==='juridica'?'Pessoa jurídica':'Pessoa física'}</small>}{c.documento&&<small>{c.documento}</small>}</div></div>
 <div className="web-car__diretorio-total"><small>A receber</small><strong>{formatoValorPedido(resumo.pendentes.totalCentavos)}</strong></div>
 <div className="web-car__diretorio-total"><small>Recebidos (30 dias)</small><strong>{formatoValorPedido(resumo.recebidos.totalCentavos)}</strong></div>
 <div className="web-car__diretorio-acao"><Button variant="quiet" onClick={()=>onConsultar(c.id)} aria-label={`Consultar ${c.nome}`}>Consultar</Button></div>
 </article>)}</div>
 {!clientes.length&&<div className="web-financeiro__empty"><span className="web-financeiro__empty-icone"><IconeClienteCar/></span><strong>{simulacao?'Nenhum cliente encontrado.':'Nenhum cliente simulado.'}</strong><small>{simulacao?'Ajuste a busca ou os filtros.':'Visualização local sem consulta ou alteração de dados reais.'}</small></div>}
 {clientes.length>10&&<nav className="web-financeiro__paginacao" aria-label="Paginação de clientes"><small>Página {paginaAtual+1}</small><div><Button variant="secondary" disabled={!paginaAtual} onClick={()=>setPagina(paginaAtual-1)}>Anterior</Button><Button variant="secondary" disabled={(paginaAtual+1)*10>=clientes.length} onClick={()=>setPagina(paginaAtual+1)}>Próxima</Button></div></nav>}
 </section>;
}
