/** Diário operacional provisório: dados de entrega sem valores/pagamento.
 * O documento é vinculado ao pedido provisório e só promovido no Core,
 * junto ao pedido. As Rules são a autoridade das gravações do cliente. */
export const COLECAO_DELIVERY_CF='deliveryContingencia';
const uuid=/^[a-f0-9-]{36}$/;
const id=/^p_[a-f0-9]{48}$/;
const conflito=()=>Error('Corrida provisória indisponível ou inconsistente.');
const eq=(a,b)=>JSON.stringify(ord(a))===JSON.stringify(ord(b));
const ord=v=>Array.isArray(v)?v.map(ord):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ord(v[k])])):v;
export const estadoInicialDelivery=()=>({status:'preparo',entregadorId:'',entregador:'',saida:'',ordemSaida:null,grupo:false,aceitoEm:null,entregueEm:null,cancelamento:null});
export function criarDeliveryCF(pedidoId,p,caixaId,numeroPedido,versaoPolitica){
 const a=p.atendimento,f=p.conferencia.frete;
 if(!id.test(pedidoId)||a.tipo!=='entrega'||!f||!Number.isSafeInteger(numeroPedido))throw conflito();
 return {esquema:1,id:pedidoId,estabelecimentoId:p.estabelecimentoId,caixaId,numeroPedido,versaoPolitica,
 destino:{cliente:a.nomeCliente,bairro:a.bairro,logradouro:a.endereco,numero:a.numero,complemento:a.complementoEndereco??'',cidade:a.cidade,uf:a.uf,cep:a.cep,referencia:a.observacoesEntrega??''},
 distanciaKm:f.distanciaKm,prazoMin:f.tempoMax,estado:estadoInicialDelivery(),prontoEm:null,revisao:0,ultimoEm:null};
}
export const prontoDeliveryCF=(d,agora)=>({...d,estado:{...d.estado,status:'disponivel'},prontoEm:agora});
const pertence=(s,e)=>s.status==='rota'&&s.entregadorId===e.uid;
const saidaValida=e=>typeof e.saida==='string'&&e.saida.startsWith('CF-'+e.uid+'-')&&(uuid.test(e.saida.slice(('CF-'+e.uid+'-').length))||(e.acao==='agrupar'&&e.saida.endsWith('-M')&&uuid.test(e.saida.slice(('CF-'+e.uid+'-').length,-2))));
export function aplicarEventoDeliveryCF(s,e){
 if(!e||!['acao,em,motivo,nome,observacao,ordem,retornar,saida,uid','acao,em,membros,motivo,nome,observacao,ordem,retornar,saida,saidasAnteriores,uid'].includes(Object.keys(e).sort().join(','))||typeof e.uid!=='string'||!e.uid||typeof e.nome!=='string'||!e.nome||e.nome.length>160||!Number.isSafeInteger(e.em)||e.em<1||typeof e.motivo!=='string'||e.motivo.length>300||typeof e.observacao!=='string'||e.observacao.length>300||typeof e.retornar!=='boolean'||typeof e.saida!=='string'||!Number.isInteger(e.ordem))throw conflito();
 if(Object.hasOwn(e,'membros')&&(e.acao!=='agrupar'||!Array.isArray(e.membros)||e.membros.length<2||e.membros.length>4||new Set(e.membros).size!==e.membros.length||e.membros.some(x=>!id.test(x))||!Array.isArray(e.saidasAnteriores)||e.saidasAnteriores.length!==e.membros.length||new Set(e.saidasAnteriores).size<2||e.ordem<1||e.ordem>e.membros.length||e.saidasAnteriores[e.ordem-1]!==s.saida))throw conflito();
 const neutro=e.motivo===''&&e.observacao===''&&!e.retornar,semSaida=e.saida===''&&e.ordem===0;
 switch(e.acao){
 case 'aceitar':
  if(s.status!=='disponivel'||!neutro||!saidaValida(e)||e.ordem!==1)throw conflito();
  return {...s,status:'rota',entregadorId:e.uid,entregador:e.nome,saida:e.saida,ordemSaida:1,grupo:false,aceitoEm:e.em};
 case 'agrupar':case 'desagrupar':
  if(!pertence(s,e)||!neutro||!saidaValida(e)||e.saida===s.saida||e.ordem<1||e.ordem>30||e.acao==='desagrupar'&&(e.ordem!==1||!s.grupo))throw conflito();
  {const {provaGrupo,...anterior}=s;
  return {...anterior,saida:e.saida,ordemSaida:e.ordem,grupo:e.acao==='agrupar',...(e.acao==='agrupar'&&e.membros?{provaGrupo:{membros:e.membros,saidasAnteriores:e.saidasAnteriores}}:{})};}
 case 'entregar':
  if(!pertence(s,e)||!neutro||!semSaida)throw conflito();
  return {...s,status:'entregue',entregueEm:e.em};
 case 'ocorrencia':
  if(!pertence(s,e)||!semSaida||!e.motivo.trim())throw conflito();
  return e.retornar?{...estadoInicialDelivery(),status:'disponivel'}:s;
 case 'cancelar':
  if(!['disponivel','rota'].includes(s.status)||!semSaida||!e.motivo.trim()||e.observacao!==''||e.retornar)throw conflito();
  return {...s,status:'cancelado',cancelamento:{em:e.em,motivo:e.motivo,usuarioId:e.uid,usuarioNome:e.nome}};
 default:throw conflito();
 }
}
export function adicionarEventoDeliveryCF(d,e){
 if(!d||!Number.isSafeInteger(d.revisao)||d.revisao<0||d.revisao>=100||e.em<(d.ultimoEm??d.prontoEm)||e.membros&&e.membros[e.ordem-1]!==d.id)throw conflito();
 return {...d,estado:aplicarEventoDeliveryCF(d.estado,e),revisao:d.revisao+1,ultimoEm:e.em};
}
export function historicoDeliveryCF(eventos){
 let s={...estadoInicialDelivery(),status:'disponivel'};
 return eventos.map(e=>{
  const anterior=s;s=aplicarEventoDeliveryCF(s,e);
  const acoes={aceitar:['Aceite',s.saida],agrupar:['Agrupamento',anterior.saida+' → '+s.saida+' · '+e.uid+' · Parada '+s.ordemSaida],desagrupar:['Desagrupamento',anterior.saida+' → '+s.saida+' · '+e.uid],entregar:['Entrega confirmada',s.saida],ocorrencia:[e.retornar?'Corrida encerrada; nova tentativa':'Ocorrência',e.motivo+(e.observacao?' · '+e.observacao:'')],cancelar:['Cancelamento da entrega',e.motivo]};
  const [acao,detalhe]=acoes[e.acao];
  return {em:e.em,acao,detalhe,atorUid:e.uid};
 });
}
export function projetarDeliveryCF(d,eventos=[]){
 const {estado,destino:a}=d;const {provaGrupo,...s}=estado;
 if(!['disponivel','rota','entregue','cancelado'].includes(s.status)||!Number.isSafeInteger(d.prontoEm))throw conflito();
 return {esquema:1,id:d.id,estabelecimentoId:d.estabelecimentoId,caixaId:d.caixaId,ticket:String(d.numeroPedido).padStart(3,'0'),cliente:a.cliente,bairro:a.bairro,endereco:[a.logradouro,a.numero,a.complemento,a.bairro,a.cidade,a.uf,a.cep].filter(Boolean).join(', '),referencia:a.referencia,distanciaKm:d.distanciaKm,total:null,frete:null,pagamento:null,troco:null,prontoEm:d.prontoEm,prazoEm:d.prontoEm+d.prazoMin*60000,...s,modalidade:s.entregadorId?'Própria':'',historico:historicoDeliveryCF(eventos)};
}
/** Revalidação do diário inteiro no Worker antes de qualquer promoção. */
export function conferirDeliveryCF(d,esperado,finalizado,agora,eventos=[]){
 if(!d||!eq(Object.keys(d).sort(),Object.keys(esperado).sort())||!eq({...d,estado:esperado.estado,prontoEm:null,revisao:0,ultimoEm:null},esperado)||!Array.isArray(eventos)||eventos.length>100||eventos.length!==d.revisao)throw conflito();
 if(finalizado===null){if(d.prontoEm!==null||eventos.length||!['preparo','anulado'].includes(d.estado.status)||!eq(d.estado,{...esperado.estado,status:d.estado.status}))throw conflito();return null;}
 if(!Number.isSafeInteger(d.prontoEm)||Math.abs(d.prontoEm-finalizado)>120000)throw conflito();
 let refeito=prontoDeliveryCF(esperado,d.prontoEm);
 for(const e of eventos){if(e.em>agora)throw conflito();refeito=adicionarEventoDeliveryCF(refeito,e);}
 if(!eq(refeito,d))throw conflito();
 return projetarDeliveryCF(d,eventos);
}
