/** 4.1D — Intenção do cliente. Somente IDs e quantidades atravessam a rede.
 * Nenhuma função deste arquivo concede autorização ou calcula valor de cobrança.
 */
export function montarIntencaoPedido(estabelecimentoId,linhas,chaveIdempotencia){
  const id=/^[A-Za-z0-9_-]{1,128}$/;
  const chave=/^[A-Za-z0-9_-]{16,128}$/;
  if(!id.test(estabelecimentoId)||!chave.test(chaveIdempotencia)||!Array.isArray(linhas)||!linhas.length||linhas.length>40)
    throw new Error('Confira os itens do pedido antes de enviar.');
  let unidades=0;
  const itens=linhas.map(l=>{
    if(!l||!id.test(l.itemId)||!Number.isSafeInteger(l.quantidade)||l.quantidade<1||l.quantidade>99)
      throw new Error('Quantidade ou item inválido.');
    unidades+=l.quantidade;
    if(unidades>150)throw new Error('Limite de 150 unidades por pedido.');
    const variacaoId=l.variacaoId||'';
    if(variacaoId&&!id.test(variacaoId))throw new Error('Variação inválida.');
    const sabores=l.sabores||[];
    if(!Array.isArray(sabores)||sabores.length>8||sabores.some(s=>typeof s!=='string'||!id.test(s)))
      throw new Error('Opções da variação inválidas.');
    const selecao=l.selecao||{};
    if(!selecao||typeof selecao!=='object'||Array.isArray(selecao)||Object.keys(selecao).length>12)
      throw new Error('Complementos inválidos.');
    let escolhas=sabores.length;
    const grupos={};
    for(const [grupo,opcoes] of Object.entries(selecao)){
      if(!id.test(grupo)||!opcoes||typeof opcoes!=='object'||Array.isArray(opcoes))throw new Error('Grupo inválido.');
      const validas={};
      for(const [opcao,qtd] of Object.entries(opcoes)){
        if(!id.test(opcao)||!Number.isSafeInteger(qtd)||qtd<1||qtd>50)throw new Error('Seleção inválida.');
        validas[opcao]=qtd;escolhas++;
      }
      if(Object.keys(validas).length)grupos[grupo]=validas;
    }
    if(escolhas>24)throw new Error('Muitas opções em um mesmo item.');
    return {itemId:l.itemId,quantidade:l.quantidade,variacaoId,sabores:[...sabores],selecao:grupos};
  });
  if(new Set(itens.map(i=>i.itemId)).size>30)throw new Error('Muitos itens distintos.');
  return {estabelecimentoId,chaveIdempotencia,itens};
}

/** O preço não é enviado, sequer como campo opcional. */
export function somarPreviaPedido(linhas){
  let total=0;
  for(const l of linhas){
    if(!Number.isSafeInteger(l.unitarioCentavos)||l.unitarioCentavos<0||!Number.isSafeInteger(l.quantidade)||l.quantidade<1)return null;
    total+=l.unitarioCentavos*l.quantidade;
    if(!Number.isSafeInteger(total)||total>99_999_999)return null;
  }
  return linhas.length?total:null;
}

export function formatarReais(centavos){
  return Number.isSafeInteger(centavos)&&centavos>=0
    ?(centavos/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
    :'A revisar';
}
