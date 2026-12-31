/** V118 — intenção V2 e controle local de uma tentativa. Não grava PII em storage. */
import {montarIntencaoPedido,somarPreviaPedido} from '../pedidos/pedido41d.model.mjs';
import {validarFinalizacaoPedido,soDigitos} from './finalizacaoPedido.model.mjs';
import {vinculoNumeracao} from '../caixa/caixa-numeracao.model.mjs';
export function montarRegistroV2(tenant,linhas,dados,chave){
  const subtotal=somarPreviaPedido(linhas),frete=dados.atendimento==='entrega'?dados.frete:undefined,total=subtotal===null?null:subtotal+(frete?.valorCentavos??0),v=validarFinalizacaoPedido(dados,total);
  if(!v.valido)throw new Error(v.erros.join(' '));
  const t=k=>dados[k].trim();
  const comum={tipo:dados.atendimento,observacoesCozinha:t('observacoesCozinha')};
  const atendimento=dados.atendimento==='local'?{...comum,referencia:t('referencia')}:dados.atendimento==='retirada'?{...comum,nomeCliente:t('nomeCliente'),previsao:t('previsao')}:{...comum,nomeCliente:t('nomeCliente'),telefone:soDigitos(dados.telefone,11),cep:soDigitos(dados.cep,8),endereco:t('endereco'),numero:t('numero'),bairro:t('bairro'),cidade:t('cidade'),uf:t('uf').toUpperCase(),complementoEndereco:t('complementoEndereco'),observacoesEntrega:t('observacoesEntrega')};
  const pagamento=dados.momento==='depois'?{momento:'depois'}:{momento:'antes',parcelas:v.pagamento.parcelas.map(p=>({metodo:p.metodo,valorCentavos:p.valorCentavos,...(p.metodo==='dinheiro'?{recebidoInformadoCentavos:p.recebidoCentavos}:{})}))};
  return {versaoContrato:2,...montarIntencaoPedido(tenant,linhas,chave),conferencia:{totalEsperadoCentavos:total,unitariosEsperadosCentavos:linhas.map(l=>l.unitarioCentavos),...(frete?{frete}:{})},atendimento,pagamento};
}
const ordenado=v=>Array.isArray(v)?v.map(ordenado):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordenado(v[k])])):v;
export async function hashRegistro(texto){return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(texto))),b=>b.toString(16).padStart(2,'0')).join('');}
export function lerMarcadorRegistro(storage,key){
  if(!storage)return null;
  const bruto=storage.getItem(key);
  if(bruto===null)return null;
  try{const m=JSON.parse(bruto);if(Object.keys(m).length===2&&/^[a-f0-9-]{36}$/.test(m.chave)&&/^[a-f0-9]{64}$/.test(m.hash))return m;}catch{}
  throw new Error('Existe uma tentativa de registro que precisa de conferência. Não crie outro pedido para substituí-la.');
}
export class FalhaRegistro extends Error{
  constructor(message,rejeicaoDefinitiva=false){super(message);this.rejeicaoDefinitiva=rejeicaoDefinitiva;}
}
/** Somente códigos explicitamente emitidos ANTES da gravação. Uma retentativa
 * de resultado incerto nunca libera a chave, mesmo se o servidor rejeitar. */
const rejeicoes=new Set(['400:pix_demo_dividido','400:pedido_invalido','401:sem_sessao','403:nao_autorizado','403:piloto_negado','409:fuso_pendente','409:preco_divergente','409:item_ausente','409:catalogo_alterado','409:catalogo_invalido','409:opcao_indisponivel','409:limite_total','409:snapshot_invalido','409:caixa_fechado','409:frete_alterado','409:frete_indisponivel','409:frete_bairro_nao_cadastrado']);
export async function interpretarRespostaRegistro(resposta,corpo,uid){
  let dados;try{dados=await resposta.json();}catch{throw new FalhaRegistro('Resposta não confirmada. Tente novamente com o mesmo pedido.');}
  if(!resposta.ok){
    const definitiva=rejeicoes.has(`${resposta.status}:${dados?.codigo}`);
    const mensagem=['frete_alterado','frete_indisponivel','frete_bairro_nao_cadastrado'].includes(dados?.codigo)?'Frete não confirmado. Volte ao atendimento, recalcule e revise o pagamento.':dados?.codigo==='caixa_fechado'?'Abra o caixa no Início antes de registrar pedidos.':dados?.codigo==='preco_divergente'?'Os preços mudaram. Atualize o Cardápio e remonte os itens afetados antes de confirmar novamente.':definitiva?'Registro recusado. Revise os dados, o Cardápio ou a autorização antes de tentar novamente.':'Registro não confirmado. Tente novamente com os mesmos dados.';
    throw new FalhaRegistro(mensagem,definitiva);
  }
  const esperado=`p_${(await hashRegistro(`${uid}|${corpo.chaveIdempotencia}`)).slice(0,48)}`;
  if(resposta.status!==200||dados?.pedidoId!==esperado||!['novo','confirmado','finalizado','cancelado'].includes(dados?.situacao)||dados.totalCentavos!==corpo.conferencia.totalEsperadoCentavos||typeof dados.repetido!=='boolean'||(!dados.repetido&&dados.situacao!=='novo'))
    throw new FalhaRegistro('Resposta não confirmada. Tente novamente com o mesmo pedido.');
  try{vinculoNumeracao(dados);}catch{throw new FalhaRegistro('Numeração não confirmada. Tente novamente com o mesmo pedido.');}
  return dados;
}
export function criarControleRegistro({storage,key,enviar,limparRascunho,gerarChave=()=>globalThis.crypto.randomUUID()}){
  let ocupado=false;
  return {get ocupado(){return ocupado;},marcador:()=>lerMarcadorRegistro(storage,key),async executar(montar){
    if(ocupado)throw new Error('O registro já está em andamento.');
    if(!storage)throw new Error('Armazenamento da sessão indisponível. Não foi enviado nenhum pedido.');
    ocupado=true;
    try{
      const anterior=lerMarcadorRegistro(storage,key),chave=anterior?.chave||gerarChave();
      const corpo=montar(chave);
      const hash=await hashRegistro(JSON.stringify(ordenado(corpo)));
      if(anterior&&anterior.hash!==hash)throw new Error('Existe um registro sem confirmação. Repreencha exatamente os mesmos dados do pedido anterior para consultar o resultado.');
      // Persistir antes da primeira chamada, somente chave aleatória e hash; nunca corpo.
      storage.setItem(key,JSON.stringify({chave,hash}));
      let resultado;
      try{resultado=await enviar(corpo);}catch(e){
        if(!anterior&&e instanceof FalhaRegistro&&e.rejeicaoDefinitiva)storage.removeItem(key);
        throw e;
      }
      // O marcador só sai depois de confirmação inequívoca e limpeza persistida.
      try{limparRascunho();storage.removeItem(key);}catch{throw new FalhaRegistro('Registro confirmado, mas a limpeza do rascunho falhou. Não crie outro pedido; solicite conferência ou retente os mesmos dados.');}
      return resultado;
    }finally{ocupado=false;}
  }};
}
