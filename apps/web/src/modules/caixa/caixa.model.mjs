/** V135 — fundação operacional. Não contém dinheiro, pagamentos ou alterações de pedidos. */
const ID=/^[A-Za-z0-9_-]{1,128}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const MAX=2147483647;
const versao=v=>Number.isInteger(v)&&v>=0&&v<=MAX;
const estado=v=>v==='aberto'||v==='fechado';
const instante=v=>v&&typeof v.toMillis==='function'&&Number.isFinite(v.toMillis());
const chaves=(d,ks)=>d&&typeof d==='object'&&Object.keys(d).length===ks.length&&ks.every(k=>Object.hasOwn(d,k));
export class FalhaCaixa extends Error {constructor(codigo,mensagem){super(mensagem);this.name='FalhaCaixa';this.codigo=codigo;}}
const falhar=(c,m)=>{throw new FalhaCaixa(c,m);};
export function validarContextoCaixa(tenant,uid){if(!ID.test(tenant??'')||typeof tenant!=='string'||!ID.test(uid??'')||typeof uid!=='string')falhar('contexto_invalido','Contexto do caixa inválido.');}
export function validarTentativaCaixa(a){if(!a||typeof a.sessaoId!=='string'||!UUID.test(a.sessaoId)||!versao(a.versaoEsperada))falhar('tentativa_invalida','Tentativa de caixa inválida.');}
export function caminhosCaixa(tenant,sessaoId){if(typeof tenant!=='string'||!ID.test(tenant)|| (sessaoId!==undefined&&(typeof sessaoId!=='string'||!UUID.test(sessaoId))))falhar('contexto_invalido','Identificador inválido.');const base=`estabelecimentos/${tenant}`;return {controle:`${base}/caixaControle/atual`,colecao:`${base}/caixas`,...(sessaoId===undefined?{}:{sessao:`${base}/caixas/${sessaoId}`})};}
export function validarControleCaixa(d){if(d===null)return null;if(!chaves(d,['sessaoId','situacao','versao','atualizadoEm'])||typeof d.sessaoId!=='string'||!UUID.test(d.sessaoId)||!estado(d.situacao)||!versao(d.versao)||d.versao<1||!instante(d.atualizadoEm))falhar('controle_invalido','Controle do caixa inconsistente.');return d;}
export function validarSessaoCaixa(d,tenant,id){if(!chaves(d,['estabelecimentoId','sessaoId','versaoAbertura','situacao','abertoEm','abertoPorUid','fechadoEm','fechadoPorUid','ultimoNumeroPedido',...(d&&Object.hasOwn(d,'ultimoPedidoId')?['ultimoPedidoId']:[])])|| (d&&Object.hasOwn(d,'ultimoPedidoId')&&(!/^p_[a-f0-9]{48}$/.test(d.ultimoPedidoId)||d.ultimoNumeroPedido<1))||d.estabelecimentoId!==tenant||d.sessaoId!==id||!UUID.test(id)||!versao(d.versaoAbertura)||d.versaoAbertura<1||!estado(d.situacao)||!instante(d.abertoEm)||typeof d.abertoPorUid!=='string'||!ID.test(d.abertoPorUid)||!versao(d.ultimoNumeroPedido)||!(d.situacao==='aberto'?d.fechadoEm===null&&d.fechadoPorUid===null:instante(d.fechadoEm)&&d.fechadoEm.toMillis()>=d.abertoEm.toMillis()&&typeof d.fechadoPorUid==='string'&&ID.test(d.fechadoPorUid)))falhar('sessao_invalida','Sessão de caixa inconsistente.');return d;}
export function planejarAberturaCaixa({tenant,uid,tentativa,controle,sessao,agora}){
  validarContextoCaixa(tenant,uid);validarTentativaCaixa(tentativa);validarControleCaixa(controle);
  const {sessaoId,versaoEsperada}=tentativa;
  if(sessao!==null){validarSessaoCaixa(sessao,tenant,sessaoId);if(sessao.abertoPorUid!==uid||sessao.versaoAbertura!==versaoEsperada+1||!controle||controle.versao<sessao.versaoAbertura||(controle.sessaoId===sessaoId&&(controle.situacao!==sessao.situacao||controle.versao!==sessao.versaoAbertura+(sessao.situacao==='fechado'?1:0)))||(controle.sessaoId!==sessaoId&&sessao.situacao!=='fechado'))falhar('conflito_tentativa','Tentativa de abertura incompatível.');return {repetido:true,sessaoId,situacao:sessao.situacao,versao:sessao.versaoAbertura};}
  if((controle?.versao??0)!==versaoEsperada)falhar('versao_alterada','O caixa mudou. Consulte novamente.');
  if(controle?.situacao==='aberto')falhar('caixa_aberto','Já existe um caixa aberto.');
  if(versaoEsperada>=MAX-1)falhar('limite_versao','Limite de sessões atingido.');
  const versao=versaoEsperada+1;
  return {repetido:false,sessaoId,situacao:'aberto',versao,controle:{sessaoId,situacao:'aberto',versao,atualizadoEm:agora},sessao:{estabelecimentoId:tenant,sessaoId,versaoAbertura:versao,situacao:'aberto',abertoEm:agora,abertoPorUid:uid,fechadoEm:null,fechadoPorUid:null,ultimoNumeroPedido:0}};
}
export function planejarFechamentoCaixa({tenant,uid,tentativa,controle,sessao,agora}){
  validarContextoCaixa(tenant,uid);validarTentativaCaixa(tentativa);validarControleCaixa(controle);
  const {sessaoId,versaoEsperada}=tentativa;
  if(!sessao)falhar('sessao_ausente','Sessão não encontrada.');validarSessaoCaixa(sessao,tenant,sessaoId);
  if(!controle)falhar('controle_invalido','Controle do caixa ausente.');
  if(sessao.situacao==='fechado'&&sessao.fechadoPorUid===uid&&sessao.versaoAbertura===versaoEsperada&&controle.versao>=versaoEsperada+1&&(controle.sessaoId!==sessaoId||(controle.situacao==='fechado'&&controle.versao===versaoEsperada+1)))return {repetido:true,sessaoId,situacao:'fechado',versao:versaoEsperada+1};
  if(controle.sessaoId!==sessaoId||controle.versao!==versaoEsperada||sessao.versaoAbertura!==versaoEsperada||controle.situacao!=='aberto'||sessao.situacao!=='aberto')falhar('versao_alterada','O caixa mudou. Consulte novamente.');
  // V135: somente fundação. Nenhum pedido integrado; guardas operacionais virão na V137.
  if(sessao.ultimoNumeroPedido!==0)falhar('integracao_pendente','Fechamento de caixa com pedidos ainda não habilitado.');
  const versao=versaoEsperada+1;
  return {repetido:false,sessaoId,situacao:'fechado',versao,controle:{sessaoId,situacao:'fechado',versao,atualizadoEm:agora},sessao:{...sessao,situacao:'fechado',fechadoEm:agora,fechadoPorUid:uid}};
}
