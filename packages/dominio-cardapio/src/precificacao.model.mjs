/** MOBBI 3.4 — cálculos puros, sem UI, Firebase ou arredondamento por fração. */
export const FORMACAO_PRECO_VAZIA = Object.freeze({
  custoCentavos:0,freteCentavos:0,outrosCentavos:0,
  impostosBps:0,taxasBps:0,metodo:'margem',percentualBps:3000,
});
const centavosValidos=n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999;
const bpsValidos=n=>Number.isInteger(n)&&n>=0&&n<=10000;
const SIMPLIFICACOES=['nenhuma','inteiro','final90','final99'];
/** Menor preço em centavos com o final solicitado, nunca abaixo do preço calculado.
 * O arredondamento acontece uma vez, sobre o preço total já formado.
 */
export function simplificarPrecoCentavos(precoCentavos,modo='nenhuma'){
  if(!centavosValidos(precoCentavos)||!SIMPLIFICACOES.includes(modo))throw new Error('Simplificação de preço inválida.');
  if(modo==='nenhuma'||precoCentavos===0)return precoCentavos;
  const unidade=Math.floor(precoCentavos/100);
  let final;
  if(modo==='inteiro')final=Math.ceil(precoCentavos/100)*100;
  else {
    const centavosFinais=modo==='final90'?90:99;
    final=(unidade+(precoCentavos%100>centavosFinais?1:0))*100+centavosFinais;
  }
  if(!centavosValidos(final))throw new Error('Preço simplificado excede o limite permitido.');
  return final;
}
export function validarFormacaoPreco(dados){
  if(!dados || typeof dados!=='object' || Array.isArray(dados))return 'Dados de formação de preço inválidos.';
  if(![dados.custoCentavos,dados.freteCentavos,dados.outrosCentavos].every(centavosValidos))return 'Confira os custos em reais.';
  if(![dados.impostosBps,dados.taxasBps].every(bpsValidos) || !Number.isInteger(dados.percentualBps) || dados.percentualBps<0 || dados.percentualBps>50000)return 'Confira os percentuais.';
  if(!['margem','acrescimo'].includes(dados.metodo))return 'Método de formação de preço inválido.';
  if(dados.simplificacao!==undefined&&!SIMPLIFICACOES.includes(dados.simplificacao))return 'Simplificação de preço inválida.';
  const taxas=dados.impostosBps+dados.taxasBps;
  if(taxas>=10000)return 'A soma de impostos e taxas deve ser inferior a 100%.';
  if(dados.metodo==='margem'&&taxas+dados.percentualBps>=10000)return 'Margem, impostos e taxas somados devem ser inferiores a 100%.';
  return '';
}
export function calcularFormacaoPreco(dados){
  const erro=validarFormacaoPreco(dados);if(erro)throw new Error(erro);
  const custoTotal=dados.custoCentavos+dados.freteCentavos+dados.outrosCentavos;
  const taxas=dados.impostosBps+dados.taxasBps;
  const divisor=dados.metodo==='margem' ? 10000-taxas-dados.percentualBps : 10000-taxas;
  const numerador=dados.metodo==='margem' ? custoTotal*10000 : custoTotal*(10000+dados.percentualBps);
  const precoCentavos=simplificarPrecoCentavos(Math.round(numerador/divisor),dados.simplificacao||'nenhuma');
  if(!centavosValidos(precoCentavos))throw new Error('Preço sugerido excede o limite permitido.');
  // A rosquinha reconcilia exatamente com o preço arredondado em centavos.
  const impostoCentavos=Math.round(precoCentavos*dados.impostosBps/10000);
  const taxaCentavos=Math.round(precoCentavos*dados.taxasBps/10000);
  const lucroCentavos=precoCentavos-custoTotal-impostoCentavos-taxaCentavos;
  return {precoCentavos,custoTotalCentavos:custoTotal,impostoCentavos,taxaCentavos,lucroCentavos};
}
export function percentualParaBps(texto,maximo=10000){
  const s=String(texto??'').trim();
  if(!/^(?:0|[1-9]\d{0,2})(?:,\d{1,2})?$/.test(s))return null;
  const [inteiro,fracao='']=s.split(',');const v=Number(inteiro)*100+Number(fracao.padEnd(2,'0'));
  return v<=maximo?v:null;
}
export function bpsParaPercentual(bps){return (bps/100).toFixed(2).replace('.',',');}
/** Preço da opção é sempre integral; todos os preços são divididos pela quantidade efetivamente escolhida.
 * Não divide cada opção antes de somar; legado acréscimo/fração não é reinterpretado.
 * Requer registros salvos (precoCentavos, valorCentavos), não textos do formulário.
 */
export function calcularPrecoCombinacao(variacao,idsEscolhidos,acrescimosCentavos=[]){
  if(!variacao||!centavosValidos(variacao.precoCentavos)||!Array.isArray(idsEscolhidos)||!Array.isArray(acrescimosCentavos))throw new Error('Combinação inválida.');
  const permiteRepetir=variacao.combinacaoAtiva===true&&variacao.metodo==='contador';
  if(!idsEscolhidos.length||idsEscolhidos.some(x=>typeof x!=='string')||(!permiteRepetir&&new Set(idsEscolhidos).size!==idsEscolhidos.length))throw new Error('Escolha opções diferentes e válidas.');
  const maximo=variacao.combinacaoAtiva===true?variacao.maximoCombinacao:1;
  if(!Number.isInteger(maximo)||maximo<1||idsEscolhidos.length>maximo)throw new Error('Quantidade de opções acima do limite desta variação.');
  const vinculos=new Map((variacao.itens||[]).map(li=>[li.opcaoId,li]));
  let soma=0;
  for(const id of idsEscolhidos){
    const link=vinculos.get(id);if(!link)throw new Error('Opção não pertence a esta variação.');
    if(link.modo==='incluso')soma+=variacao.precoCentavos;
    else if(link.modo==='inteiro'&&centavosValidos(link.valorCentavos)&&link.valorCentavos>0)soma+=link.valorCentavos;
    else throw new Error('Preço antigo precisa ser revisado antes do cálculo.');
  }
  if(acrescimosCentavos.some(v=>!centavosValidos(v)))throw new Error('Acréscimo de complemento inválido.');
  const total=Math.round(soma/idsEscolhidos.length)+acrescimosCentavos.reduce((a,b)=>a+b,0);
  if(!centavosValidos(total))throw new Error('Total excede o limite permitido.');
  return total;
}
