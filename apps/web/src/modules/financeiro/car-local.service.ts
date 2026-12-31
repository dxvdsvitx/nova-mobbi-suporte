import {pagamentoDiretoCandidato} from './recebimento-direto.service';
import {comandoFinanceiro,TIPOS_FINANCEIRO,financeiroFundacaoAtiva} from './financeiro-comandos.service';
import {razaoOperacionalCandidato,transporteFinanceiroLocal} from './contingencia-financeira.service';
import {alterarCacheWeb,cacheWeb,CACHE_TTL,podeCacheWeb} from '../../services/cache-sessao';
import {getAuth} from 'firebase/auth';
import {endpointPedidos} from '../pedidos/pedidos.service';
import {getWebFirebaseApp,capLocal} from '../../services/firebase-auth';
import {carregarCarLocal,projetarCarLocal,criarExecutorCarLocal} from './car-local.model.mjs';
import type {SimulacaoRecebimentos,NovoLancamentoCar,EntradaSimulacao} from './simulacao-recebimentos.mjs';
export function carLocalAtivo(tenant:string){return capLocal&&import.meta.env.VITE_MOBBI_CAR_LOCAL==='1'&&import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID==='demo-mobbi-contas-pagar'&&tenant==='tenant-cap-ficticio'&&window.location.origin==='http://127.0.0.1:5173';}
export function carPilotoAtivo(tenant:string){return !capLocal&&import.meta.env.DEV&&import.meta.env.VITE_MOBBI_CAR_INTEGRADO_ATIVO==='1'&&import.meta.env.VITE_MOBBI_FINANCEIRO_RECEBIMENTOS_ATIVO==='1'&&import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID==='gestao-mobbi-v2'&&tenant==='0MDFf7OZb2iDZSBPABP5'&&tenant===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT&&window.isSecureContext===true&&Boolean(endpointPedidos());}
export function carPersistidoAtivo(tenant:string){return carLocalAtivo(tenant)||carPilotoAtivo(tenant);}
type SnapshotCar=Awaited<ReturnType<typeof carregarCarLocal>>;
const chaveCar=(tenant:string,uid:string)=>[tenant,uid];
function prepararCar(tenant:string,uid:string){
 if(!carPersistidoAtivo(tenant))throw Error('CAR indisponível.');
 const local=carLocalAtivo(tenant),endpoint=local?'':endpointPedidos();
 async function chamarHttp(entrada:object){const a=entrada as Record<string,unknown>,pedido=a.acao==='pedido-receber'||a.acao==='pedido-estornar',receber=a.acao==='pedido-receber';const corpo=pedido?{acao:receber?'receber':'estornar',origem:'financeiro',pedidoId:a.pedidoId,versao:a.versao,revisaoFinanceira:a.revisaoFinanceira,...(receber?{parcelas:a.parcelas}:{motivo:a.motivo})}:entrada;const auth=getAuth(getWebFirebaseApp()),u=auth.currentUser;if(!carPersistidoAtivo(tenant)||u?.uid!==uid)throw Error('Sessão alterada.');if(financeiroFundacaoAtiva()&&!pedido&&['criar','receber','solicitar-estorno','cancelar-solicitacao-estorno','estornar'].includes(String(a.acao)))return comandoFinanceiro(tenant,TIPOS_FINANCEIRO.CAR,{...corpo,estabelecimentoId:tenant});const token=await u.getIdToken();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');const r=(pedido&&(razaoOperacionalCandidato(tenant,uid)||pagamentoDiretoCandidato(tenant,uid))?await transporteFinanceiroLocal('recebimentos',tenant,uid,corpo):await transporteFinanceiroLocal('car',tenant,uid,pedido?{acao:String(a.acao)}:corpo))??await fetch(endpoint+(pedido?'/v2/financeiro/recebimentos':local?'/v2/financeiro/car-local':'/v2/financeiro/car'),{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({...corpo,estabelecimentoId:tenant}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)});const d=await r.json();if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');if(!r.ok)throw Object.assign(Error(d.erro||'Operação não confirmada.'),{status:r.status,definitiva:r.status>=400&&r.status<500});if(pedido){if(d.id!==a.pedidoId||d.revisaoFinanceira!==Number(a.revisaoFinanceira)+1)throw Error('Operação não confirmada. Recupere a operação.');return {id:d.id,revisao:d.revisaoFinanceira,estado:receber?'recebidos':'estornados'};}return d;}
 const chamar=(entrada:object)=>['opcoes','listar','consultar','pedidos','pedidos-integrados'].includes(String((entrada as Record<string,unknown>).acao))?chamarHttp(entrada):alterarCacheWeb(['car','conciliacao','cem'],()=>chamarHttp(entrada));
 function montar({opcoes,registros,pedidos}:SnapshotCar):SimulacaoRecebimentos{
 const projecao=projetarCarLocal(registros,opcoes,pedidos);
 const sessao=local?String(import.meta.env.VITE_MOBBI_CAP_SESSAO??''):'piloto-integrado-v1';if(!sessao)throw Error('Sessão do laboratório indisponível.');
 const storage=window.sessionStorage;storage.getItem(`mobbi:car-local:${sessao}:${tenant}:${uid}`);
 const exec=criarExecutorCarLocal({storage,chave:`mobbi:car-local:${sessao}:${tenant}:${uid}`,chamar,gerarId:()=>crypto.randomUUID()});
 return {...projecao,opcoesPersistidas:opcoes,operacaoPendente:exec.pendente,recuperarOperacao:async()=>{await exec.recuperar();},adicionarCliente(){throw Error('Cadastre o cliente em Financeiro > Cadastros.');},async criarLancamento(e:NovoLancamentoCar){if(e.novoCliente)throw Error('Cadastre o cliente em Financeiro > Cadastros.');const dados={descricao:e.descricao,categoriaId:e.categoria,clienteId:e.clienteId,data:e.data,vencimento:e.vencimento,totalCentavos:e.totalCentavos};const baixa=e.situacao==='recebidos'?{formaId:e.parcelas?.[0]?.metodo,data:opcoes.hoje,confirmado:true}:null;const r=await exec.executar({acao:'criar',dados,baixa});return r.id;},async operarLancamento(id:string,revisao:number,e:EntradaSimulacao|{acao:'solicitar-estorno'|'cancelar-solicitacao-estorno';motivo:string}){await exec.executar({acao:e.acao,receitaId:id,revisao,...(e.acao==='receber'?{baixa:{formaId:e.parcelas[0]?.metodo,data:opcoes.hoje,confirmado:true}}:{motivo:e.motivo,...(e.acao==='estornar'?{confirmado:true}:{})})});},async operarParcela(pedido,entrada){await exec.executar({...entrada,pedidoId:pedido.id,revisaoRepasses:pedido.repasses?.revisao,confirmado:true});},async confirmar(pedido,entrada){await exec.executar({acao:entrada.acao==='receber'?'pedido-receber':'pedido-estornar',pedidoId:pedido.id,versao:pedido.versao,revisaoFinanceira:pedido.revisaoFinanceira??0,...(entrada.acao==='receber'?{parcelas:entrada.parcelas}:{motivo:entrada.motivo})});}};
 }
 return {chamar,montar};
}
// Reaproveita apenas o snapshot serializável, nunca o executor de gravações.
export function carEmCache(tenant:string,uid:string):SimulacaoRecebimentos|null{
 if(!carPersistidoAtivo(tenant)||!podeCacheWeb(tenant,uid,true))return null;
 const dados=cacheWeb.anterior<SnapshotCar>('car',chaveCar(tenant,uid),true);
 return dados?prepararCar(tenant,uid).montar(dados):null;
}
export async function abrirCarLocal(tenant:string,uid:string,forcar=false):Promise<SimulacaoRecebimentos>{
 const auth=getAuth(getWebFirebaseApp());if(auth.currentUser?.uid!==uid||!navigator.onLine)throw Error('Sessão ou conexão indisponível.');
 const {chamar,montar}=prepararCar(tenant,uid),escopo=cacheWeb.estado();
 const dados=await cacheWeb.consultar('car',chaveCar(tenant,uid),()=>carregarCarLocal(chamar,true),{ttl:CACHE_TTL.car,permitido:podeCacheWeb(tenant,uid,true),forcar});
 if(!cacheWeb.valido(escopo)||auth.currentUser?.uid!==uid||!navigator.onLine)throw Error('Sessão alterada.');
 return montar(dados);
}
