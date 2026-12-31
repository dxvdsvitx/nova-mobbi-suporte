// Abertura e fechamento operacional canônicos em Firebase only.
// Nunca confirma pagamentos nem altera movimentações financeiras.
import {resumoCaixaCF,marcadorCaixaCF,TOTAL_ZERO} from './caixa-fechamento-cf.model.mjs';
import {doc,runTransaction,serverTimestamp,increment} from 'firebase/firestore';
import {caminhosCaixa,validarContextoCaixa,validarTentativaCaixa,validarControleCaixa,validarSessaoCaixa,planejarAberturaCaixa,FalhaCaixa} from './caixa.model.mjs';
import {CAMINHO_PROJECAO,validarProjecao} from '../pedidos/contingencia-web.model.mjs';
import {CAMINHO_CONTADORES_3F,normalizarContadores3F} from '../pedidos/contadoresFila.model.mjs';

const falha=(codigo,mensagem)=>{throw new FalhaCaixa(codigo,mensagem);};
export async function abrirCaixaContingencia(db,tenant,uid,tentativa,esperada,conferirSessao=()=>{},sdk={doc,runTransaction,serverTimestamp}){
 validarContextoCaixa(tenant,uid);validarTentativaCaixa(tentativa);
 const modo=validarProjecao(esperada);
 if(!modo.ativa)falha('caixa_contingencia','Contingência não está ativa. Consulte novamente.');
 const p=caminhosCaixa(tenant,tentativa.sessaoId),base='estabelecimentos/'+tenant;
 const ref=path=>sdk.doc(db,path),cRef=ref(p.controle),sRef=ref(p.sessao),rRef=ref(base+'/'+CAMINHO_CONTADORES_3F);
 conferirSessao();
 return sdk.runTransaction(db,async tx=>{
  const ler=async r=>{const snap=await tx.get(r);return snap.exists()?snap.data():null;};
  const pol=validarProjecao(await ler(ref(CAMINHO_PROJECAO)));
  if(!pol.ativa||pol.versao!==modo.versao)falha('caixa_contingencia','Modo operacional alterado. Consulte novamente.');
  const c=validarControleCaixa(await ler(cRef)),s=await ler(sRef);
  conferirSessao();
  // Mesma tentativa já confirmada: não reiniciar número ou contadores.
  if(s){
   validarSessaoCaixa(s,tenant,tentativa.sessaoId);
   if(c?.sessaoId===tentativa.sessaoId&&c.situacao==='aberto'&&s.situacao==='aberto'&&c.versao===tentativa.versaoEsperada+1&&s.versaoAbertura===c.versao&&s.abertoPorUid===uid)
    return {sessaoId:s.sessaoId,situacao:'aberto',versao:c.versao,repetido:true};
   falha('versao_alterada','Tentativa de abertura incompatível. Consulte o caixa.');
  }
  // Mesmo pré-requisito do Worker: fechamento anterior oficial e resumo zerado.
  if(!c||c.situacao!=='fechado'||c.versao!==tentativa.versaoEsperada)
   falha('versao_alterada','Caixa anterior não encerrado ou versão alterada.');
  const anterior=validarSessaoCaixa(await ler(ref(caminhosCaixa(tenant,c.sessaoId).sessao)),tenant,c.sessaoId);
  const fechamento=await ler(ref(base+'/caixaFechamentos/'+c.sessaoId));
  const resumo=normalizarContadores3F(tenant,await ler(rRef));
  if(anterior.situacao!=='fechado'||anterior.versaoAbertura+1!==c.versao||fechamento?.sessaoId!==c.sessaoId||fechamento.estabelecimentoId!==tenant||fechamento.versaoAbertura!==anterior.versaoAbertura||fechamento.totalPedidos!==anterior.ultimoNumeroPedido)
   falha('caixa_inconsistente','Histórico anterior não confere.');
  if(!resumo||resumo.revisao>=Number.MAX_SAFE_INTEGER||Object.values(resumo.totais).some(Boolean))
   falha('caixa_pendencias','Resumo anterior não zerado ou inconsistente. Confira as pendências.');
  const plano=planejarAberturaCaixa({tenant,uid,tentativa,controle:c,sessao:null,agora:sdk.serverTimestamp()});
  conferirSessao();
  tx.set(cRef,plano.controle);tx.set(sRef,plano.sessao);tx.set(rRef,{...resumo,revisao:resumo.revisao+1});
  return {sessaoId:plano.sessaoId,situacao:plano.situacao,versao:plano.versao,repetido:false};
 },{maxAttempts:1});
}

/** Fecha o MESMO caixa em transação de quatro documentos. O resumo comercial
 * fica pendente: nenhum pagamento ou movimento é confirmado pelo cliente. */
export async function operarFechamentoContingencia(db,tenant,uid,tentativa,modo,acao,conferirSessao=()=>{},sdk={doc,runTransaction,serverTimestamp,increment},provaAtencao=null){
 validarContextoCaixa(tenant,uid);validarTentativaCaixa(tentativa);validarProjecao(modo);
 if(!modo.ativa||!['consultar','fechar'].includes(acao))falha('caixa_contingencia','Contingência indisponível.');
 const p=caminhosCaixa(tenant,tentativa.sessaoId),base='estabelecimentos/'+tenant,ref=path=>sdk.doc(db,path),cRef=ref(p.controle),sRef=ref(p.sessao),rRef=ref(base+'/'+CAMINHO_CONTADORES_3F),hRef=ref(base+'/caixaFechamentos/'+tentativa.sessaoId);
 conferirSessao();
 return sdk.runTransaction(db,async tx=>{
  const ler=async r=>{const snap=await tx.get(r);return snap.exists()?snap.data():null;};
  const pol=validarProjecao(await ler(ref(CAMINHO_PROJECAO)));
  if(!pol.ativa||pol.versao!==modo.versao)falha('caixa_contingencia','Modo operacional alterado. Consulte novamente.');
  const c=validarControleCaixa(await ler(cRef)),s=validarSessaoCaixa(await ler(sRef),tenant,tentativa.sessaoId),h=await ler(hRef);
  conferirSessao();
  const {sessaoId,versaoEsperada,revisaoEsperada}=tentativa;
  if(acao==='fechar'&&s.situacao==='fechado'&&s.versaoAbertura===versaoEsperada&&s.fechadoPorUid===uid&&c?.versao>=versaoEsperada+1&&h?.revisao===revisaoEsperada&&h.sessaoId===sessaoId&&(h.estadoConciliacao==='pendente'?marcadorCaixaCF(tenant,s,h):h.estadoConciliacao==='conciliado'||h.estadoConciliacao===undefined))
   return {sessaoId,situacao:'fechado',versao:versaoEsperada+1,repetido:true};
  if(!c||c.sessaoId!==sessaoId||c.versao!==versaoEsperada||s.versaoAbertura!==versaoEsperada||c.situacao!=='aberto'||s.situacao!=='aberto'||h!==null||versaoEsperada>=2147483647)falha('versao_alterada','Caixa mudou. Consulte novamente.');
  const r=await ler(rRef),resumo=resumoCaixaCF(tenant,s,r);
  if(!resumo)falha('caixa_pendencias','Contadores ou limite de expediente não conferem.');
  const podeFechar=!resumo.totais.novo&&!resumo.totais.confirmado;
  conferirSessao();
  if(acao==='consultar')return {sessaoId,situacao:'aberto',versao:versaoEsperada,resumo,podeFechar};
  if(resumo.revisao!==revisaoEsperada)falha('versao_alterada','O movimento mudou após a consulta. Confira novamente.');
  if(!podeFechar)falha('caixa_pedidos_ativos','Finalize ou cancele os pedidos em andamento.');
  let prova=null;
  if(provaAtencao){
   const [a,head,cfg]=await Promise.all([ler(ref(base+'/'+provaAtencao.path)),ler(ref(base+'/financeiroContingenciaControle/atual')),ler(ref(base+'/financeiroContingenciaCemConfig/atual'))]);
   if(cfg?.vgAtencao!==true||cfg.visaoVersao!==modo.versao||a?.cursor!==a?.total||a?.total!==resumo.totalPedidos||a?.sessaoId!==sessaoId||a?.pedidosRev!==resumo.revisao||a?.ordemBase!==(head?.ordem??0)||a?.ordemBase!==provaAtencao.ordem||a?.caixaVersao!==versaoEsperada)falha('versao_alterada','O movimento mudou após a consulta. Confira novamente.');
   prova=a;
  }
  const agora=sdk.serverTimestamp(),versao=versaoEsperada+1;
  if(prova)tx.update(ref(base+'/financeiroContingenciaVg/'+modo.versao+'/resumos/pedidos'),{valor:sdk.increment(prova.valor),qtd:sdk.increment(prova.qtd),origem:'caixa',revisao:versao});
  tx.set(cRef,{sessaoId,situacao:'fechado',versao,atualizadoEm:agora});
  tx.set(sRef,{...s,situacao:'fechado',fechadoEm:agora,fechadoPorUid:uid});
  tx.set(rRef,{...r,revisao:r.revisao+1,totais:TOTAL_ZERO});
  tx.set(hRef,{estabelecimentoId:tenant,sessaoId,versaoAbertura:versaoEsperada,fechadoEm:agora,fechadoPorUid:uid,revisao:resumo.revisao,totalPedidos:resumo.totalPedidos,totais:resumo.totais,versaoPolitica:pol.versao,estadoConciliacao:'pendente'});
  return {sessaoId,situacao:'fechado',versao,repetido:false};
 },{maxAttempts:1});
}
