/** Etapa 2: núcleo transacional. A rota permanece OFF até homologação integral. */
import {FalhaPedido} from './operacao.mjs';
import {avaliarPermissaoPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {permissoesDoVinculo,permissaoConcedida} from '../../../../apps/web/src/modules/usuarios/permissoes.model.mjs';
import {vazioCadastros,marcarUtilizacao} from '../../../../apps/web/src/modules/financeiro/cadastros.model.mjs';
import {criarObrigacoes,liquidar,editarObrigacao,cancelarObrigacao,reverterPagamento,mesSomado,saldo,pago,baixado} from '../../../../apps/web/src/modules/financeiro/contas-pagar.model.mjs';
import {janelaFinanceira,dataValida,somarDias} from '../../../../apps/web/src/modules/financeiro/periodo.model.mjs';
export const ROTA_PAGAR='/v2/financeiro/contas-a-pagar';
const ID=/^[A-Za-z0-9_-]{1,100}$/;
const id=x=>typeof x==='string'&&ID.test(x);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,obrig,opcional=[])=>obj(x)&&obrig.every(k=>Object.hasOwn(x,k))&&Object.keys(x).every(k=>obrig.includes(k)||opcional.includes(k));
const falha=(status,m)=>new FalhaPedido(status,m,'contas_pagar');
const exigir=(ok,m,status=409)=>{if(!ok)throw falha(status,m);};
const canon=x=>Array.isArray(x)?`[${x.map(canon).join(',')}]`:obj(x)?`{${Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')}}`:JSON.stringify(x);
const rev=x=>Number.isSafeInteger(x)&&x>=1&&x<Number.MAX_SAFE_INTEGER;
const inteiro=x=>Number.isSafeInteger(x)&&x>=1&&x<=999999999;
const texto=(x,max)=>typeof x==='string'&&x.length<=max;
const motivo=x=>texto(x,300)&&x.trim().length>=3;
const numero=x=>Number.isSafeInteger(x)&&x>=1&&x<=120000;
const secaoId=x=>typeof x==='string'&&/^(fornecedores|pessoas):[A-Za-z0-9_-]{1,100}$/.test(x);
const camposBaixa=['data','principal','juros','multa','desconto','conta','metodo','confirmado'];
const validarBaixa=b=>keys(b,camposBaixa)&&id(b.conta)&&dataValida(b.data)&&inteiro(b.principal)&&['juros','multa','desconto'].every(k=>Number.isSafeInteger(b[k])&&b[k]>=0&&b[k]<=999999999)&&['Dinheiro','Pix','Débito','Boleto','Transferência','Outro'].includes(b.metodo)&&b.confirmado===true;
const validarEntrada=d=>keys(d,['tipo','descricao','beneficiario','categoria','data','vencimento','valor','itens','repeticao'],['subcategoria','desconto','parcelas','variavel','fim','documento','documentoCompra','observacoes'])&&['compra','despesa'].includes(d.tipo)&&texto(d.descricao,120)&&secaoId(d.beneficiario)&&id(d.categoria)&&(!d.subcategoria||id(d.subcategoria))&&dataValida(d.data)&&dataValida(d.vencimento)&&Number.isSafeInteger(d.valor)&&d.valor>=0&&d.valor<=999999999&&Array.isArray(d.itens)&&d.itens.length<=50&&d.itens.every(i=>keys(i,['nome','quantidade','unitario'],['unidade','totalInformado']))&&['unica','parcelada','mensal'].includes(d.repeticao)&&(d.desconto===undefined||Number.isSafeInteger(d.desconto)&&d.desconto>=0&&d.desconto<=999999999)&&(d.parcelas===undefined||Number.isInteger(d.parcelas))&&(d.variavel===undefined||typeof d.variavel==='boolean')&&(d.fim===undefined||d.fim===''||dataValida(d.fim))&&(d.documento===undefined||texto(d.documento,80))&&(d.observacoes===undefined||texto(d.observacoes,300))&&(d.documentoCompra===undefined||keys(d.documentoCompra,['tipo','numero','serie','chave','emissao','origem']));
const MUTACOES={criar:'',baixar:'baixar',editar:'editar',cancelar:'cancelar',reverter:'reverter',gerar:'editar',previsao:'editar',encerrar:'cancelar'};
export function validarContasPagar(p){
 const inval=()=>{throw falha(400,'Solicitação de contas a pagar inválida.');};
 if(!obj(p)||!id(p.estabelecimentoId)||typeof p.acao!=='string')inval();
 if(p.acao==='listar'){
  if(!keys(p,['estabelecimentoId','acao'],['escopo','seVersao','continuacao'])||p.seVersao!==undefined&&!texto(p.seVersao,400))inval();
  const e=p.escopo;if(e!==undefined&&!(keys(e,['tipo'])&&['geral','cadastros'].includes(e.tipo)||keys(e,['tipo','id'])&&(e.tipo==='serie'&&id(e.id)||e.tipo==='beneficiario'&&secaoId(e.id))))inval();
  const c=p.continuacao;if(c!==undefined&&(!keys(c,['origem','numero','versao'],['delta'])||!id(c.origem)||!(c.numero===0||numero(c.numero))||!texto(c.versao,400)||c.delta!==undefined&&!id(c.delta)||p.seVersao!==undefined||e?.tipo==='cadastros'))inval();return p;
 }
 if(p.acao==='situacao-operacao'){
  if(!keys(p,['estabelecimentoId','acao','solicitacao'])||!obj(p.solicitacao)||Object.hasOwn(p.solicitacao,'estabelecimentoId')||!Object.hasOwn(MUTACOES,p.solicitacao.acao))inval();
  validarContasPagar({...p.solicitacao,estabelecimentoId:p.estabelecimentoId});return p;
 }
 if(!id(p.origem))inval();
 const comum=['estabelecimentoId','origem','acao'];
 if(p.acao==='consultar'){if(!keys(p,comum,['numero'])||(p.numero!==undefined&&!numero(p.numero)))inval();return p;}
 if(!Object.hasOwn(MUTACOES,p.acao)||!id(p.operacaoId))inval();
 const m=[...comum,'operacaoId'];
 if(p.acao==='criar'){if(!keys(p,[...m,'entrada'],['baixa'])||!validarEntrada(p.entrada)||(p.baixa!==undefined&&!validarBaixa(p.baixa)))inval();return p;}
 if(!rev(p.revisao)&&p.revisao!==0)inval();m.push('revisao');
 if(['gerar','previsao','encerrar'].includes(p.acao)){
  const campo={gerar:'ate',previsao:'valor',encerrar:'motivo'}[p.acao];if(!rev(p.revisao)||!keys(p,[...m,campo])||(p.acao==='gerar'?!dataValida(p.ate):p.acao==='previsao'?!inteiro(p.valor):!motivo(p.motivo)))inval();return p;
 }
 if(!numero(p.numero))inval();m.push('numero');
 const campos={baixar:['baixa'],editar:['dados'],cancelar:['motivo'],reverter:['motivo','pagamentoId']}[p.acao];
 if(!keys(p,[...m,...campos],p.revisao===0?['revisaoOrigem']:[])||p.revisao===0&&!rev(p.revisaoOrigem))inval();
 if(p.acao==='baixar'&&!validarBaixa(p.baixa)||p.acao==='editar'&&(!keys(p.dados,['descricao','vencimento','valor'])||!texto(p.dados.descricao,120)||!dataValida(p.dados.vencimento)||!inteiro(p.dados.valor))||['cancelar','reverter'].includes(p.acao)&&!motivo(p.motivo)||p.acao==='reverter'&&!id(p.pagamentoId))inval();return p;
}
const secs=['fornecedores','pessoas','categorias','contas'];
async function lerCadastros(tx,b,t){
 const paths=secs.map(s=>`${b}/financeiroCadastros/${s}`),docs=await tx.ler(paths),base=vazioCadastros();
 for(let i=0;i<secs.length;i++){const s=secs[i],d=docs[i];if(d){exigir(d.estabelecimentoId===t&&d.secao===s&&d.esquema===1&&rev(d.revisao)&&Array.isArray(d.registros)&&d.registros.length<=200&&d.registros.every(r=>id(r.id)&&typeof r.jaUtilizado==='boolean')&&new Set(d.registros.map(r=>r.id)).size===d.registros.length,'Base de cadastros inconsistente.');base[s]=d.registros;}}
 return {base,paths,docs};
}
function vincular(c,refs,t,writes){const nova=marcarUtilizacao(c.base,refs);for(let i=0;i<secs.length;i++){const s=secs[i];if(nova[s]===c.base[s])continue;const d=c.docs[i];exigir(d&&rev(d.revisao),'Cadastro indisponível.');const doc={...d,revisao:d.revisao+1,registros:nova[s]};exigir(new TextEncoder().encode(JSON.stringify(doc.registros)).length<=500000,'Limite da seção de cadastro atingido.');writes.push({path:c.paths[i],dados:doc});}}
// A origem é única. Itens e dados fiscais ficam nela; cada obrigação guarda apenas dados próprios.
function separar(x){const {itens,documentoCompra,documento,observacoes,desconto,...r}=x;return r;}
function juntar(o,x){return {...x,itens:o.itens,documento:o.documento,observacoes:o.observacoes,desconto:o.desconto,...(o.documentoCompra?{documentoCompra:o.documentoCompra}:{}),...(o.encerrada?{serieEncerrada:o.encerrada}:{})};}
function resumo(x){return {valor:x.valor,saldo:saldo(x),principal:baixado(x),pago:pago(x)};}
function registro(t,x,revisao){return {esquema:1,estabelecimentoId:t,revisao,registro:separar(x),...resumo(x)};}
function dataMensal(o,n){return mesSomado(o.primeiroVencimento,n-1);}
function prevista(o,n){const x={...o.modelo,id:`${o.id}-${n}`,numero:n,quantidade:n,vencimento:dataMensal(o,n),valor:o.valorAtual,pagamentos:[],cancelamento:null,previsto:o.modelo.variavel};if(x.previsto)x.valorPrevisto=x.valor;return juntar(o,x);}
// Não criamos doze meses fictícios. A primeira ocorrência é registrada na criação;
// demais somente quando vencem, em lotes de até três. Não há cron nem polling.
export async function operarContasPagar(tx,identidade,entrada,{uidResponsavel,agora=new Date(),admissaoDireta=false}={}){
 const p=validarContasPagar(entrada),t=p.estabelecimentoId,b=`estabelecimentos/${t}`;
 exigir(id(identidade?.uid)&&typeof identidade.email==='string'&&identidade.email.length<=254&&/^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(identidade.email)&&identidade.email===identidade.email.toLowerCase(),'Acesso negado.',403);
 const [v,e,plano,c,infra]=await tx.ler([`acessosWeb/${identidade.uid}`,b,`planosWeb/${t}`,`convitesWeb/${identidade.email}`,'infraestrutura/pedidosContingencia']);
 const dono=identidade.uid===uidResponsavel&&v?.gestaoWeb!==true&&v?.revogado!==true&&avaliarPermissaoPedido({autenticacao:identidade,vinculo:v,estabelecimento:e,plano},t,'consultar').permitido;
 const col=v?.uid===identidade.uid&&v?.email===identidade.email&&v?.estabelecimentoId===t&&v?.revogado!==true&&e?.situacao==='ativo'&&['essencial','plus','pro'].includes(e.plano)&&plano?.estabelecimentoId===t&&plano?.plano===e.plano;
 const perms=permissoesDoVinculo(v,c),tem=a=>admissaoDireta||dono||col&&permissaoConcedida(perms,`financeiro.pagar.${a}`);
 if(admissaoDireta)exigir(e?.situacao==='ativo'&&plano?.estabelecimentoId===t&&plano.plano===e.plano&&['criar','baixar','editar','cancelar','reverter','gerar','previsao','encerrar'].includes(p.acao),'Registro admitido inconsistente.');
 exigir(tem('consultar'),'Acesso negado.',403);
 const permissao=p.acao==='criar'?(p.entrada.tipo==='compra'?'compras':'despesas'):MUTACOES[p.acao];
 if(!['consultar','listar','situacao-operacao'].includes(p.acao))exigir(tem(permissao)&&(!p.baixa||tem('baixar')),'Acesso negado.',403);
 let hoje;try{exigir(typeof plano?.fusoHorario==='string','Fuso do estabelecimento indisponível.');hoje=janelaFinanceira(plano.fusoHorario,agora).hoje;}catch{throw falha(409,'Fuso do estabelecimento indisponível.');}
 if(p.acao==='listar')return listarOperacional(tx,b,t,hoje,infra?.ativa===false,p);
 if(p.acao==='situacao-operacao'){
  const original={...p.solicitacao,estabelecimentoId:t};
  const [evento]=await tx.ler([`${b}/financeiroPagarAuditoria/${original.operacaoId}`]);
  if(!evento)return {registrada:false};
  exigir(evento.estabelecimentoId===t&&evento.atorUid===identidade.uid&&evento.origem===original.origem,'Acesso negado.',403);
  exigir(evento.intencao===canon(original),'Identificador de operação em uso.');
  return {registrada:true,resultado:evento.resultado};
 }
 const op=`${b}/financeiroPagarOrigens/${p.origem}`,oc=n=>`${b}/financeiroPagarObrigacoes/${p.origem}-${n}`,ev=`${b}/financeiroPagarAuditoria/${p.operacaoId}`,mov=`${b}/financeiroPagarMovimentos/${p.operacaoId}`;
 const [o]=await tx.ler([op]);
 if(o)exigir(o.esquema===1&&o.estabelecimentoId===t&&o.id===p.origem&&rev(o.revisao)&&numero(o.materializadas),'Origem inconsistente.');
 if(p.acao==='consultar'){
  exigir(o,'Lançamento não encontrado.',404);const {consultaSnapshot:_,...origem}=o;
  if(p.numero===undefined)return {origem,hoje};
  const [d]=await tx.ler([oc(p.numero)]);
  if(d){validarDoc(d,t,o,p.numero);exigir(p.numero<=o.materializadas&&Array.isArray(d.registro.pagamentos),'Obrigação inconsistente.');return {origem,obrigacao:juntar(o,d.registro),revisao:d.revisao,hoje,padrao:infra?.ativa===false};}
  exigir(o.modelo.repeticao==='mensal'&&!o.encerrada&&p.numero>o.materializadas&&dataMensal(o,p.numero)<=horizonte(hoje)&&(!o.fim||dataMensal(o,p.numero)<=o.fim),'Obrigação não encontrada.',404);
  return {origem,obrigacao:prevista(o,p.numero),revisao:0,hoje,padrao:infra?.ativa===false};
 }
 exigir(infra?.ativa===false,'Operações disponíveis somente no modo padrão.');
 const [evento]=await tx.ler([ev]);const intencao=canon(p);
 if(evento){exigir(evento.estabelecimentoId===t&&evento.atorUid===identidade.uid&&evento.intencao===intencao,'Identificador de operação em uso.');return {...evento.resultado,repetida:true};}
 const controlePath=`${b}/financeiroPagarControle/atual`;
 const [controle]=await tx.ler([controlePath]);
 validarControle(controle,t);
 const writes=[];let resultado,anterior=null,posterior=null;
 try{
 if(p.acao==='criar'){
  exigir(!o,'Lançamento já registrado.');exigir(p.entrada.tipo==='compra'||(!p.entrada.itens.length&&!p.entrada.desconto&&!p.entrada.documentoCompra),'Dados de compra não são válidos em despesa.');exigir(p.entrada.repeticao==='mensal'||!p.entrada.fim,'Término válido somente para recorrência mensal.');const c=await lerCadastros(tx,b,t);let novos=criarObrigacoes([],c.base,p.entrada,p.origem,hoje);
  if(p.entrada.repeticao==='mensal')novos=novos.slice(0,1).map(x=>({...x,quantidade:1}));
  const primeira=novos[0];const [secao,idBenef]=primeira.beneficiario.split(':');const refs=[{secao,id:idBenef},{secao:'categorias',id:primeira.categoria},...(primeira.subcategoria?[{secao:'categorias',id:primeira.subcategoria}]:[])];
  if(p.baixa){novos=liquidar(novos,c.base,primeira.id,{...p.baixa,id:p.operacaoId},hoje);refs.push({secao:'contas',id:p.baixa.conta});}
  vincular(c,refs,t,writes);
  const chave=primeira.documentoCompra?.chave;if(chave){const path=`${b}/financeiroPagarNfe/${chave}`;const [existente]=await tx.ler([path]);exigir(!existente,'Chave NF-e já registrada.');writes.push({path,dados:{estabelecimentoId:t,origem:p.origem}});}
  const {itens,documento,documentoCompra,observacoes,desconto}=primeira;
  const nova={esquema:1,estabelecimentoId:t,id:p.origem,revisao:1,modelo:separar(primeira),itens,documento,observacoes,desconto,...(documentoCompra?{documentoCompra}:{}),primeiroVencimento:primeira.vencimento,fim:p.entrada.fim||'',materializadas:novos.length,valorAtual:primeira.totalOrigem,encerrada:null};
  writes.push({path:op,dados:nova});const paths=novos.map(x=>oc(x.numero));for(let i=0;i<paths.length;i+=40){const ds=await tx.ler(paths.slice(i,i+40));exigir(ds.every(x=>x===null),'Obrigação duplicada.');}
  for(const x of novos)writes.push({path:oc(x.numero),dados:registro(t,x,1)});
  if(p.baixa){const q=novos[0].pagamentos[0];await criarMovimento(tx,writes,mov,t,p,novos[0],q,false,hoje);}
  resultado={origem:p.origem,revisao:1,materializadas:novos.length};posterior={origem:nova,obrigacoes:novos.map(x=>({id:x.id,...resumo(x)}))};
 }else{
  exigir(o,'Lançamento não encontrado.',404);
  if(['gerar','previsao','encerrar'].includes(p.acao)){
   exigir(o.revisao===p.revisao&&o.modelo.repeticao==='mensal'&&!o.encerrada,'Recorrência alterada ou encerrada.');
   // Somente a primeira ocorrência pode ter sido registrada antes do vencimento.
   // As demais já são devidas; alterações futuras nunca reescrevem o passado.
   let nova={...o,revisao:o.revisao+1};anterior={revisao:o.revisao,valorAtual:o.valorAtual,materializadas:o.materializadas,encerrada:o.encerrada};
   if(p.acao==='gerar'){
    exigir(p.ate<=hoje,'Geração somente até a data atual.');const novos=[];
    for(let n=o.materializadas+1;n<=o.materializadas+3;n++){const data=dataMensal(o,n);if(data>p.ate||o.fim&&data>o.fim)break;novos.push(prevista(o,n));}
    if(!novos.length)return {origem:o.id,revisao:o.revisao,materializadas:o.materializadas,geradas:0};
    const ds=await tx.ler(novos.map(x=>oc(x.numero)));exigir(ds.every(x=>x===null),'Ocorrência já materializada.');for(const x of novos)writes.push({path:oc(x.numero),dados:registro(t,x,1)});nova.materializadas+=novos.length;
   }else{
    // Consolidar o passado antes de mudar a regra futura. Lote limitado;
    // não descartar obrigações vencidas ao encerrar a série.
    const novas=[];for(let n=o.materializadas+1;n<=120000;n++){const data=dataMensal(o,n);if(data>hoje||o.fim&&data>o.fim)break;exigir(novas.length<60,'Histórico pendente muito extenso. Regularize a série antes de alterar.');novas.push(prevista(o,n));}
    for(let i=0;i<novas.length;i+=40){const lote=novas.slice(i,i+40);const ds=await tx.ler(lote.map(x=>oc(x.numero)));exigir(ds.every(x=>x===null),'Ocorrência já materializada.');for(const x of lote)writes.push({path:oc(x.numero),dados:registro(t,x,1)});}
    nova.materializadas+=novas.length;
    if(p.acao==='previsao'){exigir(o.modelo.variavel,'Somente recorrência variável admite previsão.');nova.valorAtual=p.valor;}
    else nova.encerrada={data:hoje,motivo:p.motivo.trim()};
    // Só as últimas ocorrências podem estar no futuro: a materialização virtual
    // é limitada a um mês à frente; uma obrigação editada pode ter vencimento
    // deslocado, portanto consultar a projeção completa ou um histórico canônico limitado.
    const proj=lerProjecao(o,t),futura=(x,historico)=>x.previsto&&!x.cancelamento&&!historico&&x.vencimento>hoje;
    exigir(proj||o.materializadas<=1200,'Série extensa: regularização necessária antes de alterar a recorrência.',503);
    const candidatas=proj?proj.filter(d=>futura(d.registro,d.historico)).map(d=>d.registro.numero):Array.from({length:o.materializadas},(_,i)=>i+1);
    for(let i=0;i<candidatas.length;i+=40){const ns=candidatas.slice(i,i+40);const ds=await tx.ler(ns.map(oc));for(let j=0;j<ns.length;j++){const d=ds[j];validarDoc(d,t,o,ns[j]);const x=juntar(o,d.registro);if(futura(x,x.pagamentos.length)){const y=p.acao==='previsao'?{...x,valor:p.valor,valorPrevisto:p.valor}:cancelarObrigacao([x],x.id,p.motivo,hoje)[0];writes.push({path:oc(ns[j]),dados:registro(t,y,d.revisao+1)});}}}
    exigir(writes.length<=68,'Alteração excede limite transacional da homologação.',503);
   }
   writes.push({path:op,dados:nova});resultado={origem:o.id,revisao:nova.revisao,materializadas:nova.materializadas};posterior={revisao:nova.revisao,valorAtual:nova.valorAtual,materializadas:nova.materializadas,encerrada:nova.encerrada};
  }else{
   const path=oc(p.numero);let [d]=await tx.ler([path]);
   if(p.revisao===0){
    exigir(!d&&o.modelo.repeticao==='mensal'&&!o.encerrada&&o.revisao===p.revisaoOrigem&&p.numero>o.materializadas&&p.numero-o.materializadas<=60&&dataMensal(o,p.numero)<=horizonte(hoje)&&(!o.fim||dataMensal(o,p.numero)<=o.fim),'Projeção alterada ou indisponível. Atualize a consulta.');
    const anteriores=Array.from({length:p.numero-o.materializadas-1},(_,i)=>prevista(o,o.materializadas+i+1));
    for(let i=0;i<anteriores.length;i+=40){const lote=anteriores.slice(i,i+40);const ds=await tx.ler(lote.map(x=>oc(x.numero)));exigir(ds.every(x=>x===null),'Projeção alterada. Atualize a consulta.');for(const x of lote)writes.push({path:oc(x.numero),dados:registro(t,x,1)});}
    d=registro(t,prevista(o,p.numero),0);writes.push({path:op,dados:{...o,revisao:o.revisao+1,materializadas:p.numero}});
   }else{exigir(d&&d.estabelecimentoId===t&&d.registro?.origem===o.id&&d.registro.numero===p.numero&&rev(d.revisao)&&d.revisao===p.revisao,'Obrigação alterada. Atualize a consulta.');}
   const x=juntar(o,d.registro);let y;anterior={id:x.id,...resumo(x),revisao:d.revisao,descricao:x.descricao,vencimento:x.vencimento,previsto:x.previsto};
   if(p.acao==='baixar'){
    // Limite defensivo do documento; não descartar histórico.
    exigir(x.pagamentos.length<100,'Limite de baixas desta obrigação atingido.');const c=await lerCadastros(tx,b,t);y=liquidar([x],c.base,x.id,{...p.baixa,id:p.operacaoId},hoje)[0];vincular(c,[{secao:'contas',id:p.baixa.conta}],t,writes);await criarMovimento(tx,writes,mov,t,p,y,y.pagamentos.at(-1),false,hoje);
   }else if(p.acao==='editar'){
    if(x.previsto)exigir(p.dados.descricao===x.descricao&&p.dados.vencimento===x.vencimento,'Confirme somente o valor previsto.');y=editarObrigacao([x],x.id,p.dados,hoje)[0];
   }else if(p.acao==='cancelar')y=cancelarObrigacao([x],x.id,p.motivo,hoje)[0];
   else {y=reverterPagamento([x],x.id,p.pagamentoId,p.motivo,hoje)[0];await criarMovimento(tx,writes,mov,t,p,y,y.pagamentos.find(q=>q.id===p.pagamentoId),true,hoje);}
   writes.push({path,dados:registro(t,y,d.revisao+1)});resultado={origem:o.id,numero:p.numero,revisao:d.revisao+1};posterior={id:y.id,...resumo(y),revisao:d.revisao+1,alteracao:p.acao==='editar'?{descricao:y.descricao,vencimento:y.vencimento,previsto:y.previsto}:null};
  }
 }
 }catch(err){if(err instanceof FalhaPedido)throw err;throw falha(409,err instanceof Error?err.message:'Operação inválida.');}
 atualizarProjecao(o,op,oc,writes,t,admissaoDireta);
 writes.push({path:ev,dados:{esquema:1,estabelecimentoId:t,atorUid:identidade.uid,acao:p.acao,origem:p.origem,intencao,anterior,posterior,resultado,data:hoje}});
 writes.push({path:controlePath,dados:{esquema:1,estabelecimentoId:t,revisao:(controle?.revisao??0)+1,ultimaOperacao:p.operacaoId,ultimaOrigem:p.origem,operacaoAnterior:controle?.ultimaOperacao??''}});
 await tx.gravarContasPagar(t,writes,hoje);return {...resultado,repetida:false};
}
// A projeção de leitura é derivada das obrigações canônicas no MESMO commit.
// Não é usada para calcular ou autorizar baixas. Uma string JSON evita um índice
// de Firestore por cada campo de cada parcela. Se ficar grande, volta à leitura
// canônica paginada; nunca bloqueia um pagamento por causa da projeção.
const LIM_PROJECAO=128000,LIM_LINHAS_PROJECAO=360;
const bytes=x=>new TextEncoder().encode(typeof x==='string'?x:JSON.stringify(x)).length;
function compactarDoc(d){
 const {pagamentos,...r}=d.registro;
 exigir(Array.isArray(pagamentos)&&!Object.hasOwn(r,'resumoConsulta')&&d.valor===r.valor&&d.saldo===saldo(d.registro)&&d.principal===baixado(d.registro)&&d.pago===pago(d.registro),'Obrigação financeira inconsistente.');
 return {...d,registro:r,historico:pagamentos.length};
}
function compactarLinha(o,d){
 const x=juntar(o,d.registro),{itens,observacoes,pagamentos,...r}=x;
 return {...r,itens:[],observacoes:'',pagamentos:[],resumoConsulta:{principal:d.principal,pago:d.pago,historico:d.historico}};
}
function lerProjecao(o,t){
 if(typeof o.consultaSnapshot!=='string')return null;
 let ds;try{ds=JSON.parse(o.consultaSnapshot);}catch{throw falha(409,'Projeção financeira inválida.');}
 exigir(Array.isArray(ds)&&ds.length===o.materializadas&&ds.length<=LIM_LINHAS_PROJECAO,'Projeção financeira incompleta.');
 for(let i=0;i<ds.length;i++){validarDoc(ds[i],t,o,i+1);const d=ds[i],r=d.registro;exigir(!Object.hasOwn(r,'pagamentos')&&!Object.hasOwn(r,'resumoConsulta')&&Number.isSafeInteger(d.valor)&&d.valor===r.valor&&d.valor>0&&Number.isSafeInteger(d.principal)&&d.principal>=0&&d.principal<=d.valor&&Number.isSafeInteger(d.pago)&&d.pago>=0&&Number.isSafeInteger(d.historico)&&d.historico>=0&&d.historico<=100&&(d.historico>0||d.principal===0&&d.pago===0)&&(!r.cancelamento||d.principal===0)&&d.saldo===(r.cancelamento?0:d.valor-d.principal),'Projeção financeira inconsistente.');}
 return ds;
}
function atualizarProjecao(o,op,oc,writes,t,admissaoDireta=false){
 const wOrigem=writes.find(w=>w.path===op),nova=wOrigem?.dados??o;
 if(!nova)return;
 const prefix=oc(1).slice(0,-1),alteradas=writes.filter(w=>w.path.startsWith(prefix)&&w.dados.registro?.origem===nova.id);
 if(!alteradas.length)return;
 // Documentos antigos ou excepcionalmente longos continuam consultáveis sem migração.
 const ds=o?lerProjecao(o,t):[];
 if(ds===null){if(admissaoDireta&&!wOrigem&&o.modelo.repeticao==='mensal')writes.push({path:op,dados:{...o,revisao:o.revisao+1}});return;}
 let snap=null;
 if(nova.materializadas<=LIM_LINHAS_PROJECAO){
  const copia=ds.slice();for(const w of alteradas)copia[w.dados.registro.numero-1]=compactarDoc(w.dados);
  exigir(copia.length===nova.materializadas,'Projeção financeira incompleta.');for(let i=0;i<copia.length;i++)validarDoc(copia[i],t,nova,i+1);
  const json=JSON.stringify(copia);if(bytes(json)<=LIM_PROJECAO)snap=json;
 }
 if(wOrigem)wOrigem.dados={...nova,consultaSnapshot:snap};
 else writes.push({path:op,dados:{...nova,revisao:nova.revisao+1,consultaSnapshot:snap}});
}
// Limites POR página de transporte, não por estabelecimento. Cursor de documento
// e número de ocorrência; cada página revalida autorização, dia e revisão.
export const PAGINA_CAP_ORIGENS=16,PAGINA_CAP_OBRIGACOES=80;
const LIM_PAGINA_BYTES=1400000;
const horizonte=hoje=>mesSomado(hoje,1);
function validarControle(c,t){if(c!==null)exigir(c?.esquema===1&&c.estabelecimentoId===t&&rev(c.revisao)&&id(c.ultimaOperacao),'Controle financeiro inconsistente.');}
function validarOrigem(o,t){exigir(o?.esquema===1&&o.estabelecimentoId===t&&id(o.id)&&rev(o.revisao)&&numero(o.materializadas),'Origem inconsistente.');}
function validarDoc(d,t,o,n){exigir(d?.esquema===1&&d.estabelecimentoId===t&&d.registro?.origem===o.id&&d.registro.numero===n&&d.registro.id===`${o.id}-${n}`&&rev(d.revisao),'Obrigação inconsistente.');}
async function listarOperacional(tx,b,t,hoje,padrao,p){
 const escopo=p.escopo??{tipo:'geral'},cursor=p.continuacao;
 const [controle]=await tx.ler([`${b}/financeiroPagarControle/atual`]);validarControle(controle,t);
 const c=await lerCadastros(tx,b,t);
 const versao=JSON.stringify([controle?.revisao??0,controle?.ultimaOperacao??'',hoje,padrao,escopo.tipo,escopo.id??'',...c.docs.map(d=>d?.revisao??0)]);
 if(cursor&&cursor.versao!==versao)throw new FalhaPedido(409,'Dados financeiros alterados durante a consulta. Atualize.','consulta_alterada');
 if(!cursor&&versao===p.seVersao)return {inalterado:true,versao};
 let delta=cursor?.delta??null;
 if(delta)exigir(escopo.tipo==='geral'&&controle?.ultimaOrigem===delta&&cursor.origem===delta,'Cursor de atualização inválido.',400);
 if(!cursor&&escopo.tipo==='geral'&&controle&&id(controle.ultimaOrigem)&&id(controle.operacaoAnterior)&&p.seVersao){
  let v;try{v=JSON.parse(p.seVersao);}catch{/* consulta completa */}
  if(Array.isArray(v)&&v.length===10&&v[0]===controle.revisao-1&&v[1]===controle.operacaoAnterior&&v[2]===hoje&&v[3]===padrao&&v[4]==='geral'&&v[5]==='')delta=controle.ultimaOrigem;
 }
 const efetivo=delta?{tipo:'serie',id:delta}:escopo;
 const filtro=efetivo.tipo==='beneficiario'?{beneficiario:efetivo.id}:undefined;
 const registros=[],revisoes=Object.create(null),series=Object.create(null);let tamanho=0,continuacao=null;
 const marcar=(origem,n)=>({origem,numero:n,versao,...(delta?{delta}:{})});
 const obter=async id=>{const [o]=await tx.ler([`${b}/financeiroPagarOrigens/${id}`]);if(o){validarOrigem(o,t);exigir(o.id===id,'Origem inconsistente.');}return o;};
 let origens=[],maisOrigens=false;
 if(efetivo.tipo==='serie'){
  exigir(!cursor||cursor.origem===efetivo.id&&cursor.numero>0,'Cursor de série inválido.',400);
  const o=await obter(efetivo.id);if(o)origens=[o];else if(delta||cursor)exigir(false,'Origem não encontrada.');
 }else if(efetivo.tipo==='geral'||efetivo.tipo==='beneficiario'){
  const retomada=cursor?.numero?await obter(cursor.origem):null;
  if(cursor?.numero)exigir(retomada,'Origem do cursor indisponível.');
  const limite=PAGINA_CAP_ORIGENS-(retomada?1:0);
  const ls=await tx.listarContasPagar(t,'financeiroPagarOrigens',limite+1,filtro,cursor?.origem);
  maisOrigens=ls.length>limite;origens=[...(retomada?[retomada]:[]),...ls.slice(0,limite)];
 }
 const adicionar=(o,x,r)=>{
  exigir(!Object.hasOwn(revisoes,x.id),'Obrigação duplicada.');const custo=bytes(x);
  if(registros.length>=PAGINA_CAP_OBRIGACOES||(registros.length&&tamanho+custo>LIM_PAGINA_BYTES))return false;
  registros.push(x);revisoes[x.id]=r;series[o.id]=o.revisao;tamanho+=custo;return true;
 };
 let anterior=cursor?.origem??'';
 outer:for(const o of origens){
  validarOrigem(o,t);exigir(!filtro||o.modelo?.beneficiario===filtro.beneficiario,'Beneficiário inconsistente.');
  let n=cursor?.numero&&o.id===cursor.origem?cursor.numero+1:1;
  if(registros.length>=PAGINA_CAP_OBRIGACOES){continuacao=marcar(anterior,0);break;}
  const proj=lerProjecao(o,t);
  while(n<=o.materializadas){
   const count=Math.min(40,o.materializadas-n+1,PAGINA_CAP_OBRIGACOES-registros.length);
   if(count===0){continuacao=marcar(o.id,n-1);break outer;}
   const ds=proj?proj.slice(n-1,n-1+count):await tx.ler(Array.from({length:count},(_,j)=>`${b}/financeiroPagarObrigacoes/${o.id}-${n+j}`));
   for(const d of ds){validarDoc(d,t,o,n);if(!proj)exigir(Array.isArray(d.registro.pagamentos),'Obrigação inconsistente.');if(!adicionar(o,compactarLinha(o,proj?d:compactarDoc(d)),d.revisao)){continuacao=n===1?marcar(anterior,0):marcar(o.id,n-1);break outer;}n++;}
  }
  if(o.modelo.repeticao==='mensal'&&!o.encerrada)for(;n<=120000;n++){
   const data=dataMensal(o,n);if(data>horizonte(hoje)||o.fim&&data>o.fim)break;
   const x=prevista(o,n);if(!adicionar(o,compactarLinha(o,compactarDoc(registro(t,x,0))),0)){continuacao=n===1?marcar(anterior,0):marcar(o.id,n-1);break outer;}
  }
  anterior=o.id;
 }
 if(!continuacao&&maisOrigens)continuacao=marcar(anterior,0);
 if(continuacao)exigir(id(continuacao.origem)&&registros.length>0,'Página financeira não avançou.');
 const base=vazioCadastros();for(const sec of secs)base[sec]=c.base[sec].map(({id,nome,ativo,natureza,paiId,jaUtilizado})=>({id,nome,ativo,jaUtilizado,observacoes:'',...(natureza!==undefined?{natureza}:{}),...(paiId!==undefined?{paiId}:{})}));
 return {registros,revisoes,series,base,hoje,padrao,versao,...(delta?{delta}:{}),...(continuacao?{continuacao}:{})};
}
async function criarMovimento(tx,writes,path,t,p,x,q,reversao,hoje){const [existe]=await tx.ler([path]);exigir(!existe,'Movimento já registrado.');writes.push({path,dados:{esquema:1,estabelecimentoId:t,origem:x.origem,obrigacaoId:x.id,pagamentoId:q.id,contaId:q.conta,contaNome:q.contaNome,metodo:q.metodo,natureza:reversao?'reversao-saida':'saida',principalCentavos:q.principal,saidaCentavos:q.saida,jurosCentavos:q.juros,multaCentavos:q.multa,descontoCentavos:q.desconto,data:reversao?hoje:q.data,...(reversao?{motivo:p.motivo.trim()}:{}),categoriaId:x.categoria,subcategoriaId:x.subcategoria,beneficiario:x.beneficiario}});}
