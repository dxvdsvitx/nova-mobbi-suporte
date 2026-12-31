/** V138: apresentação e tentativa de caixa. Sem SDK, persistência ou acesso de rede. */
export function pilotoCaixaHabilitado(config,tenant,uid,papel){
  return config.dev===true && config.ativo==='1' && ((config.criacao==='0' && config.numeracao==='0') || (config.integracao==='1' && config.criacao==='1' && config.numeracao==='1')) && typeof tenant==='string' && tenant.length>0 && typeof uid==='string' && uid.length>0 && config.tenant===tenant && config.uid===uid && papel==='responsavel';
}
export function conferirParCaixa(controle,sessao){
  if(controle===null && sessao===null)return {controle,sessao};
  if(!controle||!sessao||controle.sessaoId!==sessao.sessaoId||controle.situacao!==sessao.situacao||controle.versao!==sessao.versaoAbertura+(sessao.situacao==='fechado'?1:0))throw Error('O caixa mudou durante a consulta. Consulte novamente.');
  return {controle,sessao};
}
export function tentativaCaixaReal(par,acao,gerarId){
  conferirParCaixa(par.controle,par.sessao);
  if(acao==='abrir'&&par.controle?.situacao!=='aberto')return {sessaoId:gerarId(),versaoEsperada:par.controle?.versao??0};
  if(acao==='fechar'&&par.controle?.situacao==='aberto'&&par.sessao?.ultimoNumeroPedido===0)return {sessaoId:par.controle.sessaoId,versaoEsperada:par.controle.versao};
  throw Error('Operação indisponível. Consulte o caixa novamente.');
}
export function apresentarCaixaReal(par,uid,nome){
  const s=par.sessao;if(!s)return {atual:null,historico:[],proximoId:0};
  const rotulo=id=>id===uid?(nome.trim()||'Responsável principal'):'Responsável registrado';
  const item={id:s.sessaoId,abertoEm:s.abertoEm.toMillis(),abertoPor:rotulo(s.abertoPorUid),fechadoEm:s.fechadoEm?.toMillis()??null,fechadoPor:s.fechadoPorUid?rotulo(s.fechadoPorUid):null};
  return {atual:s.situacao==='aberto'?item:null,historico:s.situacao==='fechado'?[item]:[],proximoId:0};
}
