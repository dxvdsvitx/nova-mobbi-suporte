/** V134 — ação manual e finita; nenhuma fila automática nem repetição de erro. */
export const TAMANHO_PAGINA_PENDENCIAS=16;
export const LIMITE_EXECUCAO=100;
const id=/^[A-Za-z0-9_-]{1,128}$/;
const pedido=/^p_[a-f0-9]{48}$/;
export function identificarPendencia(path,d,estado='pendente'){
  const p=typeof path==='string'?path.split('/'):[];
  if(p.length!==4||p[0]!=='estabelecimentos'||p[2]!=='pedidosContingencia'||!id.test(p[1])||!pedido.test(p[3])||d?.estabelecimentoId!==p[1]||d.estadoConciliacao!==estado||!['pendente','divergente'].includes(estado)||(estado==='pendente'?d.conciliacao!==undefined:d.conciliacao?.situacao!=='divergente'))throw Error('Pendência inconsistente. Confira o registro individual.');
  return {estabelecimentoId:p[1],pedidoId:p[3],path,...(estado==='divergente'?{codigo:typeof d.conciliacao.codigo==='string'?d.conciliacao.codigo.slice(0,80):''}:{})};
}
export function agruparPendencias(linhas){
  const grupos=new Map();
  for(const l of linhas){const g=grupos.get(l.estabelecimentoId)??{estabelecimentoId:l.estabelecimentoId,quantidade:0};g.quantidade++;grupos.set(l.estabelecimentoId,g);}
  return [...grupos.values()];
}
export async function executarLotePendencias({listar,processar,progresso=()=>{},interromper=()=>false,limite=LIMITE_EXECUCAO}){
  if(!Number.isSafeInteger(limite)||limite<1||limite>LIMITE_EXECUCAO)throw Error('Limite inválido.');
  let conciliados=0,divergentes=0;const vistos=new Set();
  const total=()=>conciliados+divergentes;
  const resultado=(estado)=>({estado,conciliados,divergentes});
  while(total()<limite){
    if(interromper())return resultado('pausado');
    const pagina=await listar();
    if(!Array.isArray(pagina)||pagina.length>TAMANHO_PAGINA_PENDENCIAS)throw Error('Página inválida.');
    if(!pagina.length)return resultado('concluido');
    for(const p of pagina){
      if(interromper()||total()>=limite)return resultado('pausado');
      if(vistos.has(p.path))throw Error('A pendência não saiu do índice. Consulte antes de continuar.');
      vistos.add(p.path);
      const r=await processar(p);
      if(r?.pedidoId!==p.pedidoId||!['conciliado','divergente'].includes(r.situacao))throw Error('Resultado não confirmado.');
      if(r.situacao==='conciliado')conciliados++;else divergentes++;
      progresso({conciliados,divergentes});
    }
  }
  // Limite de consumo por acionamento; nada será iniciado sozinho.
  return resultado('pausado');
}
