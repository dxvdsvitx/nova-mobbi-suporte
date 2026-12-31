/** Mobbi 4.1C — domínio do motor de criação de pedidos.
 * Não acessa rede. tx e identidade são fornecidos EXCLUSIVAMENTE pelo Worker.
 * Referência de precificação: os mesmos modelos PUROS do Cardápio já homologado.
 */
import {calcularPreviaCardapio, saboresDaPrevia, complementosDaPrevia} from '../../../../apps/web/src/modules/cardapio/previaCardapio.model.mjs';
import {FUSOS_CARDAPIO} from '../../../../apps/web/src/modules/cardapio/cardapio.model.mjs';
import {avaliarPermissaoPedido, validarEstruturaPedido, PEDIDOS_MAX_LINHAS, PEDIDOS_MAX_QTD_LINHA, PEDIDOS_MAX_TOTAL_CENTAVOS, idPedidosValido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';

export class FalhaPedido extends Error {
  constructor(status, message, codigo = 'operacao_nao_confirmada') {super(message);this.status=status;this.codigo=codigo;}
}
const OBJ=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const ID=/^[A-Za-z0-9_-]{1,128}$/;
const CHAVE=/^[A-Za-z0-9_-]{16,128}$/;
const LIMITES={linhas:PEDIDOS_MAX_LINHAS,unicos:30,unidades:150,escolhas:24};
function falhar(msg='Revise os dados do pedido.') {throw new FalhaPedido(400,msg,'pedido_invalido');}
function chavesPermitidas(obj,permitidas){return Object.keys(obj).every(k=>permitidas.includes(k));}
const validoId=x=>typeof x==='string'&&ID.test(x);

/** Apenas referências/quantidades são aceitas; NUNCA preços, títulos ou status do Web. */
export function validarSolicitacaoCriacao(valor){
  if(!OBJ(valor)||!chavesPermitidas(valor,['estabelecimentoId','chaveIdempotencia','itens'])||
     !validoId(valor.estabelecimentoId)||typeof valor.chaveIdempotencia!=='string'||!CHAVE.test(valor.chaveIdempotencia)||
     !Array.isArray(valor.itens)||valor.itens.length<1||valor.itens.length>LIMITES.linhas)falhar();
  let unidades=0;
  const itens=valor.itens.map((item)=>{
    let escolhas=0;
    if(!OBJ(item)||!chavesPermitidas(item,['itemId','quantidade','variacaoId','sabores','selecao'])||!validoId(item.itemId)||
       !Number.isSafeInteger(item.quantidade)||item.quantidade<1||item.quantidade>PEDIDOS_MAX_QTD_LINHA)falhar();
    unidades+=item.quantidade;
    if(unidades>LIMITES.unidades)falhar('Limite de unidades do pedido excedido.');
    const variacaoId=item.variacaoId??'';
    if(variacaoId!==''&&!validoId(variacaoId))falhar();
    const sabores=item.sabores??[];
    if(!Array.isArray(sabores)||sabores.length>8||sabores.some(id=>!validoId(id)))falhar();
    const bruto=item.selecao??{};
    if(!OBJ(bruto)||Object.keys(bruto).length>12)falhar();
    const selecao=Object.create(null);
    for(const [grupo,opcoes] of Object.entries(bruto)){
      if(!validoId(grupo)||!OBJ(opcoes)||Object.keys(opcoes).length>80)falhar();
      const limpo=Object.create(null);
      for(const [id,qtd] of Object.entries(opcoes)){
        if(!validoId(id)||!Number.isSafeInteger(qtd)||qtd<1||qtd>50)falhar();
        escolhas++;
        if(escolhas>LIMITES.escolhas)falhar('Quantidade de escolhas acima do limite.');
        limpo[id]=qtd;
      }
      if(!Object.keys(limpo).length)falhar();
      selecao[grupo]=limpo;
    }
    escolhas+=sabores.length;
    if(escolhas>LIMITES.escolhas)falhar('Quantidade de escolhas acima do limite.');
    return {itemId:item.itemId,quantidade:item.quantidade,variacaoId,sabores:[...sabores],selecao};
  });
  if(new Set(itens.map(i=>i.itemId)).size>LIMITES.unicos)falhar('Muitos itens distintos no mesmo pedido.');
  return {estabelecimentoId:valor.estabelecimentoId,chaveIdempotencia:valor.chaveIdempotencia,itens};
}

/** JSON canônico, incluindo chaves de seleção ordenadas; não serializa preços. */
export function intencaoCanonica(entrada){
  const pedido=validarSolicitacaoCriacao(entrada);
  return JSON.stringify({estabelecimentoId:pedido.estabelecimentoId,itens:pedido.itens.map(i=>({
    itemId:i.itemId,quantidade:i.quantidade,variacaoId:i.variacaoId,sabores:i.sabores,
    selecao:Object.fromEntries(Object.keys(i.selecao).sort().map(g=>[g,Object.fromEntries(Object.entries(i.selecao[g]).sort(([a],[b])=>a.localeCompare(b)))]))
  }))});
}

const inteiro=n=>Number.isSafeInteger(n)&&n>=0&&n<=PEDIDOS_MAX_TOTAL_CENTAVOS;
const texto=(t,n=120)=>typeof t==='string'&&t.trim().length>=1&&t.length<=n;
/** Retorna snapshot completo dos valores autorizados presentes no doc persistido. */
export function calcularLinhaAutorizada(catalogo,linha,agora){
  if(!OBJ(catalogo)||!texto(catalogo.nome)||!['menu','produto'].includes(catalogo.tipo))throw new FalhaPedido(409,'Item do Cardápio precisa de revisão.','catalogo_invalido');
  const temVariacoes=Array.isArray(catalogo.variacoes)&&catalogo.variacoes.length>0;
  if(!temVariacoes&&(linha.variacaoId||linha.sabores.length))throw new FalhaPedido(409,'Este item não possui essa variação.','opcao_indisponivel');
  if(temVariacoes&&!linha.variacaoId)throw new FalhaPedido(409,'Escolha uma variação válida.','opcao_indisponivel');
  const variacao=temVariacoes?catalogo.variacoes.find(v=>v.id===linha.variacaoId):null;
  if(temVariacoes&&!variacao)throw new FalhaPedido(409,'Variação não encontrada.','opcao_indisponivel');
  if(temVariacoes && !(variacao.itens||[]).length && linha.sabores.length)throw new FalhaPedido(409,'Seleção incompatível com esta variação.','opcao_indisponivel');
  const prevista=calcularPreviaCardapio(catalogo,linha.variacaoId,linha.sabores,linha.selecao,agora,linha.sabores.length||undefined);
  if(prevista.pendencias.length || !inteiro(prevista.totalCentavos))throw new FalhaPedido(409,'Item, opções ou disponibilidade mudaram. Atualize o Cardápio e revise o pedido.','catalogo_alterado');
  // Verificação adicional: rejeitar IDs extras sem vínculo, inclusive quando zerados não são enviados.
  const grupos=complementosDaPrevia(catalogo,linha.variacaoId,agora);
  for(const [grupoId,opcoes] of Object.entries(linha.selecao)){
    const g=grupos.find(x=>x.id===grupoId);
    if(!g)throw new FalhaPedido(409,'Complemento inexistente.','opcao_indisponivel');
    for(const id of Object.keys(opcoes))if(!g.opcoes.some(o=>o.id===id))throw new FalhaPedido(409,'Opção do complemento inexistente.','opcao_indisponivel');
  }
  const escolhas=[];
  if(variacao){
    const disponiveis=saboresDaPrevia(catalogo,variacao.id,agora);
    for(const id of linha.sabores){
      const opcao=disponiveis.find(o=>o.id===id);
      if(!opcao?.disponivel||!inteiro(opcao.precoCentavos))throw new FalhaPedido(409,'Opção da variação indisponível.','opcao_indisponivel');
      escolhas.push({id,nome:opcao.nome,tipo:'sabor',grupoId:variacao.id,quantidade:1,precoIntegralCentavos:opcao.precoCentavos});
    }
  }
  for(const grupo of grupos)for(const [id,qtd] of Object.entries(linha.selecao[grupo.id]||{})){
    const opcao=grupo.opcoes.find(o=>o.id===id);
    if(!opcao?.disponivel||!inteiro(opcao.acrescimoCentavos))throw new FalhaPedido(409,'Complemento indisponível.','opcao_indisponivel');
    escolhas.push({id,nome:opcao.nome,tipo:'complemento',grupoId:grupo.id,grupoNome:grupo.titulo,quantidade:qtd,acrescimoCentavos:opcao.acrescimoCentavos});
  }
  if(escolhas.length>LIMITES.escolhas)falhar('Quantidade de escolhas acima do limite.');
  const unitarioCentavos=prevista.totalCentavos;
  const subtotalCentavos=unitarioCentavos*linha.quantidade;
  if(!inteiro(subtotalCentavos))throw new FalhaPedido(409,'Total do pedido fora do limite.','limite_total');
  return {itemId:linha.itemId,nome:catalogo.nome,quantidade:linha.quantidade,unitarioCentavos,subtotalCentavos,
    variacao:variacao?{id:variacao.id,nome:variacao.nome}:null,
    precoPrincipalCentavos:prevista.precoPrincipalCentavos,adicionaisCentavos:prevista.adicionaisCentavos,escolhas};
}

/** Testável por adapter; IAM/Firestore e identidade remotos só chegam via Worker. */
export async function criarPedidoAutorizado(tx,identidade,entrada,{agora=new Date(),hash,gerarId}={}){
  const pedido=validarSolicitacaoCriacao(entrada);
  if(!idPedidosValido(identidade?.uid)||typeof identidade.email!=='string'||!identidade.email.includes('@'))throw new FalhaPedido(401,'Sessão inválida.','sem_sessao');
  if(typeof hash!=='function'||typeof gerarId!=='function')throw new Error('Adaptador de integridade indisponível.');
  const id=pedido.estabelecimentoId,base=`estabelecimentos/${id}`;
  const pedidoHash=await hash(intencaoCanonica(pedido));
  const pedidoId=await gerarId(`${identidade.uid}|${pedido.chaveIdempotencia}`);
  if(!/^p_[a-f0-9]{40,64}$/.test(pedidoId))throw new Error('Identificador calculado inválido.');
  const local=`${base}/pedidos/${pedidoId}`;
  const [vinculo,estabelecimento,plano,existente]=await tx.ler([`acessosWeb/${identidade.uid}`,base,`planosWeb/${id}`,local]);
  const permissao=avaliarPermissaoPedido({autenticacao:identidade,vinculo,estabelecimento,plano},id,'criar');
  if(!permissao.permitido)throw new FalhaPedido(403,'Sem autorização para criar pedidos neste estabelecimento.','nao_autorizado');
  if(existente){
    if(existente.chaveIdempotencia!==pedido.chaveIdempotencia||existente.criadoPorUid!==identidade.uid||existente.hashIntencao!==pedidoHash)throw new FalhaPedido(409,'Esta chave de operação já foi utilizada para outro pedido.','chave_reutilizada');
    return {pedidoId,situacao:existente.situacao,totalCentavos:existente.totalCentavos,repetido:true};
  }
  if(!FUSOS_CARDAPIO.includes(plano.fusoHorario))throw new FalhaPedido(409,'O estabelecimento precisa concluir a configuração de horário antes de registrar pedidos. Contate o suporte.','fuso_pendente');
  const ids=[...new Set(pedido.itens.map(i=>i.itemId))];
  const documentos=await tx.ler(ids.map(itemId=>`${base}/cardapioItens/${itemId}`));
  if(documentos.length!==ids.length)throw new FalhaPedido(503,'Consulta do Cardápio incompleta.','leitura_incompleta');
  const catalogo=new Map(ids.map((itemId,i)=>[itemId,documentos[i]]));
  const linhas=pedido.itens.map(l=>{
    const item=catalogo.get(l.itemId);
    if(!item)throw new FalhaPedido(409,'O item não está mais no Cardápio. Atualize antes de confirmar.','item_ausente');
    return calcularLinhaAutorizada(item,l,agora);
  });
  const totalCentavos=linhas.reduce((s,i)=>s+i.subtotalCentavos,0);
  if(!inteiro(totalCentavos))throw new FalhaPedido(409,'Total do pedido fora do limite.','limite_total');
  const registro={esquema:1,estabelecimentoId:id,situacao:'novo',origem:'atendimento',moeda:'BRL',criadoPorUid:identidade.uid,
    chaveIdempotencia:pedido.chaveIdempotencia,hashIntencao:pedidoHash,versao:1,totalCentavos,
    pagamento:{situacao:'nao_informado'},itens:linhas};
  if(validarEstruturaPedido(registro).length)throw new FalhaPedido(409,'Não foi possível validar o pedido calculado.','snapshot_invalido');
  const evento={tipo:'criacao',acao:'criar',atorUid:identidade.uid,versao:1,anterior:null,proxima:'novo',totalCentavos};
  await tx.criarAtomico(local,registro,`${local}/eventos/criacao`,evento);
  return {pedidoId,situacao:'novo',totalCentavos,repetido:false};
}
