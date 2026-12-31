/** Executor de lote por SDK. Usado pela homologação integrada; ainda não ligado às rotas Web.
 * As Rules, não este módulo, são a autoridade. Não faz fallback, retry automático
 * ou fila offline. Em erro de commit, o chamador preserva a tentativa.
 */
const tipos=new Set(['criar','atualizar','substituir_existente']);
export async function executarLoteContingenciaSDK({db,tenant,doc,runTransaction,serverTimestamp,planejar,conferirSessao=()=>{}}){
 if(typeof tenant!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(tenant))throw Error('Tenant inválido.');
 conferirSessao();
 return runTransaction(db,async tx=>{
  const lote=await planejar(tx);
  if(!lote||!['lote_simulado','transicao_simulada','conferir_existente'].includes(lote.tipo)||!Array.isArray(lote.escritas))throw Error('Lote inválido.');
  if(lote.tipo==='conferir_existente'){
   if(lote.escritas.length!==0)throw Error('Repetição inconsistente.');
   // Não confirma um registro existente sem conferência integral pelo chamador.
   conferirSessao();return lote;
  }
  const extras=lote.escritas.filter(w=>w.caminho===`estabelecimentos/${tenant}/deliveryContingencia/${lote.pedidoId}`).length;
  const aux=lote.escritas.filter(w=>['deliveryEntregas','deliveryOperacional'].some(c=>w.caminho===`estabelecimentos/${tenant}/${c}/${lote.pedidoId}`)).length;
  if(extras>1||aux!==0&&aux!==2||aux&&extras||(lote.tipo==='lote_simulado'&&(aux||lote.escritas.length!==7+extras))||(lote.tipo==='transicao_simulada'&&![6,7,8].includes(lote.escritas.length-extras-aux)))throw Error('Lote incompleto.');
  const vistos=new Set(),prefixo=`estabelecimentos/${tenant}/`;
  const preparado=lote.escritas.map(w=>{
   if(typeof w.caminho!=='string'||!w.caminho.startsWith(prefixo)||w.caminho.split('/').some(s=>!s||s==='.'||s==='..')||vistos.has(w.caminho)||!tipos.has(w.operacao)||!w.dados||typeof w.dados!=='object'||Array.isArray(w.dados)||!Array.isArray(w.temposServidor)||w.temposServidor.some(k=>!['criadoEm','atualizadoEm'].includes(k)||!Object.hasOwn(w.dados,k)))throw Error('Escrita inválida.');
   vistos.add(w.caminho);const dados={...w.dados};for(const k of w.temposServidor)dados[k]=serverTimestamp();
   return {ref:doc(db,w.caminho),dados,operacao:w.operacao};
  });
  conferirSessao();
  for(const w of preparado){if(w.operacao==='atualizar')tx.update(w.ref,w.dados);else tx.set(w.ref,w.dados);}
  return lote;
 },{maxAttempts:1});
}
