import {prepararAtencaoCaixa} from './caixa-atencao.firestore.mjs';
import {comandoCaixa,TIPOS_CAIXA} from './caixa-comandos.service';
import {pagamentoDiretoCandidato} from '../financeiro/recebimento-direto.service';
import {alterarCacheWeb} from '../../services/cache-sessao';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp,capLocal} from '../../services/firebase-auth';
import {getWebFirestore} from '../../services/firebase-firestore';
import {contingenciaIntegradaHabilitada} from '../pedidos/contingencia-integrada.service';
import {lerProjecaoWeb} from '../pedidos/contingencia-web.firestore.mjs';
import {abrirCaixaContingencia,operarFechamentoContingencia} from './caixa-contingencia.firestore.mjs';
import {endpointPedidos} from '../pedidos/pedidos.service';
import type {TentativaCaixa} from './caixa.model.mjs';
type ResumoBase={revisao:number;totais:{novo:number;confirmado:number;finalizado:number;cancelado:number};totalPedidos:number};
export type ResumoExpediente=ResumoBase&({financeiroPendente:true}|{financeiroPendente?:false;vendasCentavos:number;canceladosCentavos:number;pendentes:number;pendentesCentavos:number;confirmadosCentavos:number;outrosCentavos:number;movimentoFinanceiro?:{recebidoCentavos:number;estornadoCentavos:number;recebidoAnteriorCentavos:number;estornadoAnteriorCentavos:number}});
export const fechamentoAtivo=()=>import.meta.env.DEV&&import.meta.env.VITE_MOBBI_CAIXA_FECHAMENTO_ATIVO==='1'&&(import.meta.env.VITE_MOBBI_PEDIDOS_CONTINGENCIA_INTEGRADA_ATIVA==='1'||capLocal&&import.meta.env.VITE_MOBBI_CAR_LOCAL==='1')&&import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO==='1';
// Fase 2: comando de abertura pela fundação (Worker /v2/comandos ou Firebase direto). OFF até o Worker ser publicado.
const caixaFundacaoAtiva=()=>import.meta.env.VITE_MOBBI_CAIXA_FUNDACAO_ATIVA==='1';
export async function operarExpedienteWeb(tenant:string,uid:string,tentativa:TentativaCaixa&{revisaoEsperada?:number},acao:'consultar'|'abrir'|'fechar',conferir:()=>void){
 conferir();const u=getAuth(getWebFirebaseApp()).currentUser;
 if(!u||u.uid!==uid||!fechamentoAtivo())throw Error('Controle integrado indisponível.');
 if(caixaFundacaoAtiva()&&acao==='abrir'){
  const r=await comandoCaixa(tenant,TIPOS_CAIXA.ABRIR,{sessaoId:tentativa.sessaoId,versaoEsperada:tentativa.versaoEsperada});
  conferir();
  return r as {resumo?:ResumoExpediente;podeFechar?:boolean};
 }
 // Roteamento explícito pela política vigente. Nunca tentar SDK após erro HTTP.
 if(contingenciaIntegradaHabilitada(tenant)){
  const db=getWebFirestore(),modo=await lerProjecaoWeb(db);conferir();
  if(modo.ativa){
   if(uid!==import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID)throw Object.assign(Error('Abertura não autorizada.'),{codigo:'nao_autorizado'});
   const executar=async()=>{
    const prova=acao==='fechar'&&pagamentoDiretoCandidato(tenant,uid)?await prepararAtencaoCaixa(db,tenant,uid,tentativa,modo,conferir):null;
    return acao==='abrir'?abrirCaixaContingencia(db,tenant,uid,tentativa,modo,conferir):prova?operarFechamentoContingencia(db,tenant,uid,tentativa,modo,acao,conferir,undefined,prova):operarFechamentoContingencia(db,tenant,uid,tentativa,modo,acao,conferir);
   };
   const d=acao==='consultar'?await executar():await alterarCacheWeb(['visao-geral'],executar);
   conferir();if(d.sessaoId!==tentativa.sessaoId||d.situacao!==(acao==='fechar'?'fechado':'aberto')||d.versao!==tentativa.versaoEsperada+(acao==='consultar'?0:1))throw Error('Operação não confirmada.');
   if(acao==='consultar'&&(!('resumo' in d)||!d.resumo||typeof d.podeFechar!=='boolean'))throw Error('Resumo indisponível.');
   return d as {resumo?:ResumoExpediente;podeFechar?:boolean};
  }
 }
 const endpoint=endpointPedidos();if(!endpoint)throw Error('Controle integrado indisponível.');
 const token=await u.getIdToken();conferir();
 const enviar=()=>fetch(`${endpoint}/v2/caixa/expediente`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({estabelecimentoId:tenant,...tentativa,acao}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)});const r=acao==='consultar'?await enviar():await alterarCacheWeb(['visao-geral'],enviar);
 const d=await r.json();conferir();if(!r.ok)throw Object.assign(Error(d.erro||'Operação não confirmada.'),{codigo:d.codigo});
 if(d.sessaoId!==tentativa.sessaoId||d.situacao!==(acao==='fechar'?'fechado':'aberto')||d.versao!==tentativa.versaoEsperada+(acao==='consultar'?0:1))throw Error('Operação não confirmada.');
 if(acao==='consultar'&&(!d.resumo||!Number.isSafeInteger(d.resumo.revisao)||typeof d.podeFechar!=='boolean'))throw Error('Resumo indisponível.');
 return d as {resumo?:ResumoExpediente;podeFechar?:boolean};
}
