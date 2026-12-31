/** Consulta por demanda e recuperação por estabelecimento; nenhum agendamento. */
import {TAMANHO_PAGINA_PENDENCIAS,LIMITE_EXECUCAO} from './reconciliacao-lote.model.mjs';
export const LIMITE_CONSULTA=1600;
const LIMITE_INDEXADO=20000;
export async function coletarPedidos(listar){
 const linhas=[],vistos=new Set();let cursor;
 while(true){
  const pagina=await listar(cursor);
  if(!Array.isArray(pagina)||pagina.length>TAMANHO_PAGINA_PENDENCIAS)throw Error('Página de pedidos inválida.');
  for(const p of pagina){if(vistos.has(p.path))throw Error('Consulta de pedidos inconsistente. Consulte novamente.');vistos.add(p.path);linhas.push(p);}
  if(linhas.length>LIMITE_INDEXADO)throw Error('Consulta indexada excede 20.000 pedidos. Use a consulta individual; nenhum total parcial será apresentado.');
  if(pagina.length<TAMANHO_PAGINA_PENDENCIAS)return linhas;
  cursor=pagina.at(-1).path;
 }
}
// Consulta individual explícita mantém a recuperação de pedidos anteriores ao índice.
export async function coletarPedidosIndividuais(listar,tenant,estado){
 const linhas=[],vistos=new Set();let cursor;
 while(true){
  const pagina=await listar(cursor);
  if(!Array.isArray(pagina)||pagina.length>TAMANHO_PAGINA_PENDENCIAS)throw Error('Página de pedidos inválida.');
  for(const p of pagina){if(vistos.has(p.pedidoId)||!/^p_[a-f0-9]{48}$/.test(p.pedidoId))throw Error('Histórico de pedidos inconsistente. Confira o registro.');vistos.add(p.pedidoId);if(p.estado===estado)linhas.push({estabelecimentoId:tenant,pedidoId:p.pedidoId,path:`estabelecimentos/${tenant}/pedidosContingencia/${p.pedidoId}`,codigo:p.codigo});}
  if(vistos.size>LIMITE_CONSULTA)throw Error('Histórico individual excede 1.600 pedidos. Nenhum total parcial será apresentado.');
  if(pagina.length<TAMANHO_PAGINA_PENDENCIAS)return linhas;
  cursor=pagina.at(-1).pedidoId;
 }
}
export function agruparOperacional(pedidos,diario,filtro,tenant='',caixas=[]){
 const grupos=new Map();
 function grupo(id){if(!grupos.has(id))grupos.set(id,{id,pedidos:[],caixas:[],financeiro:[],limiteFinanceiro:0});return grupos.get(id);}
 for(const p of pedidos)if(!tenant||p.estabelecimentoId===tenant)grupo(p.estabelecimentoId).pedidos.push(p);
 if(diario&&filtro==='pendente'&&caixas.length&&(!tenant||diario.tenant===tenant))grupo(diario.tenant).caixas=caixas;
 if(diario&&(!tenant||diario.tenant===tenant)){
  const linhas=diario.linhas.filter(l=>l.estado===filtro);
  if(linhas.length){const g=grupo(diario.tenant);g.financeiro=linhas;const primeira=diario.linhas.findIndex(l=>l.estado==='divergente');g.limiteFinanceiro=primeira<0?linhas.length:primeira;}
 }
 return [...grupos.values()].sort((a,b)=>a.id.localeCompare(b.id));
}
/** Snapshot finito: os totais não crescem durante a execução. */
export function criarProgressoOperacional(grupos){
 const modulos=Object.create(null);let total=0;
 const contar=(m,n)=>{const c=modulos[m]??={total:0,conciliados:0,divergentes:0,bloqueados:0};c.total+=n;total+=n;};
 contar('pedidos',0);contar('caixas',0);for(const m of ['cadastros','car','cap','cem','cf','pedido'])contar(m,0);
 for(const g of grupos){contar('pedidos',g.pedidos.length);contar('caixas',g.caixas?.length??0);for(const l of g.financeiro)contar(l.modulo,1);}
 return {estado:'processando',total,conciliados:0,divergentes:0,bloqueados:0,estabelecimentoId:null,modulos};
}
/** Pedidos primeiro; uma divergência bloqueia a sequência financeira do próprio estabelecimento.
 * Um único acionamento pode percorrer lotes do snapshot. Sem retry de resposta incerta. */
export async function conciliarOperacional({grupos,processarPedido,processarCaixa,processarFinanceiro,temDivergenciaPedido,interromper=()=>false,progresso=()=>{},limite=LIMITE_EXECUCAO,continuarLotes=false,validarLote=async()=>{}}){
 if(!Number.isSafeInteger(limite)||limite<1||limite>LIMITE_EXECUCAO)throw Error('Limite inválido.');
 const dados=criarProgressoOperacional(grupos),vistos=new Set();let lote=0;
 const r=estado=>({...dados,estado,modulos:Object.fromEntries(Object.entries(dados.modulos).map(([m,c])=>[m,{...c}]))});
 const emitir=()=>progresso(r('processando'));
 function registrar(m,c,n=1){dados[c]+=n;dados.modulos[m][c]+=n;}
 function bloquear(ls){for(const l of ls)registrar(l.modulo,'bloqueados');emitir();}
 function conferir(chave){if(vistos.has(chave))throw Error('Operação repetida na consulta.');vistos.add(chave);}
 async function podeProcessar(){
  if(interromper())return false;
  if(lote>=limite){if(!continuarLotes)return false;await validarLote();lote=0;}
  return !interromper();
 }
 emitir();
 for(const g of grupos){
  if(interromper())return r('pausado');dados.estabelecimentoId=g.id;emitir();
  let divergencia=false;
  for(const p of g.pedidos){
   if(!await podeProcessar())return r('pausado');if(p.estabelecimentoId!==g.id)throw Error('Pedido fora do estabelecimento.');conferir(p.path);
   const v=await processarPedido(p);if(v?.pedidoId!==p.pedidoId||!['conciliado','divergente'].includes(v.situacao))throw Error('Resultado de pedido indeterminado.');
   lote++;if(v.situacao==='conciliado')registrar('pedidos','conciliados');else{registrar('pedidos','divergentes');divergencia=true;}emitir();
  }
  if(interromper())return r('pausado');
  const caixas=g.caixas??[];
  // A liquidação pertence ao instante original. Só então o fechamento
  // pode materializar os totais históricos, sem incorporar recebimentos posteriores.
  if(g.financeiro.length&&(divergencia||g.limiteFinanceiro===0||await temDivergenciaPedido(g.id))){bloquear(g.financeiro);divergencia=true;}
  else {
   const n=Math.min(g.financeiro.length,g.limiteFinanceiro);
   if(n<g.financeiro.length)divergencia=true;
   bloquear(g.financeiro.slice(n));
   for(let i=0;i<n;i++){
    if(!await podeProcessar())return r('pausado');const l=g.financeiro[i];conferir(`${g.id}/financeiro/${l.id}`);
    if(l.estado!=='pendente')throw Error('Divergência exige revisão explícita.');
    const v=await processarFinanceiro(g.id,l);if(v?.id!==l.id||!['aplicada','divergente'].includes(v.estado))throw Error('Resultado financeiro indeterminado.');
    lote++;if(v.estado==='aplicada')registrar(l.modulo,'conciliados');else{registrar(l.modulo,'divergentes');bloquear(g.financeiro.slice(i+1,n));divergencia=true;break;}emitir();
   }
  }
  if(caixas.length){
   if(divergencia||await temDivergenciaPedido(g.id)){registrar('caixas','bloqueados',caixas.length);emitir();}
   else for(const caixa of caixas){
    if(!await podeProcessar())return r('pausado');conferir(`${g.id}/caixas/${caixa.sessaoId}`);
    const v=await processarCaixa(g.id,caixa);
    if(v?.sessaoId!==caixa.sessaoId||!['conciliado','bloqueado'].includes(v.situacao))throw Error('Fechamento indeterminado.');
    lote++;registrar('caixas',v.situacao==='conciliado'?'conciliados':'bloqueados');emitir();
   }
  }
 }
 return r('concluido');
}
