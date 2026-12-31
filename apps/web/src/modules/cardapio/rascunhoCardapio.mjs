/** Proteção local do cadastro em andamento contra recarga de aba.
 * Sem timers de rede, Firestore ou sincronização: somente sessionStorage desta aba.
 */
export const RASCUNHO_IDADE_MAX_MS = 24 * 60 * 60 * 1000;
export function chaveRascunhoCardapio(uid, estabelecimentoId, identificador) {
  if (![uid,estabelecimentoId,identificador].every(v=>typeof v==='string'&&v.length>0)) throw new Error('Identificação do rascunho incompleta.');
  return `mobbi:cardapio:rascunho:v1:${uid}:${estabelecimentoId}:${identificador}`;
}
export function codificarRascunhoCardapio(modalidade,draft,agora=Date.now()) {
  if (!['unico','variavel'].includes(modalidade) || !draft || typeof draft!=='object') return null;
  const texto=JSON.stringify({versao:1,em:agora,modalidade,draft});
  return texto.length<=400000?texto:null;
}
export function lerRascunhoCardapio(texto,agora=Date.now()) {
  try {
    if (!texto || texto.length>400000) return null;
    const reg=JSON.parse(texto);
    if (reg?.versao!==1 || !Number.isSafeInteger(reg.em) || reg.em>agora || agora-reg.em>RASCUNHO_IDADE_MAX_MS) return null;
    if (!['unico','variavel'].includes(reg.modalidade)) return null;
    const d=reg.draft;
    if (!d || !['menu','produto'].includes(d.tipo) || !['nome','categoriaId','descricao','preco','codigoBarras','imagemUrl'].every(k=>typeof d[k]==='string'))return null;
    if (!Array.isArray(d.perguntas)||!Array.isArray(d.variacoes)||!Array.isArray(d.opcoesVariacao))return null;
    return {modalidade:reg.modalidade,draft:d};
  }catch{return null;}
}
