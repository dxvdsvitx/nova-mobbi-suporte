// Política operacional separada do player. Repetição de finalizados só será
// liberada quando Pagamentos fornecer um encerramento de cobrança real.
export function modoSomReal(tipo,modo){return tipo==='finalizado'?'uma-vez':modo;}
// A consulta inicial confirmada de Novos (limitada, SEM filtro visual) já
// distingue zero de pelo menos um, inclusive quando há outras páginas.
export function pendentesAceite(fila){
 if(!fila||fila.carregando||fila.erro||!Array.isArray(fila.pedidos))return null;
 if(fila.mais&&!fila.pedidos.length)return null; // estado incoerente: não afirmar zero
 return fila.pedidos.length;
}
// Política de canal único. Coalesce finalizações concorrentes que aguardam
// o bip de novos, sem criar uma fila ilimitada de sons atrasados.
export function criarPoliticaToques(){
 const ultimos={novo:'',finalizado:''};let finalizadoAguardando=false,novosConfirmados=false;
 function atualizar({ativo,pendentesNovos,evento,eventos,config,novoTocando}){
  const recebidos=eventos??(evento?[evento]:[]);
  if(!ativo||pendentesNovos===null){novosConfirmados=false;for(const e of recebidos)ultimos[e.tipo]=e.id;finalizadoAguardando=false;return {pararNovos:true,pararFinalizados:true,tocar:null};}
  const pararNovos=!config.novo.ativo||pendentesNovos===0;
  const pararFinalizados=!config.finalizado.ativo;
  if(pararFinalizados)finalizadoAguardando=false;
  // Pendência atual não é replay histórico. Somente a primeira confirmação
  // de cada período autorizado dispara pelo resumo; chegadas posteriores
  // continuam pelo evento deduplicado, mesmo se o resumo chegar primeiro.
  const retomarNovos=!novosConfirmados&&!pararNovos&&!novoTocando;
  novosConfirmados=config.novo.ativo;
  let tocar=retomarNovos?'novo':null;
  for(const e of recebidos){
   if(e.id===ultimos[e.tipo])continue;ultimos[e.tipo]=e.id;
   if(e.tipo==='novo'&&!pararNovos)tocar='novo';
   if(e.tipo==='finalizado'&&!pararFinalizados)finalizadoAguardando=true;
  }
  if(!tocar&&finalizadoAguardando&&(!novoTocando||pararNovos)){tocar='finalizado';finalizadoAguardando=false;}
  return {pararNovos,pararFinalizados,tocar};
 }
 return {atualizar};
}
