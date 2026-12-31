import {doc,getDocFromServer,getFirestore,runTransaction} from 'firebase/firestore';
import {executarComandoConfiguracoes,TIPOS_CONFIGURACOES} from './configuracoes-comandos.service';
import {chaveComando,exigirComando} from '../../services/politica-modo';
import {contingenciaIntegradaHabilitada,contingenciaIntegradaSDK} from '../pedidos/contingencia-integrada.service';
import {permissoesDoVinculo,permissaoConcedida} from '../usuarios/permissoes.model.mjs';
import {validarProjecao,CAMINHO_PROJECAO} from '../pedidos/contingencia-web.model.mjs';
import {prepararDadosLojaDireta,projetarDadosLojaDireta} from './configuracoes-direta.model.mjs';
import {fretesVazios} from '../../../../../infra/cloudflare/pedidos/src/delivery.mjs';
import {prepararArquivoFrete} from '../delivery/fretes-historico.model.mjs';
import {cacheWeb,podeCacheWeb,alterarCacheWeb,CACHE_TTL,chaveModoFinanceiro} from '../../services/cache-sessao';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {endpointPedidos} from '../pedidos/pedidos.service';
import type {EnderecoLoja} from './configuracoes.model.mjs';
import type {OrigemMapa} from '../delivery/delivery.mapa.mjs';
export const configuracoesPermissoesAtivas=()=>import.meta.env.VITE_MOBBI_CONFIGURACOES_ATIVAS==='1'&&Boolean(endpointPedidos());
// Fase 2: comando pela fundação (Worker /v2/comandos ou Firebase direto). OFF até o Worker ser publicado.
const configuracoesFundacaoAtiva=()=>import.meta.env.VITE_MOBBI_CONFIGURACOES_FUNDACAO_ATIVA==='1';
export const configuracoesAtivas=(tenant:string)=>configuracoesPermissoesAtivas()&&tenant===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT;
export type DadosLoja={nome:string;endereco:EnderecoLoja;localizacao:OrigemMapa|null;revisao:number;revisaoOrigem:number};
export type ConsultaLoja={oficial:{nome:string;responsavel:string;email:string;plano:string;endereco:EnderecoLoja};dados:DadosLoja|null;podeEditar:boolean;cadastroDisponivel?:boolean};
type AcaoLoja={acao:'consultar'}|{acao:'salvar';revisao:number;nome:string;endereco:EnderecoLoja;localizacao:OrigemMapa|null};
export async function lojaRequest(tenant:string,uid:string,acao:AcaoLoja,forcar=false):Promise<ConsultaLoja>{
 if(!configuracoesAtivas(tenant))throw Error('Configurações não habilitadas.');
 const operar=()=>lojaReal(tenant,uid,acao);
 return acao.acao==='consultar'?cacheWeb.consultar('configuracoes',[tenant,uid],operar,{ttl:CACHE_TTL.configuracoes,permitido:podeCacheWeb(tenant,uid)&&chaveModoFinanceiro(uid,tenant)!==null,forcar}):alterarCacheWeb(['configuracoes','delivery-fretes'],operar);
}
async function lojaReal(tenant:string,uid:string,acao:AcaoLoja):Promise<ConsultaLoja>{
 if(!configuracoesAtivas(tenant))throw Error('Configurações não habilitadas.');
 const auth=getAuth(getWebFirebaseApp()),u=auth.currentUser;
 if(!u||u.uid!==uid)throw Error('Sessão alterada.');
 if(configuracoesFundacaoAtiva()&&acao.acao==='salvar'){
  const r=await executarComandoConfiguracoes(tenant,uid,TIPOS_CONFIGURACOES.DADOS_SALVAR,{revisao:acao.revisao,nome:acao.nome,endereco:acao.endereco,localizacao:acao.localizacao},chaveComando());
  exigirComando(r);
  return lojaReal(tenant,uid,{acao:'consultar'});
 }
 if(contingenciaIntegradaHabilitada(tenant)){const p=await contingenciaIntegradaSDK(tenant,uid).politica();if(p.ativa)return lojaDireta(tenant,uid,acao,p);}
 const token=await u.getIdToken();
 if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
 const r=await fetch(endpointPedidos()+'/v2/configuracoes',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({estabelecimentoId:tenant,...acao}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 const dados=await r.json().catch(()=>null);
 if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');
 if(!r.ok||!dados)throw Error(dados?.erro||'Não foi possível confirmar a operação. Atualize a consulta.');
 return dados;
}

async function lojaDireta(tenant:string,uid:string,acao:AcaoLoja,esperada:{ativa:boolean;versao:number}):Promise<ConsultaLoja>{
 const app=getWebFirebaseApp(),db=getFirestore(app),auth=getAuth(app),u=auth.currentUser;
 if(!u||u.uid!==uid||!u.email)throw Error('Sessão alterada.');
 const email=u.email.toLowerCase(),base='estabelecimentos/'+tenant,r=(p:string)=>doc(db,p);
 const conferir=()=>{if(auth.currentUser?.uid!==uid)throw Error('Sessão alterada.');};
 const executar=async(ler:(p:string)=>Promise<any>,gravar?:(p:string,d:any)=>void)=>{
  const [v,politica]=await Promise.all([ler('acessosWeb/'+uid),ler(CAMINHO_PROJECAO)]);
  const pol=validarProjecao(politica);
  if(!pol.ativa||pol.versao!==esperada.versao||v?.uid!==uid||v.email!==email||v.estabelecimentoId!==tenant||v.ativo!==true||v.revogado===true)throw Error('Acesso ou operação alterados. Atualize a consulta.');
  const dono=uid===import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID&&v.papel==='responsavel'&&v.gestaoWeb!==true;
  const perms=dono?[]:permissoesDoVinculo(v,await ler('convitesWeb/'+email));
  const pode=(a:string)=>dono||permissaoConcedida(perms,'configuracoes.dados.'+a);
  if(!pode('consultar')||acao.acao==='salvar'&&!pode('editar'))throw Error('Acesso não autorizado.');
  const [o,d]=await Promise.all([ler(base+'/configuracoes/oficialWeb'),ler(base+'/configuracoes/loja')]);
  const consulta=projetarDadosLojaDireta(tenant,o,d,pode('editar'),{nome:v.nomeEstabelecimento});
  if(acao.acao==='consultar')return consulta;
  const novo=prepararDadosLojaDireta(tenant,uid,acao,d,Date.now());
  if(d&&novo.revisaoOrigem!==d.revisaoOrigem){
   const tabela=await ler(base+'/deliveryFretes/atual');
   const histPath=base+'/deliveryFretesHistorico/'+(tabela?.revisao??0),hist=await ler(histPath);
   const arquivo=prepararArquivoFrete(tabela,d,hist);
   gravar!(histPath,arquivo);
   gravar!(base+'/deliveryFretes/atual',{...(tabela??fretesVazios(tenant)),revisao:(tabela?.revisao??0)+1,atualizadoPorUid:uid,atualizadoEm:novo.atualizadoEm});
  }
  conferir();gravar!(base+'/configuracoes/loja',novo);
  return projetarDadosLojaDireta(tenant,o,novo,true,{nome:v.nomeEstabelecimento});
 };
 const dados=(s:any)=>s.exists()?s.data():null;
 const resultado=acao.acao==='consultar'?await executar(async p=>dados(await getDocFromServer(r(p)))):await runTransaction(db,tx=>executar(async p=>dados(await tx.get(r(p))),(p,d)=>tx.set(r(p),d)));
 conferir();return resultado;
}
