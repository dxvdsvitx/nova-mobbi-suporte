import {pendentesAceite} from '../pedidos/politicaToques.model.mjs';
import {vinculoCicloPedido} from './cicloVida.model.mjs';
import {DISPAROS} from './catalogo.model.mjs';
import {descreverPedidoAviso} from './apresentacao.model.mjs';
const estados=['novo','confirmado','finalizado','cancelado'];
export const LIMITE_AVISOS=50;
const LIMITE_CONHECIDOS=512;
// Somente páginas iniciais confirmadas; nunca páginas avulsas ou fixtures DEV.
// Transições exigem uma versão anterior conhecida. Uma entrada no limite não é evento.
export function criarDetectorPedidos({agora=()=>Date.now(),exibirValores=false}={}){
 let pronto=false,inicio=0,maiorCriacao=0;
 const conhecidos=new Map();
 function limpar(){pronto=false;inicio=0;maiorCriacao=0;conhecidos.clear();}
 function atualizar(filas){
  if(!estados.every(s=>filas[s]&&!filas[s].carregando&&!filas[s].erro)){limpar();return {eventos:[],resolvidos:[],pronto:false,novos:null};}
  const atuais=new Map();
  for(const s of estados)for(const p of filas[s].pedidos.slice(0,15)){
   if(p.situacao!==s||!Number.isSafeInteger(p.versao)||p.versao<1)continue;
   if(!atuais.has(p.id)||atuais.get(p.id).versao<p.versao)atuais.set(p.id,p);
  }
  const eventos=[],resolvidos=[];
  const limiteAnterior=maiorCriacao;
  for(const p of atuais.values()){
   const anterior=conhecidos.get(p.id);
   if(anterior&&anterior.versao>=p.versao)continue;
   if(pronto){
    if(anterior?.situacao==='novo'&&p.situacao!=='novo')resolvidos.push(p.id);
    let tipo=null;
    if(anterior&&p.versao===anterior.versao+1){
     if(p.situacao==='finalizado'&&anterior.situacao==='confirmado')tipo='finalizado';
     if(p.situacao==='cancelado'&&['novo','confirmado'].includes(anterior.situacao))tipo='cancelado';
    }else if(!anterior&&p.situacao==='novo'&&p.versao===1&&Number.isFinite(p.criadoEmMs)&&p.criadoEmMs>Math.max(inicio,limiteAnterior))tipo='novo';
    if(tipo&&Number.isFinite(tipo==='novo'?p.criadoEmMs:p.atualizadoEmMs)){
     const d=DISPAROS[tipo];eventos.push({id:`${d.codigo}:${p.id}:${p.versao}`,pedidoId:p.id,cicloVida:vinculoCicloPedido(p.caixaSessaoId??null),tipo,codigo:d.codigo,data:tipo==='novo'?p.criadoEmMs:p.atualizadoEmMs,descricao:descreverPedidoAviso(p,exibirValores),referencia:Number.isInteger(p.numeroPedido)?`Pedido nº ${String(p.numeroPedido).padStart(3,'0')}`:`Pedido · ${p.id.slice(-8).toUpperCase()}`});
    }
   }
   conhecidos.delete(p.id);conhecidos.set(p.id,{versao:p.versao,situacao:p.situacao});
   if(Number.isFinite(p.criadoEmMs))maiorCriacao=Math.max(maiorCriacao,p.criadoEmMs);
  }
  while(conhecidos.size>LIMITE_CONHECIDOS)conhecidos.delete(conhecidos.keys().next().value);
  if(!pronto){inicio=agora();pronto=true;}
  return {eventos:eventos.sort((a,b)=>a.data-b.data),resolvidos,pronto:true,novos:pendentesAceite(filas.novo)};
 }
 return {atualizar,limpar};
}
export function atualizarAvisos(anteriores,resultado,destinos){
 if(!resultado.pronto)return [];
 const resolvidos=new Set(resultado.resolvidos);
 const mapa=new Map(anteriores.filter(a=>destinos[DISPAROS[a.tipo].destino]&&!(a.tipo==='novo'&&resolvidos.has(a.pedidoId))).map(a=>[a.id,a]));
 for(const e of resultado.eventos)if(destinos[DISPAROS[e.tipo].destino]&&!mapa.has(e.id))mapa.set(e.id,{...e,lida:false});
 return [...mapa.values()].sort((a,b)=>b.data-a.data).slice(0,LIMITE_AVISOS);
}
