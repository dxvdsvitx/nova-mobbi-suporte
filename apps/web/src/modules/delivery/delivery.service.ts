import {cacheWeb,podeCacheWeb,alterarCacheWeb,invalidarCacheWebConfirmado,CACHE_TTL,chaveModoFinanceiro} from '../../services/cache-sessao';
import {comandoFretes,TIPOS_FRETES} from './fretes-comandos.service';
import {comandoDelivery,comandoDeliveryConfirmado,TIPOS_DELIVERY,deliveryFundacaoAtiva} from './delivery-comandos.service';
import {deliveryContingenciaAtiva,deliveryContingenciaSDK} from './delivery-contingencia.service';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {endpointPedidos} from '../pedidos/pedidos.service';
import type {EnderecoLoja} from '../configuracoes/configuracoes.model.mjs';
import type {OrigemMapa} from './delivery.mapa.mjs';
import type {AtorCancelamentoDelivery,BaseDelivery,Bairro,ConfigFrete} from './delivery.model.mjs';
export function deliveryPermissoesAtivas(){return import.meta.env.VITE_MOBBI_DELIVERY_ATIVO==='1'&&Boolean(endpointPedidos());}
// Fase 2: comandos de Fretes pela fundação (Worker /v2/comandos ou Firebase direto). OFF até o Worker ser publicado.
const fretesFundacaoAtiva=()=>import.meta.env.VITE_MOBBI_FRETES_FUNDACAO_ATIVA==='1';
export function deliveryAtivo(tenant:string){return deliveryPermissoesAtivas()&&tenant===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT;}
export type AcaoDelivery={acao:'aceitar'|'entregar';pedidoId:string}|{acao:'cancelar';pedidoId:string;motivo:string}|{acao:'ocorrencia';pedidoId:string;motivo:string;observacao:string;retornar:boolean}|{acao:'agrupar';ids:string[]}|{acao:'desagrupar';saida:string};
export type FretesDelivery={modoContingencia?:boolean;config:ConfigFrete;bairros:Bairro[];revisao:number;enderecoLoja?:string;origemLoja?:OrigemMapa|null;enderecoOperacao?:EnderecoLoja|null;revisaoOrigem?:number;revisarOrigem?:boolean};
export type ConsultaDelivery={modoContingencia?:boolean;consultaParcial?:boolean;base:BaseDelivery;ator:AtorCancelamentoDelivery;permissoes:string[]};
import type {DadosFreteAvulso} from './frete-pedido.model.mjs';
export class DeliveryErro extends Error{constructor(message:string,public codigo?:string){super(message);}}
type AcaoFretes={acao:'cotar';atendimento:{bairro:string;cidade:string;uf:string};subtotalCentavos:number;avulso?:DadosFreteAvulso}|{acao:'fretes'}|{acao:'resolver-origem';revisaoOrigem:number;localizacao:OrigemMapa}|{acao:'bairro';revisao:number;revisaoOrigem?:number;bairro:Bairro}|{acao:'mapear';revisao:number;revisaoOrigem?:number;config:ConfigFrete;bairros:Bairro[]}|{acao:'reajustar';revisao:number;config:ConfigFrete;ids:string[]};
export async function deliveryRequest<T>(tenant:string,uid:string,acao:AcaoDelivery|AcaoFretes|{acao:'listar';visao:'entregas'|'corridas'},forcar=false):Promise<T>{
 const operar=()=>deliveryReal<T>(tenant,uid,acao);
 if(acao.acao==='fretes')return cacheWeb.consultar('delivery-fretes',[tenant,uid],operar,{ttl:CACHE_TTL.fretes,permitido:podeCacheWeb(tenant,uid)&&chaveModoFinanceiro(uid,tenant)!==null,forcar});
 if(acao.acao==='listar')return cacheWeb.consultar('delivery-entregas',[tenant,uid,acao.visao],operar,{ttl:CACHE_TTL.delivery,permitido:podeCacheWeb(tenant,uid)&&chaveModoFinanceiro(uid,tenant)!==null,forcar});
 if(acao.acao==='cotar')return operar();
 if(acao.acao==='cancelar'){
  const escopo=cacheWeb.estado();
  const resultado=await deliveryReal<{ok:boolean;codigo?:string}>(tenant,uid,acao);
  if(resultado.ok&&resultado.codigo!=='DUPLICADO')invalidarCacheWebConfirmado(tenant,uid,escopo,['delivery-entregas','car','cem','visao-geral']);
  return resultado as T;
 }
 return alterarCacheWeb(['delivery-fretes','delivery-entregas'],operar);
}
async function deliveryReal<T>(tenant:string,uid:string,acao:AcaoDelivery|AcaoFretes|{acao:'listar';visao:'entregas'|'corridas'}):Promise<T>{
 if(!deliveryAtivo(tenant))throw Error('Delivery não habilitado.');
 if(deliveryFundacaoAtiva()&&['aceitar','agrupar','desagrupar','entregar','ocorrencia','cancelar'].includes(acao.acao)){
  if(acao.acao==='cancelar'){
   const {codigo}=await comandoDeliveryConfirmado(tenant,TIPOS_DELIVERY.CORRIDA,{...acao});
   return {ok:true,codigo} as T;
  }
  await comandoDelivery(tenant,TIPOS_DELIVERY.CORRIDA,{...acao});
  return {ok:true} as T;
 }
 if(fretesFundacaoAtiva()&&['bairro','mapear','reajustar','resolver-origem'].includes(acao.acao)){
  const tipo=acao.acao==='bairro'?TIPOS_FRETES.BAIRRO:acao.acao==='mapear'?TIPOS_FRETES.MAPEAR:acao.acao==='reajustar'?TIPOS_FRETES.REAJUSTAR:TIPOS_FRETES.RESOLVER_ORIGEM;
  const {acao:_acao,...parametros}=acao as Record<string,unknown>;
  await comandoFretes(tenant,tipo,parametros);
  return deliveryReal<T>(tenant,uid,{acao:'fretes'} as AcaoFretes);
 }
 if(deliveryContingenciaAtiva(tenant)){const sdk=deliveryContingenciaSDK(tenant,uid),p=await sdk.politica();if(p.ativa){try{return await sdk.executar(acao,p) as T;}catch(e){if(e&&typeof e==='object'&&'codigo' in e&&typeof e.codigo==='string')throw new DeliveryErro(e instanceof Error?e.message:'Não foi possível confirmar a operação.',e.codigo);throw e;}}}
 const auth=getAuth(getWebFirebaseApp()),user=auth.currentUser;
 if(!user||user.uid!==uid)throw Error('Sessão alterada.');
 const token=await user.getIdToken();
 const res=await fetch(endpointPedidos()+'/v2/delivery',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({estabelecimentoId:tenant,...acao}),cache:'no-store',signal:AbortSignal.timeout(45000),redirect:'error'});
 const dados=await res.json().catch(()=>null);
 if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
 if(!res.ok||!dados)throw new DeliveryErro(dados?.erro||'Não foi possível confirmar a operação. Atualize a consulta.',dados?.codigo);
 return dados as T;
}
