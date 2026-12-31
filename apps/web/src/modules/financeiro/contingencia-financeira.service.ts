import {transporteVgDireto} from './visao-geral-direta.service';
import {transporteCfDireto} from './cf-direto.service';
import {transporteCadastrosDireto} from './cadastros-direto.service';
import {transporteCemDireto} from "./cem-direto.service";
import {transporteCapDireto} from './cap-direto.service';
import {transporteCarDireto} from './car-direto.service';
import {pagamentoDiretoCandidato,pagamentosDiretos,receberDireto} from './recebimento-direto.service';
import {endpointPedidos} from '../pedidos/pedidos.service';
import {consultarContingenciaFinanceiraPiloto,consultarModoFinanceiroPiloto} from '../../../../../scripts/contingencia-financeira/leitura-piloto.mjs';
import {getAuth} from 'firebase/auth';
import {doc,getDocFromServer,getDocsFromServer,collection,query,limit,runTransaction,serverTimestamp,Timestamp} from 'firebase/firestore';
import {getWebFirebaseApp,capLocal} from '../../services/firebase-auth';
import {getWebFirestore} from '../../services/firebase-firestore';
import {alterarCacheWeb} from '../../services/cache-sessao';
// Transporte do laboratório preservado separadamente do piloto oficial.
import {consultarContingenciaFinanceiraLocal,consultarModoFinanceiroServidor} from '../../../../../scripts/contingencia-financeira/leitura-local.mjs';
import {CONSULTAS_CONTINGENCIA} from '../../../../../infra/cloudflare/pedidos/src/contingencia-financeira-leitura.mjs';
import {montarIntencaoFinanceira,contextoRecebimento,COLECAO_INTENCOES,COLECAO_RECIBOS,COLECAO_CONTROLE} from '../../../../../infra/cloudflare/pedidos/src/contingencia-financeira-registro.mjs';
import {abrirRazaoOperacional} from '../../../../../scripts/contingencia-financeira/razao-operacional.mjs';
export const EVENTO_DIARIO='mobbi:diario-financeiro-local';
export type ModoFinanceiro={ativa:boolean;versao:number};
export type DiarioItem={id:string;modulo:string;acao:string;payload:string;versaoPolitica:number;estado:string};
const modulos:Record<string,string>={'recebimentos':'pedido','car':'car','contas-a-pagar':'cap','contas-e-movimentacoes':'cem','conciliacao':'cf','cadastros':'cadastros'};
export function contingenciaFinanceiraLaboratorio(tenant:string,uid:string){return capLocal&&import.meta.env.VITE_MOBBI_CONTINGENCIA_FINANCEIRA_WEB_LOCAL==='1'&&import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID==='demo-mobbi-contas-pagar'&&tenant==='tenant-cap-ficticio'&&uid==='dono-cap-local'&&location.origin==='http://127.0.0.1:5173';}
export function contingenciaFinanceiraPiloto(tenant:string,uid:string){return !capLocal&&import.meta.env.DEV&&import.meta.env.VITE_MOBBI_CONTINGENCIA_FINANCEIRA_ATIVA==='1'&&import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID==='gestao-mobbi-v2'&&tenant==='0MDFf7OZb2iDZSBPABP5'&&uid==='dXdk0aTQopP3mq1HSq9L8D5Q8R23'&&tenant===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT&&uid===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID&&window.isSecureContext&&Boolean(endpointPedidos());}
export function contingenciaFinanceiraLocal(tenant:string,uid:string){return contingenciaFinanceiraLaboratorio(tenant,uid)||contingenciaFinanceiraPiloto(tenant,uid);}
function usuario(tenant:string,uid:string){const u=getAuth(getWebFirebaseApp()).currentUser;if(!contingenciaFinanceiraLocal(tenant,uid)||u?.uid!==uid||!u.email||!navigator.onLine)throw Error('Sessão indisponível.');return u;}
const ref=(tenant:string,col:string,id:string)=>doc(getWebFirestore(),'estabelecimentos',tenant,col,id);
const politica=()=>doc(getWebFirestore(),'infraestruturaWeb','pedidosContingencia');
function validarModo(d:unknown):ModoFinanceiro{const p=d as ModoFinanceiro;if(!p||typeof p.ativa!=='boolean'||!Number.isSafeInteger(p.versao)||p.versao<1)throw Error('Modo operacional não confirmado.');return p;}
export async function modoFinanceiroLocal(t:string,u:string){const user=usuario(t,u),token=await user.getIdToken();usuario(t,u);const consultar=contingenciaFinanceiraLaboratorio(t,u)?consultarModoFinanceiroServidor:consultarModoFinanceiroPiloto;const d=await consultar({token,ident:{uid:u,email:user.email!.toLowerCase()}});usuario(t,u);return validarModo(d);}
export class IntencaoProvisoria extends Error{readonly codigo='contingencia_provisoria';readonly definitiva=true;readonly status=409;constructor(mensagem='Intenção provisória registrada. Nenhum saldo foi alterado. Aguarde a conciliação operacional pelo suporte.'){super(mensagem);}}
export function eProvisoria(e:unknown){return (e as {codigo?:string})?.codigo==='contingencia_provisoria';}

/** Candidato P2, desligado por padrão. Não ativar sem homologação integral
 * (pedidos, caixa, permissões e publicação coordenada das Rules cumulativas). */
export function razaoOperacionalCandidato(t:string,u:string){return contingenciaFinanceiraPiloto(t,u)&&import.meta.env.VITE_MOBBI_FINANCEIRO_OPERACIONAL_CANDIDATO==='1';}
async function operarRazaoCandidato(modulo:string,t:string,u:string,p:{acao:string;operacaoId?:string;estabelecimentoId:string},modo:ModoFinanceiro):Promise<Response|null>{
 const user=usuario(t,u),controle=ref(t,COLECAO_CONTROLE,'atual');
 const consultas=(CONSULTAS_CONTINGENCIA as Record<string,readonly string[]>)[modulo]??[];
 const leitura=consultas.includes(p.acao),m=modulos[modulo];
 if(!modo.ativa){
  const h=await getDocFromServer(controle);usuario(t,u);
  if(h.exists()){const d=h.data();if(typeof d.ultimoId!=='string'||!Number.isSafeInteger(d.ordem)||d.ordem<1)throw Error('Dados financeiros indisponíveis no momento.');const r=await getDocFromServer(ref(t,COLECAO_RECIBOS,d.ultimoId));if(!r.exists()||r.data().estado!=='aplicada')throw Object.assign(Error('Atualização financeira em andamento. Tente novamente em instantes.'),{status:409,definitiva:true});}
  return null;
 }
 if(!leitura&&(!m||(m!=='pedido'&&!p.operacaoId)))throw Object.assign(Error('Ação temporariamente indisponível. Tente novamente mais tarde.'),{definitiva:true,status:409});
 const token=await user.getIdToken(),abrir=()=>abrirRazaoOperacional({token,ident:{uid:u,email:user.email!.toLowerCase()},versao:modo.versao});
 if(leitura){const razao=await abrir();try{const dados=await razao.consultar(modulo,p);usuario(t,u);const atual=await modoFinanceiroLocal(t,u);if(!atual.ativa||atual.versao!==modo.versao)throw Error('Dados atualizados. Consulte novamente.');return Response.json(dados);}finally{await razao.fechar();}}
 if(!navigator.locks)throw Error('Navegador sem proteção de concorrência.');
 return navigator.locks.request(`mobbi-financeiro-operacional:${t}:${u}`,async()=>{
  const razao=await abrir();
  try{
   const preparado=await razao.preparar(m,p),envelope=montarIntencaoFinanceira(m,preparado.entrada,u,modo.versao,serverTimestamp()),diario=ref(t,COLECAO_INTENCOES,envelope.id);
   usuario(t,u);
   if(preparado.repetida){const atual=await modoFinanceiroLocal(t,u);if(!atual.ativa||atual.versao!==modo.versao)throw Error('Dados atualizados. Consulte novamente.');return Response.json(preparado.resultado);}
   if(!preparado.efeitos)throw Error('Operação não confirmada.');
   const dados={...envelope.dados,esquema:2,ordem:razao.head.ordem+1,anteriorId:razao.head.ultimoId,efeitos:preparado.efeitos,instante:Timestamp.fromDate(new Date(preparado.instante)),...(m==='pedido'?{contexto:contextoRecebimento(preparado.entrada)}:{})};
   await runTransaction(getWebFirestore(),async tx=>{
    const [pol,h,existente]=await Promise.all([tx.get(politica()),tx.get(controle),tx.get(diario)]);usuario(t,u);
    const atual=validarModo(pol.data()),head=h.data();
    if(!atual.ativa||atual.versao!==modo.versao||existente.exists()||(head?.ordem??0)!==razao.head.ordem||(head?.ultimoId??'')!==razao.head.ultimoId)throw Error('Dados atualizados. Consulte novamente antes de repetir.');
    tx.set(diario,dados);tx.set(controle,{esquema:2,ordem:dados.ordem,ultimoId:envelope.id});
   },{maxAttempts:1});
   usuario(t,u);window.dispatchEvent(new Event(EVENTO_DIARIO));return Response.json(preparado.resultado);
  }finally{await razao.fechar();}
 });
}

/** Null means use normal transport. Never fall back after a failed contingency read/write. */
export async function transporteFinanceiroLocal(modulo:string,t:string,u:string,entrada:object,confirmar:(mensagem:string)=>boolean=mensagem=>window.confirm(mensagem)):Promise<Response|null>{
 if(modulo==='visao-geral'&&pagamentoDiretoCandidato(t,u)&&!razaoOperacionalCandidato(t,u)){const r=await transporteVgDireto(t,u,entrada);if(r)return r;}
 if(modulo==='conciliacao'&&pagamentoDiretoCandidato(t,u)){const r=await transporteCfDireto(t,u,entrada);if(r)return r;}
 if(modulo==="cadastros"&&pagamentoDiretoCandidato(t,u)){const r=await transporteCadastrosDireto(t,u,entrada);if(r)return r;}
 if(modulo==="contas-e-movimentacoes"&&pagamentoDiretoCandidato(t,u)){const r=await transporteCemDireto(t,u,entrada);if(r)return r;}
 if(modulo==='contas-a-pagar'&&pagamentoDiretoCandidato(t,u)){
  const r=await transporteCapDireto(t,u,entrada);if(r)return r;
 }
 if(modulo==='car'&&pagamentoDiretoCandidato(t,u)){
  const r=await transporteCarDireto(t,u,entrada);if(r)return r;
 }
 if(modulo==='recebimentos'&&pagamentoDiretoCandidato(t,u)&&['receber','estornar'].includes((entrada as {acao?:string}).acao??''))return receberDireto(t,u,entrada);
 if(!contingenciaFinanceiraLocal(t,u))return null;
 const user=usuario(t,u),modo=await modoFinanceiroLocal(t,u),p=JSON.parse(JSON.stringify({...entrada,estabelecimentoId:t})) as {acao:string;operacaoId?:string;estabelecimentoId:string};
 if(razaoOperacionalCandidato(t,u))return operarRazaoCandidato(modulo,t,u,p,modo);
 const consultas=(CONSULTAS_CONTINGENCIA as Record<string,readonly string[]>)[modulo]??[];
 if(consultas.includes(p.acao)){
  if(!modo.ativa)return null;
  const token=await user.getIdToken(),r=await (contingenciaFinanceiraLaboratorio(t,u)?consultarContingenciaFinanceiraLocal:consultarContingenciaFinanceiraPiloto)({modulo,entrada:p,ident:{uid:u,email:user.email!.toLowerCase()},token,versao:modo.versao});
  usuario(t,u);const depois=await modoFinanceiroLocal(t,u);if(!depois.ativa||depois.versao!==modo.versao)throw Error('Modo alterado. Atualize.');
  // UI permissions are provisional only; no canonical response is synthesized.
  const dados=r.dados;
  if(modulo==='car'&&p.acao==='opcoes')Object.assign(dados,{criar:true,receber:true,estornar:true,cancelarSolicitacaoEstorno:true});
  if(modulo==='contas-a-pagar'&&['listar','consultar'].includes(p.acao))Object.assign(dados,{padrao:true});
  if(modulo==='conciliacao'&&p.acao==='listar')Object.assign(dados,{permissoes:{conferir:true,revisar:true}});
  return Response.json(dados);
 }
 const m=modulos[modulo];
 // Pedido-receber/estornar e caixa não têm contrato de recuperação neste escopo.
 if(!m||!p.operacaoId){if(modo.ativa)throw Object.assign(Error('Ação temporariamente indisponível. Nenhum dinheiro foi confirmado.'),{definitiva:true,status:409,codigo:'contingencia_nao_suportada'});return null;}
 const chave=m+'_'+p.operacaoId,diario=ref(t,COLECAO_INTENCOES,chave);
 if(!modo.ativa){const anterior=await getDocFromServer(diario);if(anterior.exists())throw new IntencaoProvisoria('Esta operação já foi enviada. Solicite conferência antes de repetir.');return null;}
 const envelope=montarIntencaoFinanceira(m,p,u,modo.versao,serverTimestamp());
 if(!confirmar('Registrar esta operação para conferência? O saldo será atualizado somente após a confirmação.'))throw Error('Registro provisório cancelado.');
 if(!navigator.locks)throw Error('Navegador sem proteção de concorrência.');
 await navigator.locks.request(`mobbi-diario-local:${t}:${u}`,async()=>{
 const assinatura=(texto:string)=>{const x=JSON.parse(texto);delete x.operacaoId;if(x.acao==='criar'){delete x.receitaId;delete x.origem;delete x.id;}return JSON.stringify(x);};
 const pendentes=await listarDiarioFinanceiro(t,u);
 if(pendentes.some(i=>i.id!==chave&&i.modulo===m&&i.estado==='provisoria'&&assinatura(i.payload)===assinatura(envelope.dados.payload as string)))throw new IntencaoProvisoria('Já existe uma operação idêntica pendente. Aguarde a conciliação antes de repetir.');
 await runTransaction(getWebFirestore(),async tx=>{
  const atual=validarModo((await tx.get(politica())).data()),anterior=await tx.get(diario);usuario(t,u);
  if(!atual.ativa||atual.versao!==modo.versao)throw Error('A operação não foi confirmada. Atualize a consulta antes de tentar novamente.');
  if(anterior.exists()){const a=anterior.data();if(a.payload!==envelope.dados.payload||a.atorUid!==u)throw Error('Identificador de intenção em uso.');return;}
  tx.set(diario,envelope.dados);
 },{maxAttempts:1});
 });
 usuario(t,u);window.dispatchEvent(new Event(EVENTO_DIARIO));throw new IntencaoProvisoria();
}
export async function listarDiarioFinanceiro(t:string,u:string):Promise<DiarioItem[]>{usuario(t,u);const db=getWebFirestore();const [a,b]=await Promise.all([getDocsFromServer(query(collection(db,'estabelecimentos',t,COLECAO_INTENCOES),limit(100))),getDocsFromServer(query(collection(db,'estabelecimentos',t,COLECAO_RECIBOS),limit(100)))]);usuario(t,u);if(a.size===100||b.size===100)throw Error('Limite de 100 registros do diário atingido. Não repita operações; solicite revisão.');const recibos=new Map(b.docs.map(d=>[d.id,d.data().estado]));return a.docs.map(s=>{const d=s.data();return {id:s.id,modulo:d.modulo,acao:d.acao,payload:d.payload,versaoPolitica:d.versaoPolitica,estado:recibos.get(s.id)??'provisoria'};});}
export async function acaoDiarioFinanceiro(t:string,u:string,p:object){const user=usuario(t,u),token=await user.getIdToken();usuario(t,u);return alterarCacheWeb(['car','pagar','cem','cadastros','conciliacao','visao-geral'],async()=>{const local=contingenciaFinanceiraLaboratorio(t,u);if(!local&&(p as {acao?:string}).acao==='alternar-laboratorio')throw Error('Altere o modo exclusivamente pelo Core.');const r=await fetch(local?'/v2/financeiro/contingencia-local':`${endpointPedidos()}/v2/financeiro/contingencia`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({...p,estabelecimentoId:t}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)});const d=await r.json();usuario(t,u);if(!r.ok)throw Error(d.erro??'Operação não confirmada.');if((p as {acao?:string}).acao==='alternar-laboratorio'){const esperado=validarModo(d),pedido=p as {ativa?:boolean;versaoEsperada?:number},atual=await modoFinanceiroLocal(t,u);if(esperado.ativa!==pedido.ativa||esperado.versao!==Number(pedido.versaoEsperada)+1||atual.ativa!==esperado.ativa||atual.versao!==esperado.versao)throw Error(`Troca de modo não confirmada: esperado ${esperado.ativa}/${esperado.versao}, Firebase ${atual.ativa}/${atual.versao}. Confira o diário antes de repetir.`);}window.dispatchEvent(new Event(EVENTO_DIARIO));return d;});}

export async function consultarPagamentosOperacionais(t:string,u:string,ids:string[]){
 if(!razaoOperacionalCandidato(t,u))return pagamentoDiretoCandidato(t,u)?pagamentosDiretos(t,u,ids):null;
 const user=usuario(t,u),modo=await modoFinanceiroLocal(t,u);
 if(!modo.ativa)return null;
 const razao=await abrirRazaoOperacional({token:await user.getIdToken(),ident:{uid:u,email:user.email!.toLowerCase()},versao:modo.versao});
 try{const r=await razao.pagamentos(ids);usuario(t,u);return r;}finally{await razao.fechar();}
}
