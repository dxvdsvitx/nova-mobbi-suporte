/** V121: política administrativa real, ainda SEM autorização para rota alternativa.
 * Não confundir autorização futura com saúde de infraestrutura. */
import {normalizarMotivo,HISTORICO_MAX} from './contingencia.model.mjs';
export const CAMINHO_CONTINGENCIA='infraestrutura/pedidosContingencia';
export const ROTA_ALTERNATIVA_HOMOLOGADA=false;
export const LIMITE_HISTORICO_REAL=HISTORICO_MAX;
const idValido=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
export function validarControleReal(d){
  if(!d||typeof d!=='object'||Object.keys(d).sort().join(',')!=='ativa,atorUid,atualizadoEm,eventoId,motivo,tipo,versao')return false;
  return typeof d.ativa==='boolean'&&Number.isSafeInteger(d.versao)&&d.versao>=1&&d.versao<=2147483647&&idValido(d.atorUid)&&idValido(d.eventoId)&&normalizarMotivo(d.motivo)===d.motivo&&!!d.motivo&&typeof d.atualizadoEm?.toMillis==='function'&&Number.isFinite(d.atualizadoEm.toMillis())&&
    (d.tipo==='inicializacao'?d.versao===1&&!d.ativa:d.tipo==='ativacao'?d.versao>=2&&d.ativa:d.tipo==='encerramento'&&d.versao>=2&&!d.ativa);
}
/** Inicializa OFF; ON exige autorização explícita do controle administrativo V126. */
export function planejarControleReal(atual,{versaoEsperada,ativa,motivo,atorUid,eventoId},permitirAtivacao=false){
  if(atual!==null&&!validarControleReal(atual))throw Error('Controle inválido. Solicite conferência administrativa.');
  if(!Number.isSafeInteger(versaoEsperada)||versaoEsperada!==(atual?.versao??0))throw Error('Controle alterado. Consulte novamente antes de confirmar.');
  if(typeof ativa!=='boolean')throw Error('Dados administrativos inválidos.');
  if(ativa&&(!atual||permitirAtivacao!==true))throw Error('Ativação bloqueada: inicialize OFF e habilite o controle administrativo.');
  if(atual&&atual.ativa===ativa)throw Error(ativa?'Contingência já ativada.':'Contingência já desativada.');
  const texto=normalizarMotivo(motivo);
  if(!texto||!idValido(atorUid)||!idValido(eventoId)||versaoEsperada>=2147483647)throw Error('Dados administrativos inválidos.');
  return {ativa,versao:versaoEsperada+1,tipo:atual?(ativa?'ativacao':'encerramento'):'inicializacao',motivo:texto,atorUid,eventoId};
}

// Histórico administrativo paginado: uma sexta entrada apenas comprova a próxima página.
export const HISTORICO_POR_PAGINA=5;
export function validarCursorHistorico(antesDe){
  if(antesDe!==undefined&&(!Number.isSafeInteger(antesDe)||antesDe<1||antesDe>2147483647))throw Error('Cursor do histórico inválido.');
}
export function paginarHistoricoReal(registros,antesDe){
  validarCursorHistorico(antesDe);
  if(!Array.isArray(registros)||registros.length>HISTORICO_POR_PAGINA+1||
    registros.some((r,i)=>!validarControleReal(r)||(i>0?registros[i-1].versao<=r.versao:antesDe!==undefined&&r.versao>=antesDe)))
    throw Error('Histórico inválido.');
  const visiveis=registros.slice(0,HISTORICO_POR_PAGINA);
  return {registros:visiveis,proximo:registros.length>HISTORICO_POR_PAGINA?visiveis.at(-1).versao:null};
}
