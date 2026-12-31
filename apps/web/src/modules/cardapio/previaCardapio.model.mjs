/** 3.6A — Simulação pura de venda. Não registra pedidos, nem altera o cadastro. */
import {
  precoEmCentavos, validarItem, variacoesParaSalvar, itensVariacaoParaSalvar,
  perguntasParaSalvar, statusDisponibilidade,
} from './cardapio.model.mjs';
import {calcularPrecoCombinacao} from './precificacao.model.mjs';

const centavos=n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999;
const livre=(item,alvo,agora)=>statusDisponibilidade(item.disponibilidade,alvo,agora).efetivo;

/** O editor usa os validadores e serializadores que já existem, sem salvar nada. */
export function prepararPreviaRascunho(draft,modalidade,disponibilidade){
  if(!modalidade)throw new Error('Escolha o formato de venda para visualizar o item.');
  const erros=validarItem(draft,modalidade);
  if(Object.keys(erros).length)throw new Error('Para visualizar, revise os dados do item, os preços, opções e complementos pendentes.');
  const preco=modalidade==='unico'?precoEmCentavos(draft.preco):0;
  if(!centavos(preco))throw new Error('Preço do item inválido.');
  return {
    nome:draft.nome.trim(),descricao:draft.descricao.trim(),imagemUrl:draft.imagemUrl.trim(),
    precoCentavos:preco,variacoes:variacoesParaSalvar(draft.variacoes),
    opcoesVariacao:itensVariacaoParaSalvar(draft.opcoesVariacao),
    perguntas:perguntasParaSalvar(draft.perguntas,modalidade),
    ...(disponibilidade?{disponibilidade}:{})
  };
}

/** Exibe ocorrências distintas da mesma opção em cada pasta; nunca altera a biblioteca. */
export function saboresDaPrevia(item,variacaoId,agora=new Date()){
  const v=(item.variacoes||[]).find(v=>v.id===variacaoId);
  if(!v)return [];
  const itens=new Map((item.opcoesVariacao||[]).map(o=>[o.id,o]));
  return (v.itens||[]).map(link=>{
    const ref=itens.get(link.opcaoId);
    const disponivel=Boolean(ref)&&livre(item,{tipo:'sabor',paiId:v.id,id:link.opcaoId},agora);
    const precoValido=link.modo==='incluso'||(link.modo==='inteiro'&&centavos(link.valorCentavos)&&link.valorCentavos>0);
    return {id:link.opcaoId,nome:ref?.nome||'Opção não encontrada',descricao:ref?.descricao||'',imagemUrl:ref?.imagemUrl||'',
      disponivel:disponivel&&precoValido,motivo:!ref?'Opção não encontrada':!disponivel?'Indisponível':'Preço antigo precisa de revisão',
      precoCentavos:link.modo==='incluso'?v.precoCentavos:link.modo==='inteiro'?link.valorCentavos:null};
  });
}

/** Respeita bloqueios individuais e regras locais da variação. */
export function complementosDaPrevia(item,variacaoId='',agora=new Date()){
  return (item.perguntas||[]).map(p=>{
    const grupoDisponivel=livre(item,{tipo:'complemento',id:p.id},agora);
    const regras=variacaoId?(p.regrasVariacao||{})[variacaoId]:undefined;
    const maximo=regras?.maximo??p.maximo;
    return {id:p.id,titulo:p.titulo,subtitulo:p.subtitulo||'',obrigatoria:p.obrigatoria,metodo:p.metodo,minimo:p.minimo,maximo,
      disponivel:grupoDisponivel,
      opcoes:(p.opcoes||[]).map(o=>{
        const regra=regras?.opcoes?.[o.id];
        const modo=regra?.modo||'padrao';
        const disponivel=grupoDisponivel&&modo!=='indisponivel'&&livre(item,{tipo:'opcaoComplemento',paiId:p.id,id:o.id},agora);
        let acrescimoCentavos=modo==='incluso'?0:modo==='acrescimo'?regra?.valorCentavos:modo==='padrao'?o.acrescimoCentavos:null;
        if(!centavos(acrescimoCentavos))acrescimoCentavos=null;
        return {id:o.id,nome:o.nome,descricao:o.descricao||'',imagemUrl:o.imagemUrl||'',disponivel,
          acrescimoCentavos,legado:disponivel&&acrescimoCentavos===null,motivo:!disponivel?'Indisponível':acrescimoCentavos===null?'Preço antigo precisa de revisão':''};
      })};
  });
}

/** seleção = { [idGrupo]: { [idOpcao]: quantidade } }. Resumo validado (não é cobrança). */
export function calcularPreviaCardapio(item,variacaoId='',sabores=[],selecao={},agora=new Date(),quantidadeSabores){
  const pendencias=[];
  let precoPrincipal=null;
  let adicionais=0;
  if(!item||!livre(item,{tipo:'item'},agora))pendencias.push('Este item está desativado.');
  const variacoes=item?.variacoes||[];
  const variacao=variacoes.find(v=>v.id===variacaoId);
  if(variacoes.length){
    if(!variacao)pendencias.push('Escolha uma variação.');
    else if(!livre(item,{tipo:'variacao',id:variacao.id},agora))pendencias.push('Esta variação está indisponível.');
    else {
      const opcoes=saboresDaPrevia(item,variacao.id,agora);
      const disponiveis=new Set(opcoes.filter(o=>o.disponivel).map(o=>o.id));
      const maximo=variacao.combinacaoAtiva===true?variacao.maximoCombinacao:1;
      const modoContador=variacao.combinacaoAtiva===true&&variacao.metodo==='contador';
      if(opcoes.length){
        // Compatível com chamadas anteriores: a quantidade explícita só se aplica
        // à prévia interativa. O motor 3.4 ainda calcula pelo número selecionado.
        if(quantidadeSabores!==undefined && (!Number.isInteger(quantidadeSabores)||quantidadeSabores<1||quantidadeSabores>maximo||(!modoContador&&quantidadeSabores>disponiveis.size)))
          pendencias.push('Escolha quantas opções deseja combinar nesta variação.');
        else if(!Array.isArray(sabores)||!sabores.length)
          pendencias.push(quantidadeSabores?`Selecione ${quantidadeSabores} ${quantidadeSabores===1?'opção':'opções'}.`:'Selecione pelo menos uma opção.');
        else if((!modoContador&&new Set(sabores).size!==sabores.length)||sabores.length>maximo||sabores.some(id=>!disponiveis.has(id)))
          pendencias.push('Revise as opções selecionadas e o limite da combinação.');
        else if(quantidadeSabores!==undefined && sabores.length!==quantidadeSabores)
          pendencias.push(`Selecione exatamente ${quantidadeSabores} ${quantidadeSabores===1?'opção':'opções'}.`);
        else {try{precoPrincipal=calcularPrecoCombinacao(variacao,sabores);}catch(e){pendencias.push(e instanceof Error?e.message:'Preço de opção inválido.');}}
      }else{
        if(!centavos(variacao.precoCentavos))pendencias.push('Preço base inválido.');
        else precoPrincipal=variacao.precoCentavos;
      }
    }
  }else if(centavos(item?.precoCentavos))precoPrincipal=item.precoCentavos;
  else pendencias.push('Preço do item inválido.');

  const grupos=complementosDaPrevia(item,variacao?.id||'',agora);
  const idsGrupos=new Set(grupos.map(grupo=>grupo.id));
  // Um complemento removido ou substituído não pode desaparecer silenciosamente
  // da simulação e deixar um total aparentemente correto para escolhas antigas.
  if(selecao!==null && (typeof selecao!=='object'||Array.isArray(selecao)))
    pendencias.push('Revise a seleção de complementos.');
  else for(const [id,quantidades] of Object.entries(selecao||{})){
    if(!idsGrupos.has(id) && (!quantidades||typeof quantidades!=='object'||Array.isArray(quantidades)
      || Object.values(quantidades).some(quantidade=>quantidade!==0)))
      pendencias.push('Há complementos removidos do cadastro. Revise suas escolhas.');
  }
  for(const grupo of grupos){
    // Uma seleção aninhada inválida (ex.: null, array ou texto em cadastro
    // legado) não pode ser tratada como "nenhuma escolha" e liberar o total.
    const bruto=selecao?.[grupo.id];
    const valido=bruto===undefined||(bruto!==null&&typeof bruto==='object'&&!Array.isArray(bruto));
    if(!valido)pendencias.push(`Confira a seleção de ${grupo.titulo}.`);
    const quantidades=valido?(bruto||{}):{};
    const entradas=Object.entries(quantidades).filter(([,v])=>v!==0);
    if(!grupo.disponivel){
      if(entradas.length)pendencias.push(`${grupo.titulo} está indisponível.`);
      else if(grupo.obrigatoria)pendencias.push(`${grupo.titulo} está indisponível e é obrigatório.`);
      continue;
    }
    let totalEscolhido=0;
    for(const [id,qtd] of entradas){
      const opcao=grupo.opcoes.find(o=>o.id===id);
      if(!opcao?.disponivel||!Number.isSafeInteger(qtd)||qtd<1||qtd>50){pendencias.push(`Confira a seleção de ${grupo.titulo}.`);continue;}
      if(grupo.metodo!=='contador'&&qtd!==1){pendencias.push(`Quantidade inválida em ${grupo.titulo}.`);continue;}
      totalEscolhido+=qtd;
      if(opcao.acrescimoCentavos===null)pendencias.push(`Revise o preço antigo de ${opcao.nome}.`);
      else adicionais+=opcao.acrescimoCentavos*qtd;
    }
    // Cadastros antigos podem trazer obrigatoria=true com minimo=0;
    // respeitar a obrigatoriedade mesmo assim, sem regravar documentos.
    const minimoExigido=grupo.obrigatoria?Math.max(1,grupo.minimo):grupo.minimo;
    if(grupo.metodo==='unica'&&totalEscolhido>1 || totalEscolhido>grupo.maximo || totalEscolhido<minimoExigido)
      pendencias.push(`${grupo.titulo}: escolha entre ${minimoExigido} e ${grupo.maximo} ${grupo.metodo==='contador'?'unidades':'opções'}.`);
  }
  const total=precoPrincipal!==null?precoPrincipal+adicionais:null;
  if(total!==null&&!centavos(total))pendencias.push('Total fora do limite permitido.');
  return {precoPrincipalCentavos:precoPrincipal,adicionaisCentavos:adicionais,
    totalCentavos:!pendencias.length&&total!==null?total:null,pendencias};
}
