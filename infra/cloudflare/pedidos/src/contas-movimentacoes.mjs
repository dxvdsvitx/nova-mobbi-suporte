import {leituraContingenciaLocal} from './contingencia-financeira-leitura.mjs';
import {lerIndiceCem,baseIndice,saldoIndiceNaData,consultarPaginaIndice,marcarEstornados} from './cem-indice.mjs';
/** CEM: laboratório descartável. CAP é a fonte canônica das baixas. */
import {FalhaPedido} from './operacao.mjs';
import {avaliarPermissaoPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {permissoesDoVinculo,permissaoConcedida} from '../../../../apps/web/src/modules/usuarios/permissoes.model.mjs';
import {registrarMovimentacao,estornarMovimentacao,saldoConta,TIPOS,ORIGENS} from '../../../../apps/web/src/modules/financeiro/contas-movimentacoes.model.mjs';
import {janelaFinanceira,dataValida} from '../../../../apps/web/src/modules/financeiro/periodo.model.mjs';
export const ROTA_CEM='/v2/financeiro/contas-e-movimentacoes';
export const LIMITE_CEM=600; // limite explícito do laboratório; nunca retornar saldo parcial.
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,k)=>obj(x)&&Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const exigir=(ok,m,status=409)=>{if(!ok)throw new FalhaPedido(status,m,'cem');};
const canon=x=>Array.isArray(x)?`[${x.map(canon).join(',')}]`:obj(x)?`{${Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')}}`:JSON.stringify(x);
function filtroPagina(p){const f=p.filtros;return keys(p,['estabelecimentoId','acao','modo','filtros','pagina','versao'])&&['movimentos','transferencias','extrato'].includes(p.modo)&&Number.isSafeInteger(p.pagina)&&p.pagina>=0&&p.pagina<=1000000&&typeof p.versao==='string'&&p.versao.length<=100&&keys(f,['contaId','tipo','origem','inicio','fim','busca','direcao','minimo','maximo'])&&(f.contaId===''||id(f.contaId))&&(f.tipo===''||Object.hasOwn(TIPOS,f.tipo))&&(f.origem===''||Object.hasOwn(ORIGENS,f.origem))&&dataValida(f.inicio)&&dataValida(f.fim)&&typeof f.busca==='string'&&f.busca.length<=160&&['','entrada','saida'].includes(f.direcao)&&[f.minimo,f.maximo].every(n=>n===null||Number.isSafeInteger(n)&&n>=0)&&(f.minimo===null||f.maximo===null||f.minimo<=f.maximo)&&(p.modo==='extrato'?Boolean(f.contaId):f.direcao===''&&f.minimo===null&&f.maximo===null);}
export function validarCem(p){
 const ok=obj(p)&&id(p.estabelecimentoId)&&(['listar','resumo'].includes(p.acao)&&keys(p,['estabelecimentoId','acao'])||p.acao==='pagina'&&filtroPagina(p)||p.acao==='registrar'&&keys(p,['estabelecimentoId','acao','operacaoId','dados'])&&id(p.operacaoId)&&p.operacaoId.length<=90&&keys(p.dados,['tipo','data','contaId','destinoId','valor','descricao','direcao'])&&['entrada','saida','ajuste','transferencia'].includes(p.dados.tipo)&&id(p.dados.contaId)&&(p.dados.destinoId===''||id(p.dados.destinoId))&&dataValida(p.dados.data)&&typeof p.dados.valor==='string'&&p.dados.valor.length<=20&&typeof p.dados.descricao==='string'&&p.dados.descricao.length<=160&&['entrada','saida'].includes(p.dados.direcao)||p.acao==='estornar'&&keys(p,['estabelecimentoId','acao','operacaoId','movimentoId','motivo'])&&id(p.operacaoId)&&p.operacaoId.length<=90&&id(p.movimentoId)&&typeof p.motivo==='string'&&p.motivo.length<=160);
 exigir(ok,'Solicitação de movimentações inválida.',400);return p;
}
function projetarContas(d,t){if(!d)return [];exigir(d.esquema===1&&d.estabelecimentoId===t&&d.secao==='contas'&&Number.isSafeInteger(d.revisao)&&d.revisao>0&&Array.isArray(d.registros)&&d.registros.length<=200,'Cadastro de contas inconsistente.');const contas=d.registros.map(c=>{exigir(id(c.id)&&typeof c.nome==='string'&&typeof c.tipoConta==='string'&&typeof c.ativo==='boolean'&&Number.isSafeInteger(c.saldoInicialCentavos)&&dataValida(c.dataReferencia),'Conta financeira inconsistente.');return {id:c.id,nome:c.nome,tipo:c.tipoConta,instituicao:c.instituicao??'',ativo:c.ativo,saldoInicialCentavos:c.saldoInicialCentavos,dataReferencia:c.dataReferencia};});exigir(new Set(contas.map(c=>c.id)).size===contas.length,'Contas duplicadas.');return contas;}
export function montarRazao(contas,cap,manuais,t,hoje){
 const contasId=new Map(contas.map(c=>[c.id,c])),movimentos=[],capPagamentos=new Map();
 const adicionar=m=>{exigir(typeof m.id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(m.id)&&dataValida(m.data)&&m.data<=hoje&&Array.isArray(m.entradas)&&m.entradas.length>=1&&m.entradas.length<=2&&new Set(m.entradas.map(e=>e.contaId)).size===m.entradas.length&&m.entradas.every(e=>contasId.has(e.contaId)&&m.data>=contasId.get(e.contaId).dataReferencia&&Number.isSafeInteger(e.centavos)&&e.centavos!==0),'Histórico financeiro inconsistente ou anterior à referência.');exigir(m.entradas.length!==2||m.entradas[0].centavos+m.entradas[1].centavos===0,'Transferência sem contrapartida.');movimentos.push(m);};
 for(const {id:docId,dados:d} of cap){exigir(d.esquema===1&&d.estabelecimentoId===t&&['saida','reversao-saida'].includes(d.natureza)&&id(d.contaId)&&id(d.pagamentoId)&&Number.isSafeInteger(d.saidaCentavos)&&d.saidaCentavos>=0,'Movimento CAP inconsistente.');const chave=JSON.stringify([d.obrigacaoId,d.pagamentoId]);if(d.natureza==='saida'){exigir(!capPagamentos.has(chave),'Baixa CAP duplicada.');capPagamentos.set(chave,{id:'cap_'+docId,d});}}
 const reversoes=new Set();for(const {id:docId,dados:d} of cap){const chave=JSON.stringify([d.obrigacaoId,d.pagamentoId]),rev=d.natureza==='reversao-saida',original=capPagamentos.get(chave);exigir(original&&(!rev||!reversoes.has(chave)&&original.d.contaId===d.contaId&&original.d.saidaCentavos===d.saidaCentavos&&original.d.data<=d.data),'Reversão CAP inconsistente.');if(rev)reversoes.add(chave);if(d.saidaCentavos===0)continue;adicionar({id:'cap_'+docId,tipo:rev?'estorno':'saida',origem:'pagar',descricao:rev?'Reversão de pagamento · '+d.obrigacaoId:'Pagamento · '+d.obrigacaoId,data:d.data,entradas:[{contaId:d.contaId,centavos:(rev?1:-1)*d.saidaCentavos}],registradoPor:'Contas a pagar',estornoDe:rev?original.id:null,ordem:d.criadoEm??''});}
 const fonteReceber=new Map();
 for(const {id:docId,dados:d} of manuais){
  const m=d.movimento,manual=id(d.carReceitaId)&&docId.startsWith('car_')&&!d.carPedidoId,pedido=/^p_[a-f0-9]{48}$/.test(d.carPedidoId??'')&&!d.carReceitaId;
  const dinheiro=pedido&&docId===`pedido_${d.carPedidoId}_${m?.tipo==='entrada'?1:2}`,repasse=pedido&&/^repasse_[A-Za-z0-9_-]{1,80}$/.test(docId);
  const tipoFonte=manual?'receita:'+d.carReceitaId:dinheiro?'dinheiro:'+d.carPedidoId:repasse?'repasse:'+d.carPedidoId:null;
  const recebeValido=m?.origem==='receber'&&tipoFonte&&m.entradas?.length===1&&(m.tipo==='entrada'&&m.estornoDe===null&&m.entradas[0].centavos>0||m.tipo==='estorno'&&typeof m.estornoDe==='string'&&(manual?m.estornoDe.startsWith('cem_car_'):dinheiro?m.estornoDe===`cem_pedido_${d.carPedidoId}_1`:/^cem_repasse_[A-Za-z0-9_-]{1,80}$/.test(m.estornoDe))&&m.entradas[0].centavos<0);
  exigir(d.esquema===1&&d.estabelecimentoId===t&&id(d.atorUid)&&m?.id==='cem_'+docId&&(['manual','transferencia','ajuste','estorno'].includes(m.origem)||recebeValido)&&['entrada','saida','ajuste','transferencia','estorno'].includes(m.tipo),'Movimento CEM inconsistente.');
  if(recebeValido)fonteReceber.set(m.id,{tipoFonte,repasse});adicionar({...m,ordem:d.criadoEm??''});
 }
 const mapa=new Map(movimentos.map(m=>[m.id,m]));exigir(mapa.size===movimentos.length,'Movimento duplicado.');const estornos=new Set();
 for(const m of movimentos.filter(m=>m.origem==='estorno'||m.origem==='receber'&&m.tipo==='estorno')){
  const alvo=mapa.get(m.estornoDe),f=fonteReceber.get(m.id),original=fonteReceber.get(m.estornoDe);
  exigir(alvo&&(m.origem==='receber'?alvo.origem==='receber'&&alvo.tipo==='entrada'&&f&&original&&f.tipoFonte===original.tipoFonte:['manual','ajuste','transferencia'].includes(alvo.origem))&&!estornos.has(alvo.id)&&alvo.data<=m.data&&alvo.entradas.length===m.entradas.length&&m.entradas.every(e=>alvo.entradas.some(x=>x.contaId===e.contaId&&(f?.repasse?x.centavos>0&&e.centavos<0:x.centavos===-e.centavos))),'Estorno CEM inconsistente.');estornos.add(alvo.id);
 }
 const base={contas,movimentos,hoje,sequencia:1};exigir(contas.every(c=>Number.isSafeInteger(saldoConta(base,c.id)))&&Number.isSafeInteger(contas.reduce((s,c)=>s+saldoConta(base,c.id),0)),'Saldo excede limite seguro.');return base;
}
async function consultar(tx,t,hoje,cad,mutacao=false){const cap=await tx.listarRazaoCem(t,'financeiroPagarMovimentos',LIMITE_CEM+1),manual=await tx.listarRazaoCem(t,'financeiroCemMovimentos',LIMITE_CEM+1);exigir(cap.length+manual.length+(mutacao?1:0)<=LIMITE_CEM,'Histórico excede o limite do laboratório. Consulta bloqueada para não apresentar saldo parcial.',503);return montarRazao(projetarContas(cad,t),cap,manual,t,hoje);}
export async function operarCem(tx,ident,p,{uidResponsavel,agora=new Date(),admissaoDireta=false}={}){
 p=validarCem(p);const t=p.estabelecimentoId,b=`estabelecimentos/${t}`;
 exigir(id(ident?.uid)&&typeof ident.email==='string'&&/^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(ident.email)&&ident.email===ident.email.toLowerCase(),'Acesso negado.',403);
 const cadPath=`${b}/financeiroCadastros/contas`,controlePath=`${b}/financeiroCemControle/atual`;
 const [v,e,plano,c,infra,cad,controle,controleCap]=await tx.ler([`acessosWeb/${ident.uid}`,b,`planosWeb/${t}`,`convitesWeb/${ident.email}`,'infraestrutura/pedidosContingencia',cadPath,controlePath,`${b}/financeiroPagarControle/atual`]);
 const dono=ident.uid===uidResponsavel&&v?.gestaoWeb!==true&&v?.revogado!==true&&avaliarPermissaoPedido({autenticacao:ident,vinculo:v,estabelecimento:e,plano},t,'consultar').permitido;
 const col=v?.uid===ident.uid&&v?.email===ident.email&&v?.estabelecimentoId===t&&v?.revogado!==true&&e?.situacao==='ativo'&&['essencial','plus','pro'].includes(e.plano)&&plano?.estabelecimentoId===t&&plano?.plano===e.plano;
 const perms=permissoesDoVinculo(v,c),tem=a=>admissaoDireta||dono||col&&permissaoConcedida(perms,'financeiro.movimentacoes.'+a);
 if(admissaoDireta)exigir(e?.situacao==='ativo'&&plano?.estabelecimentoId===t&&plano.plano===e.plano&&['registrar','estornar'].includes(p.acao),'Registro admitido inconsistente.');
 exigir(tem('consultar'),'Acesso negado.',403);exigir(infra?.ativa===false||leituraContingenciaLocal(tx,infra,'contas-e-movimentacoes',p.acao),'Consulta e operações disponíveis somente no modo padrão.',409);
 const hoje=janelaFinanceira(plano.fusoHorario,agora).hoje;
 if(p.acao==='listar'){exigir(!tx.cemIndexado,'Consulta integral desativada. Utilize resumo e paginação.',400);return consultar(tx,t,hoje,cad);} // compatibilidade dos testes da fundação.
 if(p.acao==='resumo'||p.acao==='pagina'){
  exigir(tx.cemIndexado,'Índice financeiro indisponível.',503);const indice=await lerIndiceCem(tx,t,controleCap,controle),base=baseIndice(projetarContas(cad,t),hoje,indice,cad?.revisao??0);
  if(p.acao==='resumo')return base;
  exigir(p.versao===base.versao,'Os dados financeiros mudaram. Atualize a consulta.',409);
  return consultarPaginaIndice(tx,t,indice,base,p.filtros,p.pagina,p.modo);
 }
 exigir(tem(p.acao==='estornar'?'estornar':p.dados.tipo==='transferencia'?'transferir':p.dados.tipo==='ajuste'?'ajustar':'lancar'),'Acesso negado.',403);
 const path=`${b}/financeiroCemMovimentos/${p.operacaoId}`,[anterior]=await tx.ler([path]),intencao=canon(p);
 if(anterior){exigir(anterior.estabelecimentoId===t&&anterior.atorUid===ident.uid&&anterior.intencao===intencao,'Identificador de operação em uso.');return {id:anterior.movimento.id,repetida:true};}
 exigir(!controle||controle.esquema===1&&controle.estabelecimentoId===t&&Number.isSafeInteger(controle.revisao)&&controle.revisao>0,'Controle CEM inconsistente.');
 let base;
 if(tx.cemIndexado){
  const indice=await lerIndiceCem(tx,t,controleCap,controle);base=baseIndice(projetarContas(cad,t),hoje,indice,cad?.revisao??0);
  if(p.acao==='registrar'&&p.dados.tipo==='transferencia'&&p.dados.data<hoje){base.saldosNaData={data:p.dados.data,valores:{[p.dados.contaId]:await saldoIndiceNaData(tx,t,indice,base,p.dados.contaId,p.dados.data)}};}
  if(p.acao==='estornar'){
   exigir(p.movimentoId.startsWith('cem_'),'Movimentação não pode ser estornada aqui.',400);const [original]=await tx.ler([`${b}/financeiroCemMovimentos/${p.movimentoId.slice(4)}`]);
   exigir(original?.esquema===1&&original.estabelecimentoId===t&&original.movimento?.id===p.movimentoId&&id(original.atorUid),'Movimentação não pode ser estornada aqui.',400);base.movimentos=await marcarEstornados(tx,t,[original.movimento]);
  }
 }else{base=await consultar(tx,t,hoje,cad,true);exigir(base.movimentos.length<LIMITE_CEM,'Limite do laboratório atingido.',503);}
 let nova;
 try{nova=p.acao==='registrar'?registrarMovimentacao(base,p.dados):estornarMovimentacao(base,p.movimentoId,p.motivo);}catch(err){throw new FalhaPedido(400,err.message,'cem_validacao');}
 const movimento={...nova.movimentos.at(-1),id:'cem_'+p.operacaoId,registradoPor:ident.uid};
 if(!tx.cemIndexado)exigir(nova.contas.every(c=>Number.isSafeInteger(saldoConta(nova,c.id)))&&Number.isSafeInteger(nova.contas.reduce((s,c)=>s+saldoConta(nova,c.id),0)),'Saldo excede limite seguro.');
 const ids=new Set(movimento.entradas.map(e=>e.contaId));const registros=cad.registros.map(r=>ids.has(r.id)?{...r,jaUtilizado:true}:r);
 const writes=[{path,dados:{esquema:1,estabelecimentoId:t,atorUid:ident.uid,intencao,movimento}},{path:controlePath,dados:{esquema:1,estabelecimentoId:t,revisao:(controle?.revisao??0)+1}}];
 if(registros.some((r,i)=>r.jaUtilizado!==cad.registros[i].jaUtilizado))writes.push({path:cadPath,dados:{...cad,revisao:cad.revisao+1,registros}});
 await tx.gravarCem(t,writes,hoje);return {id:movimento.id,repetida:false};
}
