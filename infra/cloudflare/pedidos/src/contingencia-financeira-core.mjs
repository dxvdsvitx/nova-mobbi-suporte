import {intencaoSequenciada,payloadRegistrado} from './recebimento-direto-contrato.mjs';
/** Administração do diário do piloto. Sem novos privilégios no SDK. */
import {FalhaPedido} from './operacao.mjs';
import {validarRecuperacaoFinanceira,recuperarIntencaoFinanceira,lerIntencaoFinanceira,COLECAO_INTENCOES,COLECAO_RECIBOS} from './contingencia-financeira-registro.mjs';
export const ROTA_CORE_FINANCEIRO='/v2/contingencia/financeiro';
const DIV='financeiroContingenciaDivergencias',id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const exigir=(ok,m,status=409)=>{if(!ok)throw new FalhaPedido(status,m,'contingencia_financeira_core');};
export function validarCoreFinanceiro(p){
 exigir(p&&typeof p==='object'&&!Array.isArray(p)&&['listar','aplicar'].includes(p.acao),'Solicitação inválida.',400);
 if(p.acao==='aplicar')return validarRecuperacaoFinanceira(p);
 exigir(Object.keys(p).length===2&&typeof p.estabelecimentoId==='string'&&(p.estabelecimentoId===''||id(p.estabelecimentoId)),'Escopo inválido.',400);return p;
}
async function autorizar(tx,admin){const [a,modo]=await tx.ler([`coreAdmins/${admin.uid}`,'infraestrutura/pedidosContingencia']);exigir(a?.role==='admin'&&a.ativo===true,'Administrador não autorizado.',403);return modo;}
export async function operarCoreFinanceiro(abrir,admin,p,{tenant,dono}){
 const b=`estabelecimentos/${tenant}`, ip=id=>`${b}/${COLECAO_INTENCOES}/${id}`,rp=id=>`${b}/${COLECAO_RECIBOS}/${id}`,dp=id=>`${b}/${DIV}/${id}`;
 exigir(id(admin?.uid)&&id(tenant)&&id(dono)&&(!p.estabelecimentoId||p.estabelecimentoId===tenant),'Fora do piloto financeiro.',403);
 const tx=await abrir();let erroDominio=null;
 try{
  const modo=await autorizar(tx,admin);
  if(p.acao==='listar'){
   const [est]=await tx.ler([b]);const pend=typeof tx.listarPendenciasDiarioCore==='function'?await tx.listarPendenciasDiarioCore(tenant):null;
   const intents=pend?pend.pendentes:await tx.listarDiarioCore(tenant,COLECAO_INTENCOES),recibos=pend?[]:await tx.listarDiarioCore(tenant,COLECAO_RECIBOS),div=pend?pend.divergencias:await tx.listarDiarioCore(tenant,DIV);
   const rs=new Map(recibos.map(x=>[x.id,x.dados])),ds=new Map(div.map(x=>[x.id,x.dados]));
   const linhas=intents.filter(x=>!rs.has(x.id)).map(({id,dados:d})=>{let invalida=false;try{lerIntencaoFinanceira(id,d,tenant,dono);}catch{invalida=true;}const erro=ds.get(id);return {id,modulo:d.modulo,acao:d.acao,criadoEm:d.criadoEm,ordem:intencaoSequenciada(d)?d.ordem:null,versao:d.versaoPolitica,estado:invalida||erro?'divergente':'pendente',motivo:invalida?'Intenção inválida.':erro?.motivo??'',dados:invalida?null:JSON.parse(payloadRegistrado(d))};});
   linhas.sort((a,b)=>a.ordem!==null&&b.ordem!==null?a.ordem-b.ordem:a.ordem===null&&b.ordem!==null?-1:a.ordem!==null&&b.ordem===null?1:String(a.criadoEm).localeCompare(String(b.criadoEm))||a.id.localeCompare(b.id));
   return {tenant,nome:typeof est?.nomeFantasia==='string'?est.nomeFantasia:tenant,ativa:modo?.ativa!==false,versao:modo?.versao,linhas};
  }
  exigir(modo?.ativa===false&&modo.versao===p.versaoEsperada,'Retorne ao modo padrão e consulte novamente.');
  const [gestor]=await tx.ler([`acessosWeb/${dono}`]);exigir(gestor?.uid===dono&&typeof gestor.email==='string','Gestor original indisponível.',403);
  try{return await recuperarIntencaoFinanceira(tx,{uid:dono,email:gestor.email},p,{uidResponsavel:dono,adminCore:admin});}
  catch(e){if(e instanceof FalhaPedido&&[400,409].includes(e.status)&&['car_manual','contas_pagar','cem','cem_validacao','cadastros_financeiros','conciliacao','contingencia_efeitos','financeiro_conflito','financeiro_entrada'].includes(e.codigo))erroDominio=e;else throw e;}
 }finally{await tx.fechar();}
 // Só falhas determinísticas dos operadores viram divergência. Rede, commit incerto e concorrência não viram descarte.
 const outra=await abrir();try{const modo=await autorizar(outra,admin);const [d,r]=await outra.ler([ip(p.intencaoId),rp(p.intencaoId),dp(p.intencaoId)]);exigir(modo?.ativa===false&&modo.versao===p.versaoEsperada&&d&&!r,'Estado alterado. Consulte novamente.');
 await outra.gravarDivergenciaCore(tenant,p.intencaoId,{esquema:1,estabelecimentoId:tenant,intencaoId:p.intencaoId,atorCoreUid:admin.uid,versao:modo.versao,codigo:erroDominio.codigo,motivo:erroDominio.message.slice(0,300)});return {id:p.intencaoId,estado:'divergente',motivo:erroDominio.message};
 }finally{await outra.fechar();}
}
