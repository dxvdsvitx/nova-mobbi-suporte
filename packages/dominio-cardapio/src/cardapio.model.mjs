import { validarFormacaoPreco } from './precificacao.model.mjs';
/** Cardápio: valores sempre armazenados em centavos; sem chamadas de rede no modelo. */
export const CARDAPIO_PAGINA = 15;
export const CARDAPIO_TIPOS = ['menu', 'produto'];
export const CARDAPIO_MODALIDADES = ['unico', 'variavel'];
/** Modalidade de venda para registros legados: a presença de variações identifica o item variável. */
export function modalidadeDoItem(item) {return Array.isArray(item?.variacoes) && item.variacoes.length ? 'variavel' : 'unico';}
export const CARDAPIO_HOME = '/web/cardapio.html';
export const CARDAPIO_NOVO = '/web/cardapio/novo.html';
export const CARDAPIO_CATEGORIAS = '/web/cardapio/categorias.html';
export const CARDAPIO_INICIO = '/web/inicio.html';
export const CARDAPIO_CATEGORIA_MAX = 200;
export const CARDAPIO_PERGUNTAS_MAX = 12;
export const CARDAPIO_OPCOES_MAX = 80;
export const CARDAPIO_UNIDADES_MAX = 50;
export const CARDAPIO_VARIACOES_MAX = 8;
export const CARDAPIO_ITENS_VARIACAO_MAX = 80;
export const CARDAPIO_ITENS_COMPARTILHADOS_MAX = 160;
export const CARDAPIO_GRUPOS_PAGINA = 100;
export const MODOS_VARIACAO = ['padrao','incluso','acrescimo','fracao','indisponivel'];
export const CARDAPIO_METODOS = ['unica','multipla','contador'];
/** O novo preço personalizado é SEMPRE o preço integral do item interno.
 * Não arredonde frações antes de somar: para 3 sabores de R$ 100,00 a fração
 * matemática é 10000/3 centavos, e o arredondamento só ocorre no total.
 * Cadastros legados (acréscimo/fração) permanecem armazenados como eram. */
export function calcularComposicaoCentavos(precoBaseCentavos, valoresInteiros) {
  if (!Number.isSafeInteger(precoBaseCentavos) || precoBaseCentavos < 0 ||
      !Array.isArray(valoresInteiros) || !valoresInteiros.length ||
      valoresInteiros.some(valor => valor !== null && (!Number.isSafeInteger(valor) || valor < 0))) {
    throw new Error('Preços inválidos para composição.');
  }
  // null indica sabor incluído no preço base.
  return Math.round(valoresInteiros.reduce((total, valor) => total + (valor === null ? precoBaseCentavos : valor), 0) / valoresInteiros.length);
}

const idValido = id => typeof id==='string' && /^[a-zA-Z0-9_-]{8,64}$/.test(id);
export function rotaDetalheItem(id) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new Error('Identificador inválido.');
  return `/web/cardapio/${id}/detalhes.html`;
}
export function rotaEditarItem(id) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new Error('Identificador inválido.');
  return `/web/cardapio/${id}/editar.html`;
}
export function resolverRotaWeb(path) {
  if (['/', '/index.html', '/web', '/web/', CARDAPIO_INICIO].includes(path)) return {tipo:'inicio'};
  if (path === CARDAPIO_HOME) return {tipo:'itens'};
  if (path === CARDAPIO_NOVO) return {tipo:'novo'};
  if (path === CARDAPIO_CATEGORIAS) return {tipo:'categorias'};
  const detail = /^\/web\/cardapio\/([a-zA-Z0-9_-]{1,128})\/detalhes\.html$/.exec(path);
  if (detail) return {tipo:'detalhe',id:detail[1]};
  const edit = /^\/web\/cardapio\/([a-zA-Z0-9_-]{1,128})\/editar\.html$/.exec(path);
  return edit ? {tipo:'editar',id:edit[1]} : {tipo:'nao-encontrada'};
}
export function normalizarBusca(value) {
  return String(value ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ');
}
export function nomeValido(value, max=100) {
  return typeof value === 'string' && value.trim().length >= 2 && value.trim().length <= max && !/[\u0000-\u001F]/.test(value);
}
export function precoEmCentavos(value) {
  const text = String(value ?? '').trim().replace(/^R\$\s*/, '');
  if (!/^(?:0|[1-9]\d{0,5})(?:,\d{1,2})?$/.test(text)) return null;
  const [reais,centavos=''] = text.split(',');
  const result = Number(reais)*100 + Number(centavos.padEnd(2,'0'));
  return Number.isSafeInteger(result) && result <= 99999999 ? result : null;
}
/** Máscara financeira em centavos, sem pontos de milhar para manter compatibilidade com o validador.
 * Digitação sequencial: 1 → 0,01; 12 → 0,12; 123 → 1,23. Aceita colagem com R$ e separadores. */
export function mascaraMoeda(valor) {
  if (valor === '') return '';
  const digitos=String(valor??'').replace(/\D/g,'').slice(0,8);
  if (!digitos) return '';
  const centavos=Number(digitos);
  return `${Math.floor(centavos/100)},${String(centavos%100).padStart(2,'0')}`;
}
export function exibirPreco(centavos) {
  return (centavos/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
}
export function precoParaCampo(centavos) {
  return (centavos/100).toFixed(2).replace('.',',');
}
export function novaVariacao(id) {return {id,nome:'',subtitulo:'',imagemUrl:'',preco:'0,00'};}
export function novoItemDaVariacao(id) {return {id,nome:'',descricao:'',imagemUrl:''};}
export function itensVariacaoEmLote(existentes,texto,criarId) {
  if(!Array.isArray(existentes)||typeof texto!=='string'||typeof criarId!=='function')throw new Error('Lista inválida.');
  const nomes=texto.split(/\r?\n/).map(s=>s.trim().replace(/\s+/g,' ')).filter(Boolean);
  if(!nomes.length)throw new Error('Digite um nome por linha.');
  const encontrados=new Map(existentes.map(o=>[normalizarBusca(o.nome),o]));
  const criados=[];const ids=[];let repetidos=0;
  for(const nome of nomes){
    if(nome.length>80||/[\u0000-\u001F]/.test(nome))throw new Error('Cada item deve ter até 80 caracteres.');
    const chave=normalizarBusca(nome);
    if(encontrados.has(chave)){ids.push(encontrados.get(chave).id);repetidos++;continue;}
    if(existentes.length+criados.length>=CARDAPIO_ITENS_COMPARTILHADOS_MAX)throw new Error(`Máximo de ${CARDAPIO_ITENS_COMPARTILHADOS_MAX} itens internos. Nenhum foi incluído.`);
    const novo={...novoItemDaVariacao(criarId()),nome};criados.push(novo);encontrados.set(chave,novo);ids.push(novo.id);
  }
  return {itens:[...existentes,...criados],ids:[...new Set(ids)],criados:criados.length,reutilizados:repetidos};
}
export function validarItensVariacao(itens,variacoes){
  const falhas=[];
  if(!Array.isArray(itens)||itens.length>CARDAPIO_ITENS_COMPARTILHADOS_MAX)return ['Quantidade de itens internos inválida.'];
  const ids=new Set(),nomes=new Set();
  for(const o of itens){
    if(!o||!idValido(o.id)||ids.has(o.id))falhas.push('ID de item interno inválido ou duplicado.');
    ids.add(o?.id);
    if(!nomeValido(o?.nome,80))falhas.push('Nome de item interno deve ter de 2 a 80 caracteres.');
    const nome=normalizarBusca(o?.nome);if(nomes.has(nome))falhas.push('Itens internos com nomes duplicados.');nomes.add(nome);
    if(typeof o?.descricao!=='string'||o.descricao.length>350)falhas.push('Descrição de item interno inválida.');
    if(typeof o?.imagemUrl!=='string'||(o.imagemUrl&&(!/^https:\/\/[^\s]+$/i.test(o.imagemUrl)||o.imagemUrl.length>500)))falhas.push('Imagem de item interno precisa ser HTTPS.');
  }
  for(const v of variacoes||[]){
    if(v.itens===undefined)continue;
    if(!Array.isArray(v.itens)||v.itens.length>CARDAPIO_ITENS_VARIACAO_MAX){falhas.push('Máximo de 80 itens por variação.');continue;}
    const vinculados=new Set();
    for(const li of v.itens){
      if(!li||!ids.has(li.opcaoId)||vinculados.has(li.opcaoId))falhas.push('Vínculo de item interno inválido ou repetido.');
      vinculados.add(li?.opcaoId);
      if(!['incluso','inteiro','acrescimo','fracao'].includes(li?.modo))falhas.push('Modo de preço de item interno inválido.');
      if(['inteiro','acrescimo','fracao'].includes(li?.modo)&&precoEmCentavos(li.valor)===null)falhas.push('Preço de item interno inválido.');
      if(li?.modo==='inteiro' && precoEmCentavos(li.valor)===0)falhas.push('O preço inteiro personalizado precisa ser maior que zero.');
    }
    if(v.itens.length){
      const metodo=v.metodo||'unica', min=v.minimo??1,max=v.maximo??1;
      if(!CARDAPIO_METODOS.includes(metodo)||!Number.isInteger(min)||!Number.isInteger(max)||min<0||min>max||max<1||max>CARDAPIO_UNIDADES_MAX)falhas.push('Limites de escolhas da variação inválidos.');
      if(metodo==='unica'&&max!==1||metodo==='multipla'&&max>v.itens.length && !v.combinacaoAtiva)falhas.push('Limite incompatível com os itens da variação.');
    }
  }
  return falhas;
}
/** Ajusta preços base das pastas selecionadas, sem tocar seus sabores ou demais campos.
 * O salvamento efetivo continua sendo feito pelo formulário principal.
 */
export function alterarPrecosVariacoesEmLote(variacoes,alteracoes) {
  if(!Array.isArray(variacoes)||!Array.isArray(alteracoes)||!alteracoes.length)
    throw new Error('Selecione pelo menos uma variação.');
  const ids=new Set(variacoes.map(v=>v.id));
  const alterados=new Map();
  for(const entrada of alteracoes){
    if(!entrada||!ids.has(entrada.id)||alterados.has(entrada.id))
      throw new Error('Seleção de variações inválida, repetida ou não encontrada.');
    const centavos=precoEmCentavos(entrada.preco);
    if(centavos===null)throw new Error('Informe um preço base válido para cada variação selecionada.');
    alterados.set(entrada.id,precoParaCampo(centavos));
  }
  return variacoes.map(v=>alterados.has(v.id)?{...v,preco:alterados.get(v.id)}:v);
}

/** Edição em lote restrita a UMA pasta de variação e ao rascunho local.
 * Não muda preços base, nomes/fotos compartilhados nem outras variações.
 * A persistência ocorre somente no salvamento geral do Cardápio.
 */
export function editarItensVariacaoEmLote(variacoes,itens,variacaoId,ids,acao,preco='') {
  if(!Array.isArray(variacoes)||!Array.isArray(itens)||!Array.isArray(ids)||!ids.length)
    throw new Error('Selecione pelo menos um item da variação.');
  const alvo=variacoes.find(v=>v.id===variacaoId);
  if(!alvo)throw new Error('Variação não encontrada.');
  const selecionados=new Set(ids);
  const vinculados=new Set((alvo.itens||[]).map(li=>li.opcaoId));
  if(selecionados.size!==ids.length||[...selecionados].some(id=>!vinculados.has(id)))
    throw new Error('A seleção contém itens duplicados ou externos à variação.');
  if(!['definir-preco','usar-preco-base','remover'].includes(acao))
    throw new Error('Escolha uma alteração válida.');
  if(acao==='definir-preco' && !(precoEmCentavos(preco)>0))
    throw new Error('Informe um preço inteiro válido e maior que zero.');
  const valor=acao==='definir-preco'?precoParaCampo(precoEmCentavos(preco)):undefined;
  const novos=variacoes.map(v=>{
    if(v.id!==variacaoId)return v;
    const proximos=acao==='remover'
      ? (v.itens||[]).filter(li=>!selecionados.has(li.opcaoId))
      : (v.itens||[]).map(li=>!selecionados.has(li.opcaoId)?li:
          acao==='definir-preco'?{...li,modo:'inteiro',valor}:{...li,modo:'incluso',valor:undefined});
    const modo=proximos.some(li=>li.modo!=='incluso')?'composicao':'fixo';
    // Quando não há combinação, múltipla escolha não pode exigir mais opções do que restaram.
    const ajuste=(acao==='remover'&&!v.combinacaoAtiva&&v.metodo==='multipla'&&proximos.length)
      ? {maximo:Math.min(v.maximo??1,proximos.length),
         minimo:Math.min(v.minimo??1,Math.min(v.maximo??1,proximos.length))}:{};
    return {...v,itens:proximos,precoModo:modo,...ajuste};
  });
  // Apenas apaga o cadastro-base se ele não for utilizado em nenhuma outra variação.
  const usados=new Set(novos.flatMap(v=>(v.itens||[]).map(li=>li.opcaoId)));
  const novosItens=acao==='remover'?itens.filter(o=>usados.has(o.id)):itens;
  const falhas=[...validarVariacoes(novos),...validarItensVariacao(novosItens,novos)];
  if(falhas.length)throw new Error(falhas[0]);
  return {variacoes:novos,itens:novosItens,quantidade:selecionados.size};
}

/** Busca local de sabores/itens por nome ou descrição em TODAS as variações.
 * Cada vínculo é uma ocorrência independente, mesmo quando o item canônico é igual.
 */
export function buscarOcorrenciasDeItens(variacoes,itens,termo='') {
  if(!Array.isArray(variacoes)||!Array.isArray(itens))return [];
  const mapa=new Map(itens.map(item=>[item.id,item]));
  const busca=normalizarBusca(termo);
  return variacoes.flatMap(v=>(v.itens||[]).flatMap(link=>{
    const item=mapa.get(link.opcaoId);
    if(!item||!normalizarBusca(`${item.nome} ${item.descricao||''}`).includes(busca))return [];
    return [{chave:JSON.stringify([v.id,item.id]),variacaoId:v.id,opcaoId:item.id,
      variacaoNome:v.nome,variacaoPreco:v.preco,itemNome:item.nome,itemDescricao:item.descricao||'',link}];
  }));
}

/** Edição de preços de ocorrências em várias pastas numa só operação de rascunho.
 * Um sabor pode ter modo/preço independente em Pizza M, G e F.
 * Nunca altera o preço base das pastas, o cadastro canônico ou outras ocorrências.
 */
export function editarOcorrenciasDeItensEmLote(variacoes,itens,ocorrencias,acao,preco='') {
  if(!Array.isArray(variacoes)||!Array.isArray(itens)||!Array.isArray(ocorrencias)||!ocorrencias.length)
    throw new Error('Selecione pelo menos um item das variações.');
  if(!['definir-preco','usar-preco-base'].includes(acao))throw new Error('Escolha uma alteração válida.');
  const centavos=acao==='definir-preco'?precoEmCentavos(preco):null;
  if(acao==='definir-preco'&&!(centavos>0))throw new Error('Informe um preço inteiro válido e maior que zero.');
  const mapa=new Map(variacoes.map(v=>[v.id,v]));
  const itensExistentes=new Set(itens.map(o=>o.id));
  const alteracoes=new Map();
  const chaves=new Set();
  for(const ocorrencia of ocorrencias){
    const v=mapa.get(ocorrencia?.variacaoId);
    const opcaoId=ocorrencia?.opcaoId;
    const chave=JSON.stringify([ocorrencia?.variacaoId,opcaoId]);
    if(!v||!itensExistentes.has(opcaoId)||!(v.itens||[]).some(li=>li.opcaoId===opcaoId)||chaves.has(chave))
      throw new Error('Seleção de itens inválida, duplicada ou externa às variações.');
    chaves.add(chave);
    if(!alteracoes.has(v.id))alteracoes.set(v.id,new Set());
    alteracoes.get(v.id).add(opcaoId);
  }
  const valor=acao==='definir-preco'?precoParaCampo(centavos):undefined;
  const novas=variacoes.map(v=>{
    const ids=alteracoes.get(v.id);
    if(!ids)return v;
    const proximos=(v.itens||[]).map(li=>!ids.has(li.opcaoId)?li:acao==='definir-preco'
      ?{...li,modo:'inteiro',valor}:{...li,modo:'incluso',valor:undefined});
    return {...v,itens:proximos,precoModo:proximos.some(li=>li.modo!=='incluso')?'composicao':'fixo'};
  });
  const falhas=[...validarVariacoes(novas),...validarItensVariacao(itens,novas)];
  if(falhas.length)throw new Error(falhas[0]);
  return {variacoes:novas,itens,quantidade:chaves.size};
}

export function itensVariacaoParaSalvar(itens){return itens.map(o=>({id:o.id,nome:o.nome.trim(),descricao:o.descricao.trim(),imagemUrl:o.imagemUrl.trim()}));}
export function itensVariacaoParaEdicao(itens){return Array.isArray(itens)?itens.map(o=>({...o,descricao:o.descricao||'',imagemUrl:o.imagemUrl||''})):[];}

export function novaPergunta(id) {
  return {id,titulo:'',obrigatoria:false,metodo:'unica',minimo:0,maximo:1,opcoes:[]};
}
export function novaOpcao(id) { return {id,nome:'',descricao:'',acrescimo:'0,00',imagemUrl:''}; }
/** Cadastro rápido de dezenas de alternativas, sem apagar ou duplicar as existentes. */
export function incluirOpcoesEmLote(opcoes, texto, criarId) {
  if(!Array.isArray(opcoes) || typeof texto!=='string' || typeof criarId!=='function')throw new Error('Lista de opções inválida.');
  const linhas=texto.split(/\r?\n/).map(t=>t.trim().replace(/\s+/g,' ')).filter(Boolean);
  if(!linhas.length)throw new Error('Digite pelo menos uma opção, uma por linha.');
  if(linhas.some(nome=>nome.length>80 || /[\u0000-\u001F]/.test(nome)))throw new Error('Cada opção deve ter até 80 caracteres.');
  const usadas=new Set(opcoes.map(o=>normalizarBusca(o.nome)));
  const adicionadas=[];let ignoradas=0;
  for(const nome of linhas){
    const chave=normalizarBusca(nome);
    if(usadas.has(chave)){ignoradas++;continue;}
    if(opcoes.length+adicionadas.length>=CARDAPIO_OPCOES_MAX)throw new Error(`Máximo de ${CARDAPIO_OPCOES_MAX} opções por pergunta. Nenhuma foi adicionada.`);
    usadas.add(chave);adicionadas.push({...novaOpcao(criarId()),nome});
  }
  return {opcoes:[...opcoes,...adicionadas],adicionadas:adicionadas.length,ignoradas};
}
/** Uniformiza quantidades quando se troca o método ou a obrigatoriedade. */
export function ajustarRegrasPergunta(pergunta, alteracoes) {
  const p={...pergunta,...alteracoes};
  if (p.metodo==='unica') return {...p,minimo:p.obrigatoria?1:0,maximo:1};
  const teto=CARDAPIO_UNIDADES_MAX;
  const maximo=Math.max(1,Math.min(Number.isInteger(p.maximo)?p.maximo:1,teto));
  const minimo=p.obrigatoria?Math.max(1,Math.min(Number.isInteger(p.minimo)?p.minimo:1,maximo)):0;
  return {...p,minimo,maximo};
}
export function validarPerguntas(perguntas, modalidade='variavel') {
  const erros={};
  if (!Array.isArray(perguntas) || perguntas.length>CARDAPIO_PERGUNTAS_MAX) return {geral:`Limite de ${CARDAPIO_PERGUNTAS_MAX} perguntas por item.`};
  const ids=new Set();
  perguntas.forEach((p,i)=>{
    const titulo=typeof p?.titulo==='string'?p.titulo.trim():'';
    if (!p || !idValido(p.id) || ids.has(p.id)) {erros[`p-${i}`]='Identificador de pergunta inválido ou duplicado.';return;}
    ids.add(p.id);
    const falhas=[];
    if (!nomeValido(titulo,100)) falhas.push('Informe a pergunta com 2 a 100 caracteres.');
    if(p.subtitulo!==undefined&&(typeof p.subtitulo!=='string'||p.subtitulo.length>160))falhas.push('Subtítulo do complemento inválido.');
    if (typeof p.obrigatoria!=='boolean' || !CARDAPIO_METODOS.includes(p.metodo)) falhas.push('Método ou obrigatoriedade inválida.');
    if (!Array.isArray(p.opcoes) || p.opcoes.length<1 || p.opcoes.length>CARDAPIO_OPCOES_MAX) falhas.push(`Cadastre de 1 a ${CARDAPIO_OPCOES_MAX} opções.`);
    if (!Number.isInteger(p.minimo) || !Number.isInteger(p.maximo) || p.maximo<1 || p.minimo<0 || p.minimo>p.maximo) falhas.push('Revise os limites mínimo e máximo.');
    if (p.obrigatoria && p.minimo<1 || !p.obrigatoria && p.minimo!==0) falhas.push('Pergunta obrigatória deve exigir pelo menos 1; opcional deve ter mínimo 0.');
    if (p.metodo==='unica' && p.maximo!==1 || p.maximo>CARDAPIO_UNIDADES_MAX)
      falhas.push('O máximo por pedido não é compatível com o método de escolha.');
    if (Array.isArray(p.opcoes)) {
      const opcaoIds=new Set(),nomes=new Set();
      p.opcoes.forEach((o,j)=>{
        if (!o || !idValido(o.id) || opcaoIds.has(o.id)) {falhas.push(`Opção ${j+1}: identificador inválido ou repetido.`);return;}
        opcaoIds.add(o.id);
        const nome=typeof o.nome==='string'?o.nome.trim():'';
        if (!nome || nome.length>80 || /[\u0000-\u001F]/.test(nome)) falhas.push(`Opção ${j+1}: informe nome de 1 a 80 caracteres.`);
        const key=normalizarBusca(nome);
        if (nomes.has(key)) falhas.push(`Opção ${j+1}: nome repetido.`);
        nomes.add(key);
        if (o.descricao!==undefined && (typeof o.descricao!=='string' || o.descricao.length>160 || /[\u0000-\u001F]/.test(o.descricao))) falhas.push(`Opção ${j+1}: descrição breve inválida.`);
        if (precoEmCentavos(o.acrescimo)===null) falhas.push(`Opção ${j+1}: acréscimo inválido.`);
        if (o.imagemUrl!==undefined && (typeof o.imagemUrl!=='string'||(o.imagemUrl.trim()&&(!/^https:\/\/[^\s]+$/i.test(o.imagemUrl.trim())||o.imagemUrl.trim().length>500)))) falhas.push(`Opção ${j+1}: URL HTTPS da imagem inválida.`);
      });
    }
    if (p.grupoId!==undefined && !idValido(p.grupoId)) falhas.push('Grupo compartilhado inválido.');
    if (p.syncGrupo!==undefined && !['novo','atualizar'].includes(p.syncGrupo)) falhas.push('Alteração de compartilhamento inválida.');
    if (p.regrasVariacao!==undefined && (typeof p.regrasVariacao!=='object' || Array.isArray(p.regrasVariacao) || !p.regrasVariacao)) falhas.push('Regras de variação inválidas.');
    if (falhas.length) erros[p.id]=falhas.join(' ');
  });
  return erros;
}
export function perguntasParaSalvar(perguntas, modalidade='variavel') {
  const erros=validarPerguntas(perguntas, modalidade);
  if (Object.keys(erros).length) throw new Error('Revise as perguntas de personalização.');
  return perguntas.map(p=>({id:p.id,titulo:p.titulo.trim().replace(/\s+/g,' '),...(p.subtitulo?{subtitulo:p.subtitulo.trim()}:{}),obrigatoria:p.obrigatoria,
    metodo:p.metodo,minimo:p.minimo,maximo:p.maximo,
    opcoes:p.opcoes.map(o=>({id:o.id,nome:o.nome.trim().replace(/\s+/g,' '),...(o.descricao?.trim()?{descricao:o.descricao.trim()}:{}),acrescimoCentavos:precoEmCentavos(o.acrescimo),...(o.imagemUrl?.trim()?{imagemUrl:o.imagemUrl.trim()}: {})})),
    ...(p.grupoId?{grupoId:p.grupoId}:{}),
    ...(p.regrasVariacao && Object.keys(p.regrasVariacao).length?{regrasVariacao:regrasVariacaoParaSalvar(p.regrasVariacao)}:{})}));
}
/** Documentos antigos da 3.1 não possuem perguntas. */
export function perguntasParaEdicao(perguntas) {
  if (!Array.isArray(perguntas)) return [];
  return perguntas.map(p=>({id:p.id,titulo:p.titulo,...(p.subtitulo?{subtitulo:p.subtitulo}:{}),obrigatoria:p.obrigatoria,metodo:p.metodo,
    minimo:p.minimo,maximo:p.maximo,
    opcoes:Array.isArray(p.opcoes)?p.opcoes.map(o=>({id:o.id,nome:o.nome,descricao:o.descricao||'',acrescimo:precoParaCampo(o.acrescimoCentavos),imagemUrl:o.imagemUrl||''})):[],
    ...(p.grupoId?{grupoId:p.grupoId}:{}),
    ...(p.regrasVariacao?{regrasVariacao:regrasVariacaoParaEdicao(p.regrasVariacao)}:{})}));
}
export function validarItem(draft, modalidade=modalidadeDoItem(draft)) {
  const erros = {};
  if (!CARDAPIO_TIPOS.includes(draft.tipo)) erros.tipo = 'Escolha Item Menu ou Item Produto.';
  if (!CARDAPIO_MODALIDADES.includes(modalidade)) erros.variacoes = 'Formato de venda inválido.';
  if (modalidade === 'variavel' && !(draft.variacoes||[]).length) erros.variacoes = 'Adicione pelo menos uma variação com seu preço base.';
  if (modalidade === 'unico' && (draft.variacoes||[]).length) erros.variacoes = 'Item único não pode conter variações.';
  if (!nomeValido(draft.nome,120)) erros.nome = 'Informe um nome de 2 a 120 caracteres.';
  if (typeof draft.descricao !== 'string' || draft.descricao.trim().length > 500) erros.descricao = 'Descrição limitada a 500 caracteres.';
  if (typeof draft.categoriaId !== 'string' || !/^(?:[a-zA-Z0-9_-]{1,128})$/.test(draft.categoriaId) && draft.categoriaId !== '') erros.categoriaId = 'Categoria inválida.';
  if (modalidade === 'unico' && precoEmCentavos(draft.preco) === null) erros.preco = 'Informe um valor válido, por exemplo 25,90.';
  if (typeof draft.imagemUrl !== 'string' || (draft.imagemUrl.trim() && (!/^https:\/\/[^\s]+$/i.test(draft.imagemUrl.trim()) || draft.imagemUrl.trim().length > 500))) erros.imagemUrl = 'Informe uma URL HTTPS de até 500 caracteres.';
  if (draft.formacaoPreco!==undefined && (draft.tipo!=='produto' || validarFormacaoPreco(draft.formacaoPreco))) erros.preco='Formação de preço inválida ou indisponível para Item Menu.';
  if (draft.tipo === 'produto' && draft.codigoBarras.trim() && !/^\d{8,14}$/.test(draft.codigoBarras.trim())) erros.codigoBarras = 'Informe de 8 a 14 dígitos ou deixe vazio.';
  if (validarItensVariacao(draft.opcoesVariacao||[],draft.variacoes||[]).length) erros.variacoes='Revise os itens e as regras de escolha das variações.';
  if (Object.keys(validarPerguntas(draft.perguntas,modalidade)).length) erros.perguntas='Revise as perguntas e opções destacadas.';
  if (JSON.stringify(draft).length>350000) erros.perguntas='Configuração grande demais. Reduza as opções e os ajustes por tamanho.';
  const falhasVariacoes=validarVariacoes(draft.variacoes||[],draft.perguntas||[]);
  if (falhasVariacoes.length) erros.variacoes=falhasVariacoes.join(' ');
  return erros;
}
export function cadastroVazio() {
  return {tipo:'menu',nome:'',categoriaId:'',descricao:'',preco:'',codigoBarras:'',imagemUrl:'',perguntas:[],variacoes:[],opcoesVariacao:[]};
}
export function categoriaValida(nome) { return nomeValido(nome,60); }

/** 3.3: variações pertencem ao item; dados compartilhados da pergunta são separados das regras locais. */
export function validarVariacoes(variacoes,perguntas=[]) {
  const falhas=[];
  if(!Array.isArray(variacoes) || variacoes.length>CARDAPIO_VARIACOES_MAX)return [`Máximo de ${CARDAPIO_VARIACOES_MAX} variações.`];
  const ids=new Set(),nomes=new Set();
  for(const v of variacoes) {
    if(!v || !idValido(v.id) || ids.has(v.id))falhas.push('Variação com ID inválido ou repetido.');
    if(v?.id)ids.add(v.id);
    if(!nomeValido(v?.nome,45))falhas.push('Informe nome de variação com 2 a 45 caracteres.');
    const chave=normalizarBusca(v?.nome);
    if(nomes.has(chave))falhas.push('Há variações com o mesmo nome.');
    nomes.add(chave);
    if(precoEmCentavos(v?.preco)===null)falhas.push(`Preço inválido na variação ${v?.nome||''}.`);
    if(v?.subtitulo!==undefined && (typeof v.subtitulo!=='string' || v.subtitulo.length>120 || /[\u0000-\u001F]/.test(v.subtitulo)))falhas.push('Subtítulo da variação inválido (máximo de 120 caracteres).');
    if(v?.imagemUrl!==undefined && (typeof v.imagemUrl!=='string' || (v.imagemUrl.trim() && (!/^https:\/\/[^\s]+$/i.test(v.imagemUrl.trim()) || v.imagemUrl.trim().length>500))))falhas.push('URL HTTPS da imagem da variação inválida.');
    if(v?.precoModo!==undefined && !['fixo','composicao'].includes(v.precoModo))falhas.push('Modo de preço da variação inválido.');
    if(v?.combinacaoAtiva!==undefined && typeof v.combinacaoAtiva!=='boolean')falhas.push('Combinação inválida nesta variação.');
    if(v?.combinacaoAtiva===true && (!Number.isInteger(v.maximoCombinacao)||v.maximoCombinacao<2||v.maximoCombinacao>8 || !['multipla','contador'].includes(v.metodo) || v.maximo!==v.maximoCombinacao || v.minimo!==1)) falhas.push('Revise o máximo de opções para combinação nesta variação.');
    if(v?.maximoCombinacao!==undefined && (!Number.isInteger(v.maximoCombinacao)||v.maximoCombinacao<2||v.maximoCombinacao>8))falhas.push('Máximo de combinação inválido.');
    if(v?.formacaoPreco!==undefined && validarFormacaoPreco(v.formacaoPreco))falhas.push('Formação de preço da variação inválida.');
  }
  for(const p of perguntas) {
    const regras=p?.regrasVariacao||{};
    if(Object.keys(regras).length>CARDAPIO_VARIACOES_MAX || Object.keys(regras).some(id=>!ids.has(id)))falhas.push(`Variação inexistente na pergunta ${p?.titulo||''}.`);
    for(const [id,r] of Object.entries(regras)) {
      if(!r || typeof r!=='object' || Array.isArray(r)) {falhas.push('Regras inválidas por variação.');continue;}
      const limite=r.maximo ?? p.maximo;
      const ativos=p.opcoes.filter(o=>r.opcoes?.[o.id]?.modo!=='indisponivel').length;
      if(r.maximo!==undefined && (!Number.isInteger(r.maximo)||r.maximo<1||r.maximo>CARDAPIO_UNIDADES_MAX))falhas.push('Limite inválido na variação.');
      if(limite<p.minimo || (p.metodo==='unica'&&limite!==1) || (p.metodo==='multipla'&&limite>ativos))falhas.push(`Limites ou opções incompatíveis em ${p.titulo}.`);
      if(p.obrigatoria&&ativos<1)falhas.push(`Nenhuma opção disponível para pergunta obrigatória ${p.titulo}.`);
      const oids=new Set(p.opcoes.map(o=>o.id));
      for(const [oid,conf] of Object.entries(r.opcoes||{})) {
        if(!oids.has(oid)||!conf||!MODOS_VARIACAO.includes(conf.modo))falhas.push('Opção ou regra por variação inválida.');
        if(['acrescimo','fracao'].includes(conf?.modo)&&precoEmCentavos(conf.valor)===null)falhas.push('Valor inválido por variação.');
      }
    }
  }
  return falhas;
}
export function variacoesParaSalvar(variacoes) {
  if(validarVariacoes(variacoes).length)throw new Error('Revise as variações.');
  return variacoes.map(v=>({id:v.id,nome:v.nome.trim(),subtitulo:(v.subtitulo||'').trim(),imagemUrl:(v.imagemUrl||'').trim(),precoCentavos:precoEmCentavos(v.preco),
    ...(v.precoModo?{precoModo:v.precoModo}:{}),...(v.metodo?{metodo:v.metodo}:{}),
    ...(v.combinacaoAtiva?{combinacaoAtiva:true,maximoCombinacao:v.maximoCombinacao}:{}),
    ...(v.formacaoPreco?{formacaoPreco:v.formacaoPreco}:{}),
    ...(v.minimo!==undefined?{minimo:v.minimo}:{}),...(v.maximo!==undefined?{maximo:v.maximo}:{}),
    ...(v.itens?{itens:v.itens.map(o=>({opcaoId:o.opcaoId,modo:o.modo,...(['inteiro','acrescimo','fracao'].includes(o.modo)?{valorCentavos:precoEmCentavos(o.valor)}:{})}))}:{}),
  }));
}
export function variacoesParaEdicao(variacoes) {
  return Array.isArray(variacoes)?variacoes.map(v=>({id:v.id,nome:v.nome,subtitulo:v.subtitulo||'',imagemUrl:v.imagemUrl||'',preco:precoParaCampo(v.precoCentavos),
    ...(v.precoModo?{precoModo:v.precoModo}:{}),...(v.metodo?{metodo:v.metodo}:{}),
    ...(v.combinacaoAtiva?{combinacaoAtiva:true,maximoCombinacao:v.maximoCombinacao}:{}),
    ...(v.formacaoPreco?{formacaoPreco:v.formacaoPreco}:{}),
    ...(v.minimo!==undefined?{minimo:v.minimo}:{}),...(v.maximo!==undefined?{maximo:v.maximo}:{}),
    ...(v.itens?{itens:v.itens.map(o=>({opcaoId:o.opcaoId,modo:o.modo,...(['inteiro','acrescimo','fracao'].includes(o.modo)?{valor:precoParaCampo(o.valorCentavos)}:{})}))}:{}),
  })):[];
}
export function regrasVariacaoParaSalvar(regras) {
  return Object.fromEntries(Object.entries(regras).map(([id,r])=>[id,{
    ...(r.maximo!==undefined?{maximo:r.maximo}:{}),
    opcoes:Object.fromEntries(Object.entries(r.opcoes||{}).filter(([,o])=>o.modo!=='padrao').map(([oid,o])=>[oid,{
      modo:o.modo,...(['acrescimo','fracao'].includes(o.modo)?{valorCentavos:precoEmCentavos(o.valor)}:{})}]))
  }]));
}
export function regrasVariacaoParaEdicao(regras) {
  return Object.fromEntries(Object.entries(regras).map(([id,r])=>[id,{
    ...(r.maximo!==undefined?{maximo:r.maximo}:{}),
    opcoes:Object.fromEntries(Object.entries(r.opcoes||{}).map(([oid,o])=>[oid,{
      modo:o.modo,...(['acrescimo','fracao'].includes(o.modo)?{valor:precoParaCampo(o.valorCentavos)}:{})}]))
  }]));
}
export function limparRegrasVariacoes(perguntas,variacoes) {
  const ids=new Set(variacoes.map(v=>v.id));
  return perguntas.map(p=>({...p,regrasVariacao:Object.fromEntries(Object.entries(p.regrasVariacao||{})
    .filter(([id])=>ids.has(id)).map(([id,r])=>[id,{...r,opcoes:Object.fromEntries(Object.entries(r.opcoes||{})
      .filter(([oid])=>p.opcoes.some(o=>o.id===oid)))}]))}));
}
export function basePergunta(p){const {regrasVariacao,grupoId,syncGrupo,...base}=p;return base;}
export function copiarPerguntaReutilizavel(p,id,ligada=false,grupoId) {
  return {...basePergunta(p),id,...(ligada&&grupoId?{grupoId}:{}),regrasVariacao:{}};
}
export function resolverPerguntasCompartilhadas(perguntas,grupos) {
  return perguntas.map(p=>{
    const fonte=p.grupoId?grupos[p.grupoId]:null;
    if(!fonte)return p;
    const v=basePergunta(fonte);
    const atual={...v,id:p.id,grupoId:p.grupoId,regrasVariacao:p.regrasVariacao||{}};
    return limparRegrasVariacoes([atual],Object.keys(atual.regrasVariacao).map(id=>({id})))[0];
  });
}

/** 3.5C — Pausa somente hoje, independente dos bloqueios manuais. Os valores
 * são dia local + fuso IANA, sem cron, sem escrever no Firestore para expirar.
 * O dia é o da desativação: após a virada local, a pausa deixa de valer.
 * CUIDADO: o módulo Pedidos deverá fazer sua própria validação com relógio
 * confiável no backend, não confiar apenas no Date do navegador. */
export const FUSOS_CARDAPIO = Object.freeze([
  'America/Rio_Branco','America/Manaus','America/Porto_Velho','America/Boa_Vista',
  'America/Cuiaba','America/Campo_Grande','America/Sao_Paulo','America/Belem',
  'America/Fortaleza','America/Noronha',
]);
export function diaNoFuso(data,fuso){
  if(!FUSOS_CARDAPIO.includes(fuso))throw new Error('Confirme o fuso horário do estabelecimento.');
  const partes=new Intl.DateTimeFormat('en-US',{timeZone:fuso,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(data);
  const valor=tipo=>partes.find(v=>v.type===tipo)?.value;
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}
function pausaVigente(valor,agora){
  if(typeof valor!=='string')return false;
  const partes=/^(\d{4}-\d{2}-\d{2})\|(America\/[A-Za-z_]+)$/.exec(valor);
  if(!partes||!FUSOS_CARDAPIO.includes(partes[2]))return false;
  return diaNoFuso(agora,partes[2])<=partes[1];
}
function campoEChave(alvo){
  if(alvo.tipo==='item')return ['item','item'];
  if(alvo.tipo==='variacao')return ['variacoes',alvo.id];
  if(alvo.tipo==='sabor')return ['sabores',`${alvo.paiId}:${alvo.id}`];
  if(alvo.tipo==='complemento')return ['complementos',alvo.id];
  if(alvo.tipo==='opcaoComplemento')return ['opcoesComplemento',`${alvo.paiId}:${alvo.id}`];
  throw new Error('Alvo de disponibilidade desconhecido.');
}
function temporalAtivo(d,alvo,agora){
  const [campo,chave]=campoEChave(alvo);
  const tmp=d.temporarias||{};
  return pausaVigente(campo==='item'?tmp.item:tmp[campo]?.[chave],agora);
}

/** Manual e temporário são independentes, e pais não modificam descendentes. */
export function statusDisponibilidade(estado, alvo, agora=new Date()) {
  const d=estado||{};
  const lista=(campo,id)=>!Array.isArray(d[campo])||!d[campo].includes(id);
  const item=d.item!==false&&!temporalAtivo(d,{tipo:'item'},agora);
  const [campo,chave]=campoEChave(alvo);
  const proprio=alvo.tipo==='item'?item
    :lista(campo,chave)&&!temporalAtivo(d,alvo,agora);
  const pai=alvo.tipo==='sabor'?lista('variacoes',alvo.paiId)&&!temporalAtivo(d,{tipo:'variacao',id:alvo.paiId},agora)
    :alvo.tipo==='opcaoComplemento'?lista('complementos',alvo.paiId)&&!temporalAtivo(d,{tipo:'complemento',id:alvo.paiId},agora):true;
  return {proprio,efetivo:proprio&&item&&pai,herdado:proprio&&(!item||!pai)};
}

function alvoDeDisponibilidadeValido(item, alvo) {
  const variacoes=item.variacoes||[];
  const complementos=item.perguntas||[];
  if(alvo.tipo==='item')return true;
  if(alvo.tipo==='variacao')return variacoes.some(v=>v.id===alvo.id);
  if(alvo.tipo==='sabor')return variacoes.some(v=>v.id===alvo.paiId&&(v.itens||[]).some(o=>o.opcaoId===alvo.id));
  if(alvo.tipo==='complemento')return complementos.some(p=>p.id===alvo.id);
  if(alvo.tipo==='opcaoComplemento')return complementos.some(p=>p.id===alvo.paiId&&(p.opcoes||[]).some(o=>o.id===alvo.id));
  return false;
}

/** Transação pontual: expiração não remove nada e é avaliada no momento da leitura.
 * Em nova alteração, datas expiradas são limpas oportunisticamente. */
export function alterarDisponibilidadeLocal(item,alvos,ativo,modo='manual',fuso='',agora=new Date()) {
  if(typeof ativo!=='boolean'||!Array.isArray(alvos)||!alvos.length||alvos.length>640||!['manual','hoje'].includes(modo))
    throw new Error('Seleção de disponibilidade inválida.');
  if(!ativo&&modo==='hoje'&&!FUSOS_CARDAPIO.includes(fuso))
    throw new Error('Confirme o fuso horário do estabelecimento antes de pausar somente hoje.');
  const anterior=item.disponibilidade||{};
  const listas={variacoes:new Set(anterior.variacoes||[]),sabores:new Set(anterior.sabores||[]),
    complementos:new Set(anterior.complementos||[]),opcoesComplemento:new Set(anterior.opcoesComplemento||[])};
  let principal=anterior.item!==false;
  const tmp={item:anterior.temporarias?.item};
  for(const campo of ['variacoes','sabores','complementos','opcoesComplemento']){
    tmp[campo]=Object.fromEntries(Object.entries(anterior.temporarias?.[campo]||{}).filter(([,dia])=>pausaVigente(dia,agora)));
  }
  if(!pausaVigente(tmp.item,agora))delete tmp.item;
  const hoje=!ativo&&modo==='hoje'?`${diaNoFuso(agora,fuso)}|${fuso}`:null;
  for(const alvo of alvos){
    if(!alvoDeDisponibilidadeValido(item,alvo))throw new Error('Esta opção não pertence mais ao item. Atualize os detalhes.');
    const [campo,chave]=campoEChave(alvo);
    if(campo==='item'){
      principal=ativo||Boolean(hoje);
      if(hoje)tmp.item=hoje;else delete tmp.item;
    }else{
      // Uma nova decisão sobre o mesmo alvo substitui a anterior;
      // nenhum descendente nem biblioteca é modificado.
      if(ativo||hoje)listas[campo].delete(chave);else listas[campo].add(chave);
      if(hoje)tmp[campo][chave]=hoje;else delete tmp[campo][chave];
    }
  }
  const temporarias={...Object.fromEntries(['variacoes','sabores','complementos','opcoesComplemento']
    .filter(campo=>Object.keys(tmp[campo]).length>0).map(campo=>[campo,tmp[campo]])),...(tmp.item?{item:tmp.item}:{})};
  return {item:principal,variacoes:[...listas.variacoes].sort(),sabores:[...listas.sabores].sort(),
    complementos:[...listas.complementos].sort(),opcoesComplemento:[...listas.opcoesComplemento].sort(),
    ...(Object.keys(temporarias).length?{temporarias}:{})};
}

/** Próxima virada local: um único timer na UI, sem consultar o Firestore. */
export function proximaViradaDisponibilidade(estados,agora=Date.now()){
  const fusos=new Set();
  for(const estado of estados){
    const t=estado?.temporarias||{};
    const valores=[t.item,...['variacoes','sabores','complementos','opcoesComplemento'].flatMap(k=>Object.values(t[k]||{}))];
    for(const v of valores){
      if(typeof v!=='string')continue;
      const p=/^(\d{4}-\d{2}-\d{2})\|(America\/[A-Za-z_]+)$/.exec(v);
      if(p&&FUSOS_CARDAPIO.includes(p[2])&&pausaVigente(v,new Date(agora)))fusos.add(p[2]);
    }
  }
  let proxima=null;
  for(const fuso of fusos){
    const hoje=diaNoFuso(new Date(agora),fuso);
    let inicio=agora,fim=agora+49*3600000;
    for(let i=0;i<44&&fim-inicio>1000;i++){
      const meio=Math.floor((inicio+fim)/2);
      if(diaNoFuso(new Date(meio),fuso)===hoje)inicio=meio;else fim=meio;
    }
    if(proxima===null||fim<proxima)proxima=fim;
  }
  return proxima;
}
