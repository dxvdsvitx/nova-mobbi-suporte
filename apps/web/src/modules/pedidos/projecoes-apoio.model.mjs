// Projeções de finalidade única. Nunca dão acesso ao documento comercial bruto.
import {validarAtendimentoCriacaoV2} from '../../../../../infra/cloudflare/pedidos/src/contrato-criacao-v2.mjs';
import {materializarEntrega} from '../../../../../infra/cloudflare/pedidos/src/delivery.mjs';
import {projetarEntregaOperacional} from '../delivery/delivery-canonico-direto.model.mjs';

export function prepararExpedicaoApoio(tenant,id,registro,provisorio){
 const origem=provisorio?registro.solicitacao:registro;
 const a=validarAtendimentoCriacaoV2(origem.atendimento);
 const atendimento=a.tipo==='entrega'?{tipo:a.tipo,nomeCliente:a.nomeCliente,telefone:a.telefone,cep:a.cep,endereco:a.endereco,numero:a.numero,bairro:a.bairro,cidade:a.cidade,uf:a.uf,complementoEndereco:a.complementoEndereco,observacoesEntrega:a.observacoesEntrega}:a.tipo==='retirada'?{tipo:a.tipo,nomeCliente:a.nomeCliente,previsao:a.previsao}:{tipo:a.tipo,referencia:a.referencia};
 const parcelas=(origem.pagamento?.parcelas??[]).slice(0,2).map(x=>{
  const v=provisorio&&x.metodo==='dinheiro'&&Number.isSafeInteger(x.recebidoInformadoCentavos)?Math.max(0,x.recebidoInformadoCentavos-x.valorCentavos):x.trocoPrevistoCentavos;
  return Number.isSafeInteger(v)&&v>=0?{trocoPrevistoCentavos:v}:{};
 });
 return {esquema:1,estabelecimentoId:tenant,pedidoId:id,caixaSessaoId:registro.caixaSessaoId,numeroPedido:registro.numeroPedido,provisorio,revisaoFinanceira:provisorio?0:(registro.pagamento?.revisaoFinanceira??0),atendimento,pagamento:{parcelas}};
}

export function prepararCorridaAntiga(tenant,id,registro){
 if(!['novo','confirmado'].includes(registro.situacao)||registro.atendimento?.tipo!=='entrega')return null;
 const entrega=materializarEntrega(tenant,id,registro,null,0);
 if(!entrega)return null;
 const prazoMin=registro.frete?.tempoMax??40;
 if(!Number.isInteger(prazoMin)||prazoMin<0||prazoMin>1440)throw Error('Prazo de entrega inválido.');
 const bruta={...entrega,status:'preparo',prontoEm:null,prazoEm:null};
 return {bruta,espelho:projetarEntregaOperacional(bruta),preparo:{esquema:1,estabelecimentoId:tenant,pedidoId:id,caixaSessaoId:registro.caixaSessaoId,prazoMin}};
}

// Valores da entrega, sem itens, dados de cliente ou informação administrativa.
export function prepararValoresApoio(tenant,id,r,provisorio){
 const origem=provisorio?r.solicitacao:r;
 if(origem.atendimento?.tipo!=='entrega')return null;
 const total=provisorio?origem.conferencia.totalEsperadoCentavos:r.totalCentavos;
 const frete=(provisorio?origem.conferencia.frete:r.frete)?.valorCentavos??null;
 if(!Number.isSafeInteger(total)||total<=0||frete!==null&&(!Number.isSafeInteger(frete)||frete<0))throw Error('Valores da entrega inconsistentes.');
 return {esquema:1,estabelecimentoId:tenant,pedidoId:id,caixaId:r.caixaSessaoId,provisorio,revisaoFinanceira:provisorio?0:r.pagamento?.revisaoFinanceira??0,total,frete,pagamento:!provisorio&&['confirmado','pago'].includes(r.pagamento?.situacao)?'Já pago':'Pagamento a conferir'};
}
// Owner-authenticated transaction; all reads precede writes. Rules verify exact
// content against the authoritative order. No privileged token in the browser.
export async function materializarApoioPedido({db,doc,runTransaction,tenant,id,esperada,identidade,conferirSessao=()=>{}}){
 const b='estabelecimentos/'+tenant,ref=p=>doc(db,p);
 return runTransaction(db,async tx=>{
  const l=async p=>{const d=await tx.get(ref(p));return d.exists()?d.data():null;};
  const [pol,acesso,op]=await Promise.all([l('infraestruturaWeb/pedidosContingencia'),l('acessosWeb/'+identidade.uid),l(b+'/pedidosOperacionais/'+id)]);
  if(!pol?.ativa||pol.versao!==esperada.versao||acesso?.uid!==identidade.uid||acesso.estabelecimentoId!==tenant||acesso.ativo!==true||acesso.revogado===true||acesso.papel!=='responsavel'||acesso.gestaoWeb===true||!op||op.estabelecimentoId!==tenant)throw Error('Operação indisponível.');
  const provis=op.esquemaProjecao===2,regPath=b+'/'+(provis?'pedidosContingencia':'pedidos')+'/'+id,expPath=b+'/pedidosExpedicao/'+id;
  const [reg,antExp]=await Promise.all([l(regPath),l(expPath)]);
  if(!reg||reg.estabelecimentoId!==tenant||reg.caixaSessaoId!==op.caixaSessaoId||reg.numeroPedido!==op.numeroPedido)throw Error('Pedido inconsistente.');
  const exp=prepararExpedicaoApoio(tenant,id,reg,provis),valores=prepararValoresApoio(tenant,id,reg,provis);
  const vp=b+'/deliveryValores/'+id,antVal=valores?await l(vp):null;
  const novo=provis?null:prepararCorridaAntiga(tenant,id,reg);
  const caminhos=[b+'/deliveryEntregas/'+id,b+'/deliveryOperacional/'+id,b+'/deliveryPreparos/'+id];
  const anteriores=novo?await Promise.all(caminhos.map(l)):[];
  const hp=b+'/deliveryHistorico/'+id,antHist=novo?await l(hp):null;
  const ordenar=v=>Array.isArray(v)?v.map(ordenar):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordenar(v[k])])):v;
  const igual=(a,b)=>JSON.stringify(ordenar(a))===JSON.stringify(ordenar(b));
  conferirSessao();
  if(!igual(antExp,exp))tx.set(ref(expPath),exp);
  if(valores&&!igual(antVal,valores))tx.set(ref(vp),valores);
  if(novo){
   if(!antHist)tx.set(ref(hp),{esquema:1,estabelecimentoId:tenant,id,historico:[]});
   if(anteriores.every(x=>x===null)){[novo.bruta,novo.espelho,novo.preparo].forEach((d,i)=>tx.set(ref(caminhos[i]),d));}
   else if(!anteriores.every((x,i)=>igual(x,[novo.bruta,novo.espelho,novo.preparo][i])))throw Error('Preparação de entrega inconsistente.');
  }
  return true;
 },{maxAttempts:3});
}
