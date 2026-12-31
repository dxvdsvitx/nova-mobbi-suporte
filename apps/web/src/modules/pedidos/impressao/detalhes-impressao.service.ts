import {doc,getDocFromServer,getFirestore} from 'firebase/firestore';
import {contingenciaIntegradaHabilitada,contingenciaIntegradaSDK} from '../contingencia-integrada.service';
import {projetarExpedicaoLocal,lerExpedicaoApoio,type ExpedicaoLocal} from './expedicao-local.model.mjs';
import {permissoesDoVinculo,permissaoConcedida} from '../../usuarios/permissoes.model.mjs';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp} from '../../../services/firebase-auth';
import {endpointPedidos} from '../pedidos.service';
import {comandoDelivery,TIPOS_DELIVERY,deliveryFundacaoAtiva} from '../../delivery/delivery-comandos.service';
import type {ResumoFilaPedido} from '../pedidosFila.model.mjs';

export function impressaoDetalhesAtiva(tenant:string){
  return import.meta.env.VITE_MOBBI_PEDIDOS_IMPRESSAO_DETALHES_ATIVA==='1'&&import.meta.env.VITE_MOBBI_IMPRESSAO_ATIVA==='1'&&tenant===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT&&Boolean(endpointPedidos());
}

// Dados pessoais apenas sob demanda, na memória do modal, nunca em cache persistente.
export async function consultarDetalhesImpressao(tenant:string,uid:string,p:ResumoFilaPedido):Promise<ExpedicaoLocal>{
  const auth=getAuth(getWebFirebaseApp()),u=auth.currentUser;
  if(!impressaoDetalhesAtiva(tenant)||!u||u.uid!==uid||p.situacao!=='finalizado')throw Error('Consulta de expedição indisponível.');
  if(contingenciaIntegradaHabilitada(tenant)){
    const sdk=contingenciaIntegradaSDK(tenant,uid),politica=await sdk.politica();
    if(politica.ativa)return consultarExpedicaoDireta(tenant,uid,p);
  }
  if(p.estadoConciliacao==='pendente')throw Error('Dados da expedição indisponíveis no momento.');
  const entrada={estabelecimentoId:tenant,pedidoId:p.id,caixaSessaoId:p.caixaSessaoId,numeroPedido:p.numeroPedido,versao:p.versao,revisaoFinanceira:p.revisaoFinanceira??0};
  if(deliveryFundacaoAtiva())return comandoDelivery(tenant,TIPOS_DELIVERY.IMPRESSAO,entrada) as unknown as Promise<ExpedicaoLocal>;
  const token=await u.getIdToken();
  if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
  const r=await fetch(endpointPedidos()+'/v2/pedidos/impressao',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(entrada),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error(r.status===403?'Impressão não autorizada para esta conta.':'Não foi possível confirmar os dados da expedição. Atualize a fila e tente novamente.');
  const d=await r.json();
  if(auth.currentUser?.uid!==uid||!d||d.pedidoId!==p.id||d.situacao!=='finalizado'||d.caixaSessaoId!==p.caixaSessaoId||d.numeroPedido!==p.numeroPedido||d.versao!==p.versao||d.revisaoFinanceira!==entrada.revisaoFinanceira||d.atendimento?.tipo!==p.atendimento?.tipo)throw Error('Pedido ou sessão alterados. Atualize a fila.');
  if(d.atendimento.tipo==='entrega'&&['nomeCliente','telefone','endereco','numero','bairro','cidade','uf','cep'].some(k=>typeof d.atendimento[k]!=='string'||!d.atendimento[k].trim()))throw Error('Dados da expedição incompletos.');
  return d;
}

// A leitura de envelopes continua restrita ao responsável pelas Rules vigentes.
// Não conceder acesso ao inteiro documento a colaboradores para imprimir.
export async function consultarExpedicaoDireta(tenant:string,uid:string,p:ResumoFilaPedido):Promise<ExpedicaoLocal>{
 const app=getWebFirebaseApp(),auth=getAuth(app),db=getFirestore(app),u=auth.currentUser;
 if(!u||u.uid!==uid||!contingenciaIntegradaHabilitada(tenant))throw Error('Dados do pedido indisponíveis para este acesso.');
 const ler=async(c:string,id:string)=>{const s=await getDocFromServer(doc(db,'estabelecimentos',tenant,c,id));return s.exists()?s.data():null;};
 const v=await getDocFromServer(doc(db,'acessosWeb',uid)),a=v.data();
 if(!v.exists()||a?.uid!==uid||a.estabelecimentoId!==tenant||a.ativo!==true||a.revogado===true)throw Error('Acesso não autorizado.');
 const dono=uid===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID&&a.papel==='responsavel'&&a.gestaoWeb!==true;
 if(!dono){
  const c=await getDocFromServer(doc(db,'convitesWeb',u.email?.toLowerCase()??'')),perms=permissoesDoVinculo(a as Parameters<typeof permissoesDoVinculo>[0],c.data() as Parameters<typeof permissoesDoVinculo>[1]);
  if(!['pedidos.consultar','pedidos.valores','pedidos.imprimir'].every(k=>permissaoConcedida(perms,k)))throw Error('Impressão não autorizada.');
  const [expedicao,projecao,caixa,loja]=await Promise.all([ler('pedidosExpedicao',p.id),ler('pedidosOperacionaisValores',p.id),ler('caixaControle','atual'),ler('configuracoes','loja')]);
  if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
  return lerExpedicaoApoio({tenant,pedido:p,expedicao,projecao,caixa,loja,nomeEstabelecimento:a.nomeEstabelecimento});
 }
 const [registro,projecao,caixa,loja]=await Promise.all([ler(p.estadoConciliacao==='pendente'?'pedidosContingencia':'pedidos',p.id),ler('pedidosOperacionaisValores',p.id),ler('caixaControle','atual'),ler('configuracoes','loja')]);
 if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
 return projetarExpedicaoLocal({tenant,pedido:p,registro,projecao,caixa,loja,nomeEstabelecimento:a.nomeEstabelecimento});
}
