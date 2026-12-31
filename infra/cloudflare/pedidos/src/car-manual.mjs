import {leituraContingenciaLocal} from './contingencia-financeira-leitura.mjs';
/** CAR etapa 2, fundação transacional de receitas manuais. Sem rota HTTP pública.
 *  Adaptador de laboratório exige projeto demo e loopback. Não altera pedidos. */
import {consultarPedidosCar,operarParcelaPedidoCar} from './car-pedidos-consulta.mjs';
import {FalhaPedido} from './operacao.mjs';
import {avaliarPermissaoPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {permissoesDoVinculo,permissaoConcedida} from '../../../../apps/web/src/modules/usuarios/permissoes.model.mjs';
import {marcarUtilizacao,vazioCadastros} from '../../../../apps/web/src/modules/financeiro/cadastros.model.mjs';
import {dataValida,janelaFinanceira} from '../../../../apps/web/src/modules/financeiro/periodo.model.mjs';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,k)=>obj(x)&&Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const text=(x,min,max)=>typeof x==='string'&&x.trim().length>=min&&x.length<=max;
const rev=x=>Number.isSafeInteger(x)&&x>=1&&x<Number.MAX_SAFE_INTEGER;
const valor=x=>Number.isSafeInteger(x)&&x>0&&x<=99999999;
const estados=['pendentes','recebidos','estornos','estornados'];
const exigir=(ok,m,status=409)=>{if(!ok)throw new FalhaPedido(status,m,'car_manual');};
const canon=x=>Array.isArray(x)?`[${x.map(canon).join(',')}]`:obj(x)?`{${Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')}}`:JSON.stringify(x);
const baixa=x=>keys(x,['formaId','data','confirmado'])&&id(x.formaId)&&dataValida(x.data)&&x.confirmado===true;
const base=['acao','estabelecimentoId'];
export function validarCarManual(p){
 const m=[...base,'receitaId','operacaoId'], r=[...m,'revisao'];
 let ok=obj(p)&&id(p.estabelecimentoId);
 if(ok)switch(p.acao){
 case 'opcoes':ok=keys(p,base);break;
 case 'pedidos-integrados':ok=keys(p,[...base,'revisaoConsulta'])&&Number.isSafeInteger(p.revisaoConsulta)&&p.revisaoConsulta>=0;break;
 case 'liquidar-parcela':case 'devolver-parcela':ok=keys(p,[...base,'pedidoId','operacaoId','parcela','revisaoRepasses','valorCentavos','motivo','confirmado'])&&/^p_[a-f0-9]{48}$/.test(p.pedidoId)&&id(p.operacaoId)&&[0,1].includes(p.parcela)&&Number.isSafeInteger(p.revisaoRepasses)&&p.revisaoRepasses>=0&&Number.isSafeInteger(p.valorCentavos)&&p.valorCentavos>=0&&p.valorCentavos<=99999999&&text(p.motivo,3,300)&&p.confirmado===true;break;
 case 'consultar':ok=keys(p,[...base,'receitaId'])&&id(p.receitaId);break;
 case 'listar':ok=keys(p,[...base,'estado','clienteId','cursor','revisaoConsulta'])&&['',...estados].includes(p.estado)&&(p.clienteId===''||id(p.clienteId))&&!(p.estado&&p.clienteId)&&(p.cursor===null||id(p.cursor))&&(p.cursor===null?p.revisaoConsulta===null:Number.isSafeInteger(p.revisaoConsulta)&&p.revisaoConsulta>=0);break;
 case 'criar':{const d=p.dados;ok=keys(p,[...m,'dados','baixa'])&&id(p.receitaId)&&id(p.operacaoId)&&keys(d,['descricao','categoriaId','clienteId','data','vencimento','totalCentavos'])&&text(d.descricao,2,120)&&id(d.categoriaId)&&(d.clienteId===''||id(d.clienteId))&&dataValida(d.data)&&dataValida(d.vencimento)&&d.vencimento>=d.data&&valor(d.totalCentavos)&&(p.baixa===null||baixa(p.baixa));break;}
 case 'receber':ok=keys(p,[...r,'baixa'])&&id(p.receitaId)&&id(p.operacaoId)&&rev(p.revisao)&&baixa(p.baixa);break;
 case 'cancelar-solicitacao-estorno':
 case 'solicitar-estorno':ok=keys(p,[...r,'motivo'])&&id(p.receitaId)&&id(p.operacaoId)&&rev(p.revisao)&&text(p.motivo,3,300);break;
 case 'estornar':ok=keys(p,[...r,'motivo','confirmado'])&&id(p.receitaId)&&id(p.operacaoId)&&rev(p.revisao)&&text(p.motivo,3,300)&&p.confirmado===true;break;
 default:ok=false;
 }
 exigir(ok,'Solicitação CAR inválida.',400);return p;
}
export function validarRegistroCar(d,t,rid){
 exigir(d?.esquema===1&&d.estabelecimentoId===t&&d.id===rid&&id(rid)&&rev(d.revisao)&&estados.includes(d.estado)&&valor(d.totalCentavos)&&id(d.categoriaId)&&(d.clienteId===''||id(d.clienteId))&&dataValida(d.data)&&dataValida(d.vencimento)&&d.vencimento>=d.data&&text(d.descricao,2,120),'Receita inconsistente.');
 const b=d.baixa;
 exigir(d.estado==='pendentes'?b===null&&d.solicitacaoEstorno===null&&d.estorno===null:obj(b)&&id(b.formaId)&&id(b.contaId)&&dataValida(b.data)&&b.data>=d.data&&b.valorCentavos===d.totalCentavos&&typeof b.movimentoId==='string'&&/^cem_car_[A-Za-z0-9_-]{1,80}$/.test(b.movimentoId),'Baixa inconsistente.');
 if(d.estado!=='pendentes')exigir(d.estado==='recebidos'?d.solicitacaoEstorno===null&&d.estorno===null:obj(d.solicitacaoEstorno)&&(d.estado==='estornos'?d.estorno===null:obj(d.estorno)),'Estorno inconsistente.');
 return d;
}
const secs=['categorias','pessoas','contas','formas-de-pagamento'];
async function carregarCadastros(tx,b,t){
 const paths=secs.map(s=>`${b}/financeiroCadastros/${s}`),docs=await tx.ler(paths),base=vazioCadastros();
 for(let i=0;i<secs.length;i++){const d=docs[i],s=secs[i];if(!d)continue;exigir(d.esquema===1&&d.estabelecimentoId===t&&d.secao===s&&rev(d.revisao)&&Array.isArray(d.registros)&&d.registros.length<=200&&d.registros.every(r=>id(r.id)&&typeof r.ativo==='boolean'&&typeof r.jaUtilizado==='boolean')&&new Set(d.registros.map(r=>r.id)).size===d.registros.length,'Cadastros inconsistentes.');base[s]=d.registros;}
 return {paths,docs,base};
}
const liquidacaoImediata=f=>f.prazoDias===0&&f.taxaBps===0&&f.tarifaCentavos===0&&f.parcelasMin===1&&f.parcelasMax===1;
function cadastroAtivo(c,s,i){const r=c.base[s].find(r=>r.id===i&&r.ativo);exigir(r,'Cadastro vinculado inexistente ou inativo.',400);return r;}
export async function operarCarManual(tx,ident,p,{uidResponsavel,agora=new Date(),admissaoDireta=false}={}){
 p=validarCarManual(p);const t=p.estabelecimentoId,b=`estabelecimentos/${t}`;
 // O adaptador também bloqueia qualquer gravação fora do laboratório, independentemente da autorização.
 exigir((tx.carLaboratorio===true||tx.carPilotoTenant===t)&&tx.cemIndexado===true,'Fundação CAR disponível somente no laboratório indexado.',503);
 exigir(id(ident?.uid)&&typeof ident.email==='string'&&ident.email.length<=254&&/^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(ident.email)&&ident.email===ident.email.toLowerCase(),'Acesso negado.',403);
 const [e,plano,infra]=await tx.ler([b,`planosWeb/${t}`,'infraestrutura/pedidosContingencia']);
 const [v,c]=admissaoDireta?[null,null]:await tx.ler([`acessosWeb/${ident.uid}`,`convitesWeb/${ident.email}`]);
 const dono=ident.uid===uidResponsavel&&v?.gestaoWeb!==true&&v?.revogado!==true&&avaliarPermissaoPedido({autenticacao:ident,vinculo:v,estabelecimento:e,plano},t,'consultar').permitido;
 const col=v?.uid===ident.uid&&v?.email===ident.email&&v?.estabelecimentoId===t&&v?.revogado!==true&&e?.situacao==='ativo'&&['essencial','plus','pro'].includes(e.plano)&&plano?.estabelecimentoId===t&&plano?.plano===e.plano;
 const perms=permissoesDoVinculo(v,c),tem=a=>admissaoDireta||dono||col&&permissaoConcedida(perms,`financeiro.${a}`);
 if(admissaoDireta)exigir(e?.situacao==='ativo'&&plano?.estabelecimentoId===t&&plano.plano===e.plano&&['criar','receber','solicitar-estorno','cancelar-solicitacao-estorno','estornar','liquidar-parcela','devolver-parcela'].includes(p.acao),'Registro admitido inconsistente.');
 exigir(tem('consultar'),'Acesso negado.',403);
 // Criar a pendência e liquidar dinheiro são permissões independentes.
 if(p.acao==='criar'){exigir(tem('lancar'),'Acesso negado.',403);if(p.baixa!==null)exigir(tem('receber'),'Acesso negado.',403);}
 if(['receber','liquidar-parcela'].includes(p.acao))exigir(tem('receber'),'Acesso negado.',403);
 if(['solicitar-estorno','estornar','devolver-parcela'].includes(p.acao))exigir(tem('estornar'),'Acesso negado.',403);
 if(p.acao==='cancelar-solicitacao-estorno')exigir(tem('cancelar-solicitacao-estorno'),'Acesso negado.',403);
 const leituraContingencia=leituraContingenciaLocal(tx,infra,'car',p.acao);exigir(infra?.ativa===false||leituraContingencia,'CAR indisponível no modo de contingência.',409);
 let hoje;try{exigir(typeof plano?.fusoHorario==='string','Fuso do estabelecimento indisponível.');hoje=janelaFinanceira(plano.fusoHorario,agora).hoje;}catch{throw new FalhaPedido(409,'Fuso do estabelecimento indisponível.','car_manual');}
 if(p.acao==='pedidos-integrados')return consultarPedidosCar(tx,t,p.revisaoConsulta);
 if(['liquidar-parcela','devolver-parcela'].includes(p.acao))return operarParcelaPedidoCar(tx,ident,p,hoje);
 if(p.acao==='opcoes'){
  // Projeção mínima autorizada, sem documentos, contatos, saldos iniciais ou detalhes bancários.
  const {base}=await carregarCadastros(tx,b,t);
  const categorias=tem('lancar')?base.categorias.filter(r=>r.ativo&&r.natureza==='Receita'&&(!r.paiId||base.categorias.some(p=>p.id===r.paiId&&p.ativo&&p.natureza==='Receita'))).map(({id,nome,paiId})=>({id,nome,paiId})):[];
  const clientes=tem('lancar')?base.pessoas.filter(r=>r.ativo&&r.papeis?.includes('Cliente')).map(({id,nome,tipoPessoa})=>({id,nome,tipoPessoa})):[];
  const formas=tem('receber')?base['formas-de-pagamento'].filter(r=>r.ativo&&liquidacaoImediata(r)&&base.contas.some(c=>c.id===r.contaId&&c.ativo)).map(({id,nome,metodo,contaId})=>{const c=base.contas.find(x=>x.id===contaId);return {id,nome,metodo,contaId,contaNome:c.nome};}):[];
  return {hoje,criar:!leituraContingencia&&tem('lancar'),receber:!leituraContingencia&&tem('receber'),estornar:!leituraContingencia&&tem('estornar'),cancelarSolicitacaoEstorno:!leituraContingencia&&tem('cancelar-solicitacao-estorno'),categorias,clientes,formas};
 }
 if(p.acao==='listar'){
  const [controle]=await tx.ler([`${b}/financeiroCarControle/atual`]);exigir(!controle||controle.esquema===1&&controle.estabelecimentoId===t&&rev(controle.revisao),'Controle CAR inconsistente.');const revisaoConsulta=controle?.revisao??0;exigir(p.cursor===null||p.revisaoConsulta===revisaoConsulta,'Dados alterados durante a consulta. Atualize a listagem.');
  const docs=await tx.listarCarManual(t,11,p.estado,p.clienteId,p.cursor);exigir(controle||!docs.length,'Receitas sem controle financeiro.');const itens=docs.slice(0,10).map(({id,dados})=>validarRegistroCar(dados,t,id));return {itens,cursor:docs.length>10?itens.at(-1).id:null,revisaoConsulta};
 }
 const rp=`${b}/financeiroCarReceitas/${p.receitaId}`;
 if(p.acao==='consultar'){const [d]=await tx.ler([rp]);exigir(d,'Receita não encontrada.',404);return validarRegistroCar(d,t,p.receitaId);}
 const ep=`${b}/financeiroCarAuditoria/${p.operacaoId}`,cp=`${b}/financeiroCarControle/atual`, cemPath=`${b}/financeiroCemControle/atual`;
 const [anterior,event,controle]=await tx.ler([rp,ep,cp]),intencao=canon(p);
 if(event){exigir(event.esquema===1&&event.estabelecimentoId===t&&event.atorUid===ident.uid&&event.receitaId===p.receitaId&&event.intencao===intencao,'Identificador de operação em uso.');return {...event.resultado,repetida:true};}
 exigir(!controle||controle.esquema===1&&controle.estabelecimentoId===t&&rev(controle.revisao),'Controle CAR inconsistente.');exigir(controle||!anterior,'Receita sem controle financeiro.');
 let nova,refs=[],cad=null;
 if(p.acao==='criar'){
  exigir(!anterior,'Receita já cadastrada.');exigir(p.dados.data<=hoje,'Data do lançamento futura.',400);cad=await carregarCadastros(tx,b,t);
  const cat=cadastroAtivo(cad,'categorias',p.dados.categoriaId);exigir(cat.natureza==='Receita','Selecione uma categoria de receita.',400);
  refs.push({secao:'categorias',id:cat.id});let cliente=null;
  if(p.dados.clienteId){cliente=cadastroAtivo(cad,'pessoas',p.dados.clienteId);exigir(cliente.papeis?.includes('Cliente'),'Pessoa não classificada como cliente.',400);refs.push({secao:'pessoas',id:cliente.id});}
  nova={esquema:1,estabelecimentoId:t,id:p.receitaId,revisao:1,...p.dados,descricao:p.dados.descricao.trim(),categoria:cat.nome,cliente:cliente?.nome??'',estado:'pendentes',baixa:null,solicitacaoEstorno:null,estorno:null};
 }else{
  exigir(anterior,'Receita não encontrada.',404);validarRegistroCar(anterior,t,p.receitaId);exigir(anterior.revisao===p.revisao,'Receita alterada. Atualize a consulta.');nova={...anterior,revisao:anterior.revisao+1};
 }
 const writes=[];
 const vaiReceber=p.acao==='receber'||p.acao==='criar'&&p.baixa!==null;
 const vaiEstornar=p.acao==='estornar';
 if(vaiReceber||vaiEstornar){
  const [cem]=await tx.ler([cemPath]);exigir(!cem||cem.esquema===1&&cem.estabelecimentoId===t&&rev(cem.revisao),'Controle CEM inconsistente.');
  const mid='car_'+p.operacaoId,mp=`${b}/financeiroCemMovimentos/${mid}`;const [existente]=await tx.ler([mp]);exigir(!existente,'Movimento já existente.');
  let movimento;
  if(vaiReceber){
   exigir(nova.estado==='pendentes','Receita não está pendente.');cad??=await carregarCadastros(tx,b,t);const f=cadastroAtivo(cad,'formas-de-pagamento',p.baixa.formaId),conta=cadastroAtivo(cad,'contas',f.contaId);
   // Apenas liquidação efetiva, à vista e sem taxa automática. Não antecipa repasses.
   exigir(liquidacaoImediata(f),'Forma com prazo, taxa ou parcelamento exige fluxo de liquidação ainda não habilitado.',400);
   exigir(p.baixa.data>=nova.data&&p.baixa.data>=conta.dataReferencia&&p.baixa.data<=hoje,'Data de recebimento inválida.',400);
   refs.push({secao:'formas-de-pagamento',id:f.id},{secao:'contas',id:conta.id});
   movimento={id:'cem_'+mid,tipo:'entrada',origem:'receber',descricao:'Recebimento · '+nova.descricao,data:p.baixa.data,entradas:[{contaId:conta.id,centavos:nova.totalCentavos}],registradoPor:ident.uid,estornoDe:null};
   nova={...nova,estado:'recebidos',baixa:{formaId:f.id,formaNome:f.nome,metodo:f.metodo,contaId:conta.id,contaNome:conta.nome,data:p.baixa.data,valorCentavos:nova.totalCentavos,movimentoId:movimento.id}};
  }else{
   exigir(nova.estado==='estornos','Solicite o estorno antes de confirmar a devolução.');const q=nova.baixa,[original]=await tx.ler([`${b}/financeiroCemMovimentos/${q.movimentoId.slice(4)}`]);
   exigir(original?.esquema===1&&original.estabelecimentoId===t&&original.carReceitaId===nova.id&&original.movimento?.id===q.movimentoId&&original.movimento.origem==='receber'&&original.movimento.tipo==='entrada'&&original.movimento.data===q.data&&original.movimento.estornoDe===null&&canon(original.movimento.entradas)===canon([{contaId:q.contaId,centavos:nova.totalCentavos}]),'Movimentação original inconsistente.');
   exigir(hoje>=q.data,'Data de devolução inválida.');movimento={id:'cem_'+mid,tipo:'estorno',origem:'receber',descricao:'Devolução · '+nova.descricao,data:hoje,entradas:[{contaId:q.contaId,centavos:-nova.totalCentavos}],registradoPor:ident.uid,estornoDe:q.movimentoId};
   nova={...nova,estado:'estornados',estorno:{data:hoje,motivo:p.motivo.trim(),movimentoId:movimento.id,atorUid:ident.uid}};
  }
  writes.push({path:mp,dados:{esquema:1,estabelecimentoId:t,atorUid:ident.uid,carReceitaId:nova.id,intencao,movimento}},{path:cemPath,dados:{esquema:1,estabelecimentoId:t,revisao:(cem?.revisao??0)+1}});
 }
 if(p.acao==='solicitar-estorno'){exigir(nova.estado==='recebidos','Receita não está recebida.');nova={...nova,estado:'estornos',solicitacaoEstorno:{data:hoje,motivo:p.motivo.trim(),atorUid:ident.uid}};}
 if(p.acao==='cancelar-solicitacao-estorno'){exigir(nova.estado==='estornos','Somente solicitação de estorno pendente pode ser cancelada.');nova={...nova,estado:'recebidos',solicitacaoEstorno:null,ultimoCancelamentoEstorno:{data:hoje,motivo:p.motivo.trim(),atorUid:ident.uid}};}
 if(refs.length){let vinculado;try{vinculado=marcarUtilizacao(cad.base,refs);}catch(err){throw new FalhaPedido(400,err.message,'car_manual');}for(let i=0;i<secs.length;i++){const s=secs[i];if(vinculado[s]!==cad.base[s])writes.push({path:cad.paths[i],dados:{...cad.docs[i],revisao:cad.docs[i].revisao+1,registros:vinculado[s]}});}}
 validarRegistroCar(nova,t,nova.id);const resultado={id:nova.id,revisao:nova.revisao,estado:nova.estado};
 writes.push({path:rp,dados:nova},{path:ep,dados:{esquema:1,estabelecimentoId:t,receitaId:nova.id,atorUid:ident.uid,acao:p.acao,intencao,anterior,posterior:nova,resultado,data:hoje}},{path:cp,dados:{esquema:1,estabelecimentoId:t,revisao:(controle?.revisao??0)+1,ultimaOperacao:p.operacaoId}});
 await tx.gravarCarManual(t,writes,hoje);return {...resultado,repetida:false};
}
