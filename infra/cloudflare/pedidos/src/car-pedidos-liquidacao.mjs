/** Planejamento financeiro de pedidos para o laboratório CAR. Não presume
 * depósito bancário a partir da confirmação do operador. Sem publicação. */
import {FalhaPedido} from './operacao.mjs';
import {dataValida} from '../../../../apps/web/src/modules/financeiro/periodo.model.mjs';
const metodos={dinheiro:'Dinheiro',debito_presencial:'Débito',credito_presencial:'Crédito',pix_online:'Pix',pix_presencial:'Pix'};
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const inteiro=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const exigir=(ok,m)=>{if(!ok)throw new FalhaPedido(409,m,'car_liquidacao');};
function somarDias(data,n,tipo){const d=new Date(data+'T12:00:00Z');while(n>0){d.setUTCDate(d.getUTCDate()+1);if(tipo==='corridos'||![0,6].includes(d.getUTCDay()))n--;}return d.toISOString().slice(0,10);}
function validarCondicao(f,conta){exigir(id(f.id)&&f.ativo===true&&conta?.ativo===true&&id(conta.id)&&dataValida(conta.dataReferencia)&&inteiro(f.taxaBps,0,10000)&&inteiro(f.tarifaCentavos,0,99999999)&&inteiro(f.prazoDias,0,365)&&['corridos','uteis'].includes(f.tipoPrazo)&&inteiro(f.parcelasMin,1,99)&&inteiro(f.parcelasMax,f.parcelasMin,99),'Condição financeira inválida.');}
function agrupar(parcelas,sinal=1){const m=new Map();for(const p of parcelas){if(p.liquidoCentavos!==0)m.set(p.contaId,(m.get(p.contaId)??0)+sinal*p.liquidoCentavos);}return [...m].map(([contaId,centavos])=>({contaId,centavos}));}
/** Uma condição por parcela. Se o contrato legado não identifica a forma, só
 * aceita uma correspondência inequívoca; jamais escolhe a primeira por ordem. */
export function planejarLiquidacaoPedido({parcelas,totalCentavos,formas,contas,hoje}){
 exigir(dataValida(hoje)&&inteiro(totalCentavos,1,99999999)&&Array.isArray(parcelas)&&parcelas.length>=1&&parcelas.length<=2&&Array.isArray(formas)&&Array.isArray(contas),'Pagamento inválido.');
 exigir(parcelas.every(p=>Object.hasOwn(metodos,p.metodo)&&inteiro(p.valorCentavos,1,totalCentavos))&&new Set(parcelas.map(p=>p.metodo)).size===parcelas.length&&parcelas.reduce((s,p)=>s+p.valorCentavos,0)===totalCentavos,'Valores do pedido não conferem.');
 const linhas=parcelas.map(p=>{
  const candidatos=formas.filter(f=>f.ativo===true&&f.metodo===metodos[p.metodo]&&f.parcelasMin<=1&&f.parcelasMax>=1&&(!p.formaId||f.id===p.formaId));
  exigir(candidatos.length===1,'Identifique a condição financeira cadastrada para '+metodos[p.metodo]+'.');const f=candidatos[0],conta=contas.find(c=>c.id===f.contaId);validarCondicao(f,conta);
  const taxa=Math.floor((p.valorCentavos*f.taxaBps+5000)/10000)+f.tarifaCentavos;exigir(taxa<p.valorCentavos,'Taxas incompatíveis com o valor recebido.');
  const prevista=somarDias(hoje,f.prazoDias,f.tipoPrazo);exigir(conta.dataReferencia<=prevista,'Liquidação anterior à referência da conta.');
  // Dinheiro declarado em caixa pode ingressar imediatamente. Pagamento por
  // cartão/Pix não comprova crédito bancário, inclusive em D+0.
  const imediata=p.metodo==='dinheiro'&&f.prazoDias===0&&taxa===0&&conta.tipoConta==='Caixa físico';
  exigir(p.metodo!=='dinheiro'||imediata,'Dinheiro exige caixa físico e liquidação imediata sem taxa.');
  return {metodo:p.metodo,formaId:f.id,formaNome:f.nome??metodos[p.metodo],contaId:conta.id,contaNome:conta.nome??conta.id,brutoCentavos:p.valorCentavos,taxaCentavos:taxa,liquidoCentavos:p.valorCentavos-taxa,previstaEm:prevista,estado:imediata?'liquidada':'aguardando',liquidadaEm:imediata?hoje:null};
 });
 return {totalCentavos,parcelas:linhas,entradas:agrupar(linhas.filter(p=>p.estado==='liquidada'))};
}
/** Estorno bancário requer prova independente; não debita o valor previsto
 * de cartão que ainda não ingressou. Taxas/retenções não são presumidas. */
export function planejarDevolucaoPedido(plano,hoje){
 exigir(dataValida(hoje)&&Array.isArray(plano?.parcelas)&&plano.parcelas.length>0&&plano.parcelas.every(p=>['aguardando','liquidada'].includes(p.estado)),'Recebimento original não comprovado.');
 exigir(plano.parcelas.every(p=>p.estado!=='liquidada'||p.metodo==='dinheiro'&&p.taxaCentavos===0&&dataValida(p.liquidadaEm)&&p.liquidadaEm<=hoje),'Devolução bancária exige confirmação da liquidação e das taxas efetivas.');
 // Para cartão não liquidado, solicitar cancelamento do recebível. Não
 // confirmar como cancelado sem evidência da operadora/adquirente.
 return {entradas:agrupar(plano.parcelas.filter(p=>p.estado==='liquidada'),-1),parcelas:plano.parcelas.map(p=>({...p,estado:p.estado==='liquidada'?'devolvida':'cancelamento_pendente',devolvidaEm:p.estado==='liquidada'?hoje:null}))};
}

/** Plano de gravação para o mesmo commit do evento original do pedido. Todos
 * os documentos são lidos antes da escrita; nenhum commit próprio. */
export async function prepararLiquidacaoPedidoAtomica(tx,t,evento,hoje){
 exigir((tx.carPedidosLaboratorio===true||tx.carPilotoTenant===t)&&tx.cemIndexado===true&&id(t)&&evento.estabelecimentoId===t&&/^p_[a-f0-9]{48}$/.test(evento.pedidoId)&&id(evento.atorUid)&&dataValida(hoje),'Integração de pedido fora do laboratório.');
 const b=`estabelecimentos/${t}/`,pid=evento.pedidoId,base=`${b}financeiroCarPedidos/${pid}`,cp=`${b}financeiroCarControle/atual`,cem=`${b}financeiroCemControle/atual`,fp=`${b}financeiroCadastros/formas-de-pagamento`,ap=`${b}financeiroCadastros/contas`;
 const [anterior,controle,cemControle,formas,contas]=await tx.ler([base,cp,cem,fp,ap]);
 const doc=(d)=>d?.esquema===1&&d.estabelecimentoId===t&&inteiro(d.revisao,1,Number.MAX_SAFE_INTEGER-1);
 exigir((!controle||doc(controle))&&(!cemControle||doc(cemControle)),'Controle financeiro inconsistente.');
 exigir(doc(formas)&&doc(contas)&&formas.secao==='formas-de-pagamento'&&contas.secao==='contas'&&Array.isArray(formas.registros)&&Array.isArray(contas.registros),'Cadastros financeiros indisponíveis.');
 const writes=[];let plano,movimentoId=null,originalId=null,entradas;
 if(evento.acao==='receber'){
  exigir(evento.revisaoFinanceira===1&&anterior===null,'Pedido já integrado ou sem revisão válida.');
  plano=planejarLiquidacaoPedido({parcelas:evento.parcelas,totalCentavos:evento.totalCentavos,formas:formas.registros,contas:contas.registros,hoje});entradas=plano.entradas;
  // Protege as condições e contas referenciadas, inclusive a prazo.
  const formaIds=new Set(plano.parcelas.map(p=>p.formaId)),contaIds=new Set(plano.parcelas.map(p=>p.contaId));
  for(const [path,d,ids] of [[fp,formas,formaIds],[ap,contas,contaIds]]){const registros=d.registros.map(r=>ids.has(r.id)&&!r.jaUtilizado?{...r,jaUtilizado:true}:r);if(registros.some((r,i)=>r!==d.registros[i]))writes.push({path,dados:{...d,revisao:d.revisao+1,registros}});}
 }else{
  exigir(evento.acao==='estornar'&&evento.revisaoFinanceira===2&&doc(anterior)&&anterior.pedidoId===pid&&anterior.revisao===1&&anterior.plano.totalCentavos===evento.totalCentavos,'Recebimento original do pedido não integrado.');
  const restantes=anterior.plano.parcelas.filter(p=>!['devolvida','cancelada'].includes(p.estado));
  exigir(restantes.every(p=>p.metodo==='dinheiro'),'Devolução de cartão ou Pix exige fluxo próprio de confirmação nos detalhes.');
  const devolucao=restantes.length?planejarDevolucaoPedido({...anterior.plano,parcelas:restantes},hoje):{entradas:[],parcelas:[]};
  if(devolucao.entradas.length){originalId=anterior.movimentoId;exigir(typeof originalId==='string'&&originalId===`cem_pedido_${pid}_1`,'Movimentação original inválida.');
   const [original]=await tx.ler([`${b}financeiroCemMovimentos/${originalId.slice(4)}`]);
   exigir(original?.carPedidoId===pid&&original.movimento?.id===originalId&&original.movimento.tipo==='entrada'&&original.movimento.data<=hoje&&original.movimento.entradas.length===devolucao.entradas.length&&devolucao.entradas.every(e=>original.movimento.entradas.some(x=>x.contaId===e.contaId&&x.centavos===-e.centavos)),'Movimentação original inconsistente.');}
  plano={...anterior.plano,parcelas:anterior.plano.parcelas.map(p=>devolucao.parcelas.find(x=>x.metodo===p.metodo)??p),entradas:devolucao.entradas};entradas=devolucao.entradas;
 }
 if(entradas.length){
  exigir(entradas.length===1,'Movimentação deve respeitar o contrato do índice CEM.');
  const mid=`pedido_${pid}_${evento.revisaoFinanceira}`,mp=`${b}financeiroCemMovimentos/${mid}`,[existente]=await tx.ler([mp]);exigir(existente===null,'Movimento do pedido já existe.');movimentoId='cem_'+mid;
  writes.push({path:mp,dados:{esquema:1,estabelecimentoId:t,atorUid:evento.atorUid,carPedidoId:pid,movimento:{id:movimentoId,tipo:evento.acao==='receber'?'entrada':'estorno',origem:'receber',descricao:`${evento.acao==='receber'?'Recebimento':'Devolução'} · Pedido #${evento.numeroPedido}`,data:hoje,entradas,registradoPor:evento.atorUid,estornoDe:originalId}}},{path:cem,dados:{esquema:1,estabelecimentoId:t,revisao:(cemControle?.revisao??0)+1}});
 }
 writes.push({path:base,dados:{esquema:1,estabelecimentoId:t,pedidoId:pid,revisao:evento.revisaoFinanceira,atorUid:evento.atorUid,data:hoje,plano,movimentoId,...(anterior?.revisaoRepasses?{revisaoRepasses:anterior.revisaoRepasses}:{})}},{path:cp,dados:{esquema:1,estabelecimentoId:t,revisao:(controle?.revisao??0)+1,ultimaOperacao:`pedido_${pid}_${evento.revisaoFinanceira}`}});
 return writes;
}
