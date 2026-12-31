/** 4.3G — Dados da finalização em memória (NÃO é cobrança ou registro).
 * Quando houver backend, deve validar novamente identidade, opções, totais e meios aceitos.
 */
export const TIPOS_ATENDIMENTO=Object.freeze(['local','retirada','entrega']);
export const MOMENTOS_PAGAMENTO=Object.freeze(['antes','depois']);
export const METODOS_PAGAMENTO=Object.freeze(['dinheiro','debito_presencial','credito_presencial','credito_online','pix_online']);
export const METODOS_ONLINE=Object.freeze(['credito_online','pix_online']);

export function rascunhoFinalizacaoInicial(){
  return {atendimento:'retirada',nomeCliente:'',telefone:'',cep:'',endereco:'',numero:'',bairro:'',cidade:'',uf:'',complementoEndereco:'',referencia:'',
    previsao:'',observacoesCozinha:'',observacoesEntrega:'',momento:'depois',
    metodo1:'',dividido:false,metodo2:'',primeiraParte:'',recebido1:'',recebido2:''};
}
/** Formatos de entrada de UI. A API recebe só o CEP numérico (8 dígitos). */
export function soDigitos(valor,limite=32){return String(valor??'').replace(/\D/g,'').slice(0,limite);}
export function mascaraCep(valor){const s=soDigitos(valor,8);return s.length>5?`${s.slice(0,5)}-${s.slice(5)}`:s;}
export function mascaraTelefone(valor){const s=soDigitos(valor,11);if(s.length<=2)return s.length?`(${s}`:'';const d=`(${s.slice(0,2)}) `;const n=s.slice(2);return d+(n.length>4?`${n.slice(0,n.length>8?5:4)}-${n.slice(n.length>8?5:4)}`:n);}
export function mascaraHorario(valor){const s=soDigitos(valor,4);return s.length>2?`${s.slice(0,2)}:${s.slice(2)}`:s;}
export function horarioValido(valor){if(!/^\d{2}:\d{2}$/.test(valor))return false;const [h,m]=valor.split(':').map(Number);return h<=23&&m<=59;}
/** Aceita BRL com vírgula ou ponto decimal; rejeita sinais, negativos e precisão > centavos. */
export function interpretarReais(valor){
  if(typeof valor!=='string')return null;
  const limpo=valor.trim().replace(/^R\$\s*/i,'').replace(/\s+/g,'');
  if(!limpo||limpo.length>20)return null;
  let partes;
  if(/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(limpo))partes=limpo.replace(/\./g,'').replace(',','.');
  else if(/^\d+(?:[,.]\d{1,2})?$/.test(limpo))partes=limpo.replace(',','.');
  else return null;
  const [reais,centavos='']=partes.split('.');
  const numero=Number(reais)*100+Number(centavos.padEnd(2,'0'));
  return Number.isSafeInteger(numero)&&numero>=0&&numero<=99_999_999?numero:null;
}
function erro(lista,texto){lista.push(texto);}
export function calcularPagamentoFinalizacao(rascunho,totalCentavos){
  const erros=[];
  if(!Number.isSafeInteger(totalCentavos)||totalCentavos<1||totalCentavos>99_999_999){erro(erros,'O total do pedido precisa ser revisado.');return {erros,parcelas:[],trocoCentavos:0,integracaoPendente:false};}
  if(!MOMENTOS_PAGAMENTO.includes(rascunho.momento))erro(erros,'Escolha quando o pedido será pago.');
  const escolhido=rascunho.metodo1;
  // Pagamento posterior não tem parcelas, troco ou integração definidos nesta etapa.
  if(rascunho.momento==='depois')return {erros,parcelas:[],trocoCentavos:0,integracaoPendente:false};
  if(!METODOS_PAGAMENTO.includes(escolhido)){
    erro(erros,rascunho.momento==='antes'?'Selecione como o pedido será pago.':'Escolha uma forma de pagamento válida.');
    return {erros,parcelas:[],trocoCentavos:0,integracaoPendente:false};
  }
  let primeira=totalCentavos,segunda=0;
  if(rascunho.dividido){
    if(!METODOS_PAGAMENTO.includes(rascunho.metodo2)||rascunho.metodo2===escolhido)erro(erros,'Escolha uma segunda forma de pagamento diferente.');
    const valor=interpretarReais(rascunho.primeiraParte);
    if(valor===null||valor<=0||valor>=totalCentavos)erro(erros,'A primeira parte deve ser maior que zero e menor que o total.');
    else {primeira=valor;segunda=totalCentavos-valor;}
    if(erros.length)return {erros,parcelas:[],trocoCentavos:0,integracaoPendente:false};
  }
  const candidatos=[{metodo:escolhido,valorCentavos:primeira,recebido:rascunho.recebido1}];
  if(rascunho.dividido)candidatos.push({metodo:rascunho.metodo2,valorCentavos:segunda,recebido:rascunho.recebido2});
  let trocoCentavos=0;
  const parcelas=candidatos.map(p=>{
    if(p.metodo!=='dinheiro')return {metodo:p.metodo,valorCentavos:p.valorCentavos,trocoCentavos:0};
    const recebido=interpretarReais(p.recebido);
    if(recebido===null||recebido<p.valorCentavos)erro(erros,'Em dinheiro, informe o valor recebido (igual ou maior que a parcela).');
    const troco=recebido===null?0:Math.max(0,recebido-p.valorCentavos);
    trocoCentavos+=troco;
    return {metodo:p.metodo,valorCentavos:p.valorCentavos,recebidoCentavos:recebido,trocoCentavos:troco};
  });
  return {erros,parcelas,trocoCentavos,integracaoPendente:candidatos.some(p=>METODOS_ONLINE.includes(p.metodo))};
}
const curto=(valor,limite)=>typeof valor==='string'&&valor.trim().length<=limite;
/** Validação independente por etapa: permite avançar sem solicitar dados da etapa seguinte. */
export function validarAtendimentoFinalizacao(dados){
  const erros=[];
  if(!TIPOS_ATENDIMENTO.includes(dados?.atendimento))erro(erros,'Selecione o tipo de atendimento.');
  if(!curto(dados.nomeCliente,100)||!curto(dados.telefone,25)||!curto(dados.cep,9)||!curto(dados.endereco,200)||!curto(dados.numero,15)||!curto(dados.bairro,100)||!curto(dados.cidade,100)||!curto(dados.uf,2)||
     !curto(dados.complementoEndereco,120)||!curto(dados.referencia,120)||(dados.atendimento==='retirada'&&!curto(dados.previsao,5))||
     !curto(dados.observacoesCozinha,400)||!curto(dados.observacoesEntrega,300))erro(erros,'Revise os limites dos campos do atendimento.');
  if(dados.atendimento==='entrega'){
    if(!dados.nomeCliente?.trim())erro(erros,'Informe o nome de quem receberá a entrega.');
    if(!/^[0-9]{10,11}$/.test((dados.telefone||'').replace(/\D/g,'')))erro(erros,'Informe um telefone com DDD para a entrega.');
    if(soDigitos(dados.cep,20).length!==8)erro(erros,'Informe um CEP válido com 8 números.');
    if(!dados.endereco?.trim())erro(erros,'Informe a rua ou avenida da entrega.');
    if(!dados.numero?.trim())erro(erros,'Informe o número do endereço (ou S/N).');
    if(!dados.bairro?.trim())erro(erros,'Informe o bairro da entrega.');
    if(!dados.cidade?.trim()||!/^[A-Za-z]{2}$/.test(dados.uf?.trim()||''))erro(erros,'Informe a cidade e a UF da entrega.');
  }
  if(dados.atendimento==='retirada'){
    if(!dados.nomeCliente?.trim())erro(erros,'Informe um nome para identificar a retirada.');
    if(dados.previsao?.trim()&&!horarioValido(dados.previsao))erro(erros,'Informe o horário no formato HH:MM, entre 00:00 e 23:59.');
  }
  return {valido:erros.length===0,erros};
}
export function validarPagamentoFinalizacao(dados,totalCentavos){
  const pagamento=calcularPagamentoFinalizacao(dados,totalCentavos);
  return {valido:pagamento.erros.length===0,erros:pagamento.erros,pagamento};
}
export function validarFinalizacaoPedido(dados,totalCentavos){
  const atendimento=validarAtendimentoFinalizacao(dados);
  const pagamento=validarPagamentoFinalizacao(dados,totalCentavos);
  const erros=[...atendimento.erros,...pagamento.erros];
  return {valido:erros.length===0,erros,pagamento:pagamento.pagamento};
}
