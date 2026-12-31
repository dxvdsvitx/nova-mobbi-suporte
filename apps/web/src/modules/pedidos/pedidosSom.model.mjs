/** Preferências sonoras locais para homologação; não são permissões nem dados de pedidos. */
export const SOM_PEDIDOS_PADRAO = Object.freeze({
  novo: Object.freeze({ativo:true,modo:'repetir'}),
  finalizado: Object.freeze({ativo:true,modo:'uma-vez'})
});
/** Pausa após o fim do WAV de conclusão; não altera o bip original de chegada. */
export const ATRASO_REPETICAO_FINALIZADO_MS=3000;
/** `null`: sem repetição; `0`: laço nativo; 3000: nova reprodução temporizada. */
export function atrasoRepeticaoSom(tipo,modo){
  if(modo!=='repetir')return null;
  if(tipo==='novo')return 0;
  if(tipo==='finalizado')return ATRASO_REPETICAO_FINALIZADO_MS;
  return null;
}
export const SOM_PEDIDOS_ARQUIVOS = Object.freeze({
  novo:'/audio/mobbi-novo-pedido.wav',
  finalizado:'/audio/mobbi-pedido-finalizado.wav'
});
export function normalizarPreferenciasSom(valor) {
  const objeto = valor && typeof valor==='object' && !Array.isArray(valor) ? valor : {};
  const saida={};
  for(const tipo of ['novo','finalizado']){
    const recebido=objeto[tipo] && typeof objeto[tipo]==='object' ? objeto[tipo] : {};
    saida[tipo]={
      ativo: typeof recebido.ativo==='boolean'?recebido.ativo:SOM_PEDIDOS_PADRAO[tipo].ativo,
      modo: recebido.modo==='repetir'||recebido.modo==='uma-vez'?recebido.modo:SOM_PEDIDOS_PADRAO[tipo].modo
    };
  }
  return saida;
}
export function chavePreferenciasSom(usuarioId, estabelecimentoId){
  const seguro=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
  return seguro(usuarioId)&&seguro(estabelecimentoId)?`mobbi:pedidos:som:v1:${usuarioId}:${estabelecimentoId}`:null;
}
/** Eventos apenas de mudanças RECENTES; snapshot inicial/histórico nunca gera som.
 * Futura integração da fila deve fornecer 'inicial' e transição confiável.
 */
export function tipoSomParaMudanca({inicial=false,adicionado=false,anterior=null,atual}={}){
  if(inicial)return null;
  if(adicionado && atual==='novo')return 'novo';
  if(!adicionado && anterior && anterior!=='finalizado' && atual==='finalizado')return 'finalizado';
  return null;
}
