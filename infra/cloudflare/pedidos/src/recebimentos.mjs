import {resolverPeriodo,periodoValido,cursorFinanceiroValido,PAGINA_FINANCEIRO} from '../../../../apps/web/src/modules/financeiro/periodo.model.mjs';
import {FalhaPedido} from './operacao.mjs';
import {avaliarPermissaoPedido,validarEstruturaPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {permissoesDoVinculo,permissaoConcedida} from '../../../../apps/web/src/modules/usuarios/permissoes.model.mjs';
import {ABAS_RECEBIMENTOS,planejarRecebimento,parcelasValidas,acumularMovimentoCaixa} from '../../../../apps/web/src/modules/financeiro/recebimentos.model.mjs';
import {normalizarResumoPedido} from '../../../../apps/web/src/modules/pedidos/pedidosFila.model.mjs';
import {projetarPedido3B} from '../../../../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
import {normalizarContadores3F} from '../../../../apps/web/src/modules/pedidos/contadoresFila.model.mjs';
import {destinosDemoValidos} from '../../../../apps/web/src/modules/financeiro/destinos-demo.model.mjs';
import {reservaPromovidaValida} from './reserva-promovida.mjs';
export const ROTA_RECEBIMENTOS='/v2/financeiro/recebimentos';
const ID=/^[A-Za-z0-9_-]{1,128}$/,PID=/^p_[a-f0-9]{48}$/;
const falha=(msg='Pagamento ou caixa alterado. Consulte novamente.')=>new FalhaPedido(409,msg,'financeiro_conflito');
const negar=()=>new FalhaPedido(403,'Operação financeira não autorizada.','financeiro_negado');
const canon=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?`[${v.map(canon).join(',')}]`:`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
export function validarRecebimentos(d,{pixDemo=false}={}){const invalida=()=>{throw new FalhaPedido(400,'Solicitação financeira inválida.','financeiro_entrada');};if(!d||typeof d!=='object'||Array.isArray(d)||typeof d.estabelecimentoId!=='string'||!ID.test(d.estabelecimentoId))invalida();
 if(d.acao==='resumo'){if(!Object.keys(d).every(k=>['acao','estabelecimentoId','periodo'].includes(k))||!periodoValido(d.periodo)||d.periodo?.todas||d.periodo?.antigas)invalida();return d;}
 if(d.acao==='listar'){if(!Object.keys(d).every(k=>['acao','estabelecimentoId','aba','cursor','periodo'].includes(k))||!Object.hasOwn(ABAS_RECEBIMENTOS,d.aba)||!cursorFinanceiroValido(d.cursor)||!periodoValido(d.periodo)||(d.cursor!==null&&!d.periodo))invalida();return d;}
 if(!['receber','estornar'].includes(d.acao)||!['pedidos','financeiro'].includes(d.origem)||typeof d.pedidoId!=='string'||!PID.test(d.pedidoId)||!Number.isSafeInteger(d.versao)||d.versao<1||d.versao>1000||!Number.isSafeInteger(d.revisaoFinanceira)||d.revisaoFinanceira<0||d.revisaoFinanceira>1||Object.keys(d).sort().join(',')!==['acao','estabelecimentoId','origem','pedidoId','revisaoFinanceira','versao',d.acao==='receber'?'parcelas':'motivo',...(Object.hasOwn(d,'destinosDemo')?['destinosDemo']:[])].sort().join(','))invalida();
 if(Object.hasOwn(d,'destinosDemo')&&(!pixDemo||d.acao!=='receber'||d.origem!=='financeiro'||!destinosDemoValidos(d.parcelas,d.destinosDemo)))invalida();
 if(d.acao==='receber'&&(!Array.isArray(d.parcelas)||d.parcelas.length>2||!parcelasValidas(d.parcelas,d.parcelas.reduce((s,p)=>s+(p?.valorCentavos??NaN),0),{pixDemo})))invalida();
 if(d.acao==='estornar'&&(typeof d.motivo!=='string'||d.motivo.trim().length<3||d.motivo.length>300||d.origem!=='financeiro'))invalida();return d;}
export function autorizarRecebimentos(identidade,p,{v,e,plano,c,uidResponsavel}){
 const t=p.estabelecimentoId;
 const dono=identidade.uid===uidResponsavel&&v?.gestaoWeb!==true&&v?.revogado!==true&&avaliarPermissaoPedido({autenticacao:identidade,vinculo:v,estabelecimento:e,plano},t,'consultar').permitido;
 const perms=permissoesDoVinculo(v,c),tem=a=>permissaoConcedida(perms,a);
 const col=v?.uid===identidade.uid&&v?.email===identidade.email&&v?.estabelecimentoId===t&&v?.revogado!==true&&e?.situacao==='ativo'&&['essencial','plus','pro'].includes(e.plano)&&plano?.estabelecimentoId===t&&plano?.plano===e.plano;
 const permitido=['listar','resumo'].includes(p.acao)?tem('financeiro.consultar'):p.origem==='pedidos'?tem('pedidos.cobrar')&&tem('pedidos.valores'):tem(`financeiro.${p.acao}`);
 if(!dono&&!(col&&permitido))throw negar();
}
export async function operarRecebimentos(tx,identidade,entrada,{uidResponsavel,pixDemo=false}){
 const p=validarRecebimentos(entrada,{pixDemo}),t=p.estabelecimentoId,b=`estabelecimentos/${t}`;
 if(typeof identidade?.uid!=='string'||!ID.test(identidade.uid)||typeof identidade.email!=='string'||!/^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(identidade.email)||identidade.email!==identidade.email.toLowerCase()||identidade.email.length>254)throw negar();
 const [v,e,plano,c,infra]=await tx.ler([`acessosWeb/${identidade.uid}`,b,`planosWeb/${t}`,`convitesWeb/${identidade.email}`,'infraestrutura/pedidosContingencia']);
 autorizarRecebimentos(identidade,p,{v,e,plano,c,uidResponsavel});
 // O controle é lido na mesma transação que as consultas. Não reescreve pedidos ao fechar.
 let caixaAberto=null;
 if(p.acao==='resumo'||p.acao==='listar'&&p.aba==='pendentes'){
  const [controle]=await tx.ler([`${b}/caixaControle/atual`]);
  if(!controle||!ID.test(controle.sessaoId??'')||!['aberto','fechado'].includes(controle.situacao))throw falha('Controle de caixa indisponível.');
  caixaAberto=controle.situacao==='aberto'?controle.sessaoId:null;
 }
 if(p.acao==='resumo'){
  const agora=new Date();
  let recebido;try{recebido=resolverPeriodo('recebidos',p.periodo,plano?.fusoHorario,agora);}catch(err){throw new FalhaPedido(400,err.message,'financeiro_periodo');}
  const fuso=recebido.janela.fuso;
  const resultado={};
  // Quatro resumos operacionais, uma agregação por situação; sem COUNT exclusivo de aba.
  for(const aba of ['pendentes','recebidos','estornos','estornados']){
   const intervalo=aba==='recebidos'?recebido:resolverPeriodo(aba,aba==='estornados'?recebido.periodo:{todas:true},fuso,agora);
   resultado[aba]=await tx.listarRecebimentos(t,ABAS_RECEBIMENTOS[aba],null,intervalo,true,aba==='pendentes'?caixaAberto:null);
  }
  return {...resultado,periodo:recebido.periodo};
 }
 if(p.acao==='listar'){
  let intervalo;try{intervalo=resolverPeriodo(p.aba,p.periodo,plano?.fusoHorario);}catch(err){throw new FalhaPedido(400,err.message,'financeiro_periodo');}
  if(p.cursor&&((caixaAberto&&p.cursor.split('|')[0]!==caixaAberto)||(!caixaAberto&&p.cursor.split('|').length!==2)))throw falha('O caixa mudou. Atualize a consulta.');
  const docs=await tx.listarRecebimentos(t,ABAS_RECEBIMENTOS[p.aba],p.cursor,intervalo,false,caixaAberto);
  const itens=docs.slice(0,PAGINA_FINANCEIRO).map(({id,dados})=>{const r=normalizarResumoPedido(id,dados);if(!r||(caixaAberto&&dados.caixaSessaoId===caixaAberto)||dados.estabelecimentoId!==t||![ABAS_RECEBIMENTOS[p.aba].situacao].flat().includes(dados.situacao)||dados.pagamento?.situacao!==ABAS_RECEBIMENTOS[p.aba].pagamento)throw falha('Recebimento inconsistente. Contate o suporte.');return {...r,...(pixDemo&&destinosDemoValidos(dados.pagamento?.parcelas,dados.pagamento?.destinosDemo)?{destinosDemo:dados.pagamento.destinosDemo}:{}),financeiroDataMs:Date.parse(dados[intervalo.campo])};});
  const ultimo=docs[PAGINA_FINANCEIRO-1];return {itens,cursor:docs.length>PAGINA_FINANCEIRO?`${caixaAberto?`${caixaAberto}|${ultimo.dados.caixaSessaoId}|`:''}${ultimo.dados[intervalo.campo]}|${ultimo.id}`:null,janela:intervalo.janela,periodo:intervalo.periodo};
 }
 if(infra?.ativa!==false)throw falha('Recebimentos temporariamente indisponíveis. Nenhum pagamento confirmado por esta ação.');
 const id=p.pedidoId,path=`${b}/pedidos/${id}`,ep=`${path}/eventos/financeiro-${p.revisaoFinanceira+1}`;
 const [d,reserva,provisorio,fin,event,controle,r]=await tx.ler([path,`${b}/reservasPedidos/${id}`,`${b}/pedidosContingencia/${id}`,`${b}/pedidosOperacionaisValores/${id}`,ep,`${b}/caixaControle/atual`,`${b}/pedidosResumo/contadores`]);
 if(!d||d.estabelecimentoId!==t||d.versaoContrato!==2||validarEstruturaPedido(d).length||!ID.test(d.caixaSessaoId??'')||!Number.isInteger(d.numeroPedido)||d.numeroPedido<1||!reserva||reserva.atorUid!==d.criadoPorUid||!controle||!ID.test(controle.sessaoId??'')||!['aberto','fechado'].includes(controle.situacao))throw falha();
 if(d.origemRegistro==='contingencia'?!await reservaPromovidaValida(t,id,d,reserva,provisorio):reserva.rota!=='normal'||provisorio!==null)throw falha();
 if(canon(fin)!==canon(projetarPedido3B(t,id,d).valores))throw falha('Projeção financeira inconsistente.');
 const intencao=p.acao==='receber'?{parcelas:p.parcelas,...(p.destinosDemo?{destinosDemo:p.destinosDemo}:{})}:{motivo:p.motivo.trim()};
 if(event){if(event.atorUid===identidade.uid&&event.acao===p.acao&&event.versaoPedido===p.versao&&event.revisaoFinanceira===p.revisaoFinanceira+1&&canon(event.intencao)===canon(intencao)&&d.pagamento.revisaoFinanceira>=event.revisaoFinanceira)return {id,repetida:true,revisaoFinanceira:d.pagamento.revisaoFinanceira};throw falha();}
 let pagamento;try{pagamento=planejarRecebimento(d,p,{pixDemo});if(p.destinosDemo)pagamento.destinosDemo=[...p.destinosDemo];}catch(err){throw falha(err.message);}
 const [origem,atual]=await tx.ler([`${b}/caixas/${d.caixaSessaoId}`,...(controle.sessaoId===d.caixaSessaoId?[]:[`${b}/caixas/${controle.sessaoId}`])]);const sessao=controle.sessaoId===d.caixaSessaoId?origem:atual;
 if(origem?.estabelecimentoId!==t||origem.sessaoId!==d.caixaSessaoId||origem.ultimoNumeroPedido<d.numeroPedido||sessao?.estabelecimentoId!==t||sessao.sessaoId!==controle.sessaoId||sessao.situacao!==controle.situacao||(origem.sessaoId!==sessao.sessaoId&&origem.situacao!=='fechado')||(origem.situacao==='fechado'&&!['finalizado','cancelado'].includes(d.situacao)))throw falha();
 if(origem.situacao==='fechado'){
  const [fechamento]=await tx.ler([`${b}/caixaFechamentos/${d.caixaSessaoId}`]);
  if(fechamento?.estadoConciliacao==='pendente')throw falha('O fechamento deste caixa ainda está em conferência. Tente novamente mais tarde.');
 }
 if(p.acao==='receber'&&(p.origem==='financeiro'&&origem.situacao!=='fechado'||p.origem==='pedidos'&&(origem.situacao!=='aberto'||controle.situacao!=='aberto'||controle.sessaoId!==d.caixaSessaoId)))throw falha('Recebimentos do caixa aberto devem ser cobrados na Gestão de pedidos; caixas fechados são confirmados no Financeiro.');
 const resumo=normalizarContadores3F(t,r);if(!resumo||resumo.revisao>=Number.MAX_SAFE_INTEGER)throw falha();
 const evento={tipo:'financeiro',acao:p.acao,...(pagamento.origemConfirmacao?{origemConfirmacao:pagamento.origemConfirmacao}:{}),atorUid:identidade.uid,versaoPedido:p.versao,revisaoFinanceira:pagamento.revisaoFinanceira,intencao,estabelecimentoId:t,pedidoId:id,numeroPedido:d.numeroPedido,caixaOrigemId:d.caixaSessaoId,caixaMovimentoId:controle.situacao==='aberto'?controle.sessaoId:null,totalCentavos:d.totalCentavos,parcelas:pagamento.parcelas,anterior:d.pagamento.situacao,proxima:pagamento.situacao,pagamentoAnterior:d.pagamento};
 let movimento=null;
 if(controle.situacao==='aberto'){const [m]=await tx.ler([`${b}/financeiroCaixas/${controle.sessaoId}`]);try{movimento={dados:acumularMovimentoCaixa(t,controle.sessaoId,m,evento),existe:m!==null};}catch(err){throw falha(err.message);}}
 await tx.gravarRecebimento(t,id,pagamento,projetarPedido3B(t,id,{...d,pagamento}).valores.pagamento,evento,movimento?{...resumo,revisao:resumo.revisao+1}:null,movimento);
 return {id,repetida:false,revisaoFinanceira:pagamento.revisaoFinanceira};
}
