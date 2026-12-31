// Contrato de domínio, sem I/O. O chamador futuro deve receber o evento
// AUTORITATIVO da mesma transação que fecha o caixa/resolve a pendência.
// Três categorias: condicional, por-caixa (por-ciclo) e persistente.
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const chave=v=>typeof v==='string'&&v.length>0&&v.length<=256&&v.trim()===v;
export function vinculoCicloPedido(caixaSessaoId=null){
 if(caixaSessaoId!==null&&(typeof caixaSessaoId!=='string'||!UUID.test(caixaSessaoId)))throw Error('Sessão de caixa inválida no aviso.');
 return {natureza:'por-ciclo',caixaSessaoId};
}
// Nome canônico da categoria "por caixa" (mesma identidade caixaSessaoId).
export function vinculoPorCaixa(caixaSessaoId){
 if(typeof caixaSessaoId!=='string'||!UUID.test(caixaSessaoId))throw Error('Sessão de caixa inválida no aviso.');
 return {natureza:'por-caixa',caixaSessaoId};
}
export function vinculoCondicional(secao,condicaoId,{cienciaEncerra=false}={}){
 if(!chave(secao)||!chave(condicaoId))throw Error('Identidade de condição inválida.');
 return {natureza:'condicional',secao,condicaoId,cienciaEncerra:cienciaEncerra===true};
}
export function vinculoPendencia(secao,pendenciaId){
 if(!chave(secao)||!chave(pendenciaId))throw Error('Identidade de pendência inválida.');
 return {natureza:'persistente',secao,pendenciaId};
}
export function categoriaDoVinculo(vinculo){
 if(!vinculo)return null;
 if(vinculo.natureza==='condicional')return 'condicional';
 if(vinculo.natureza==='por-caixa'||vinculo.natureza==='por-ciclo')return 'por-caixa';
 if(vinculo.natureza==='persistente')return 'persistente';
 return null;
}
// Não aceitar ausência de vínculo como coringa. Legados aguardam regularização.
// Apenas seleciona identidades elegíveis; não autoriza nem executa exclusão.
export function encerraAviso(vinculo,tenant,event){
 if(!chave(tenant)||event?.estabelecimentoId!==tenant||!vinculo)return false;
 if(vinculo.natureza==='por-ciclo'||vinculo.natureza==='por-caixa')return event.tipo==='caixa-fechado'&&typeof vinculo.caixaSessaoId==='string'&&UUID.test(vinculo.caixaSessaoId)&&event.caixaSessaoId===vinculo.caixaSessaoId;
 if(vinculo.natureza==='persistente')return event.tipo==='pendencia-resolvida'&&chave(vinculo.secao)&&chave(vinculo.pendenciaId)&&event.secao===vinculo.secao&&event.pendenciaId===vinculo.pendenciaId;
 if(vinculo.natureza==='condicional'){
  if(!chave(vinculo.secao)||!chave(vinculo.condicaoId)||event.secao!==vinculo.secao||event.condicaoId!==vinculo.condicaoId)return false;
  if(event.tipo==='condicao-encerrada')return true;
  if(event.tipo==='ciencia')return vinculo.cienciaEncerra===true;
  return false;
 }
 return false;
}