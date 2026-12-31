import {dadosFreteAvulsoValidos} from '../../../../apps/web/src/modules/delivery/frete-pedido.model.mjs';
import {dadosLojaValidos} from './configuracoes.mjs';
import {formatarEndereco,validarLocalizacao,UFS} from '../../../../apps/web/src/modules/configuracoes/configuracoes.model.mjs';
import {FalhaPedido} from './operacao.mjs';
import {avaliarPermissaoPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {permissoesDoVinculo,permissaoConcedida} from '../../../../apps/web/src/modules/usuarios/permissoes.model.mjs';
import {CONFIG_INICIAL,validarConfig,validarBairro,normalizarDelivery,sugerirFrete,aceitarCorrida,agruparCorridasProprias,desagruparCorridasProprias,concluirEntregaPropria,registrarOcorrenciaPropria,cancelarEntregaGestao,recalcularBairros} from '../../../../apps/web/src/modules/delivery/delivery.model.mjs';
import {lerPedidoCancelamentoEntrega,planejarCancelamentoPedidoEntrega} from './cancelamento-entrega.mjs';
export function estadoFinanceiroDaEntrega(pedido){
 const situacao=pedido?.pagamento?.situacao;
 if(situacao==='estornado')return 'estornado';
 if(situacao==='confirmado'||situacao==='pago')return pedido.situacao==='cancelado'?'estorno_pendente':'pago';
 return situacao==='a_confirmar'||situacao==='nao_pago'?'a_receber':null;
}
export const ROTA_DELIVERY='/v2/delivery';
const ID=/^[A-Za-z0-9_-]{1,128}$/, PEDIDO=/^p_[a-f0-9]{48}$/;
const erro=(s,m)=>new FalhaPedido(s,m,'delivery');
const id=v=>typeof v==='string'&&ID.test(v);
const keys=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===ks.split(',').sort().join(',');
const texto=(v,n)=>typeof v==='string'&&v.length<=n;
const acoes={cotar:'',listar:'',fretes:'fretes.consultar',bairro:'fretes.gerenciar',mapear:'fretes.mapear','resolver-origem':'fretes.mapear',reajustar:'fretes.reajustar',aceitar:'corridas.aceitar',agrupar:'corridas.agrupar',desagrupar:'corridas.agrupar',entregar:'corridas.finalizar',ocorrencia:'corridas.ocorrencias',cancelar:'entregas.cancelar',relatorio:'entregas.consultar'};
const camposB='id,nome,distancia,valor,tempoMin,tempoMax,ativo,minimo,gratisAcima,origem';
const camposC='raio,base,incluidos,adicional,gratisAte,maximo,tempoMin,tempoMax,minutosKm';
const validoB=b=>keys(b,camposB)&&id(b.id)&&texto(b.nome,80)&&texto(b.origem,80)&&typeof b.ativo==='boolean'&&validarBairro(b,[])&&b.distancia<=100&&b.tempoMax<=1440&&[b.valor,b.minimo,b.gratisAcima].every(n=>n<=99999999);
const validoC=c=>keys(c,camposC)&&validarConfig(c)&&c.tempoMax<=1440&&c.minutosKm<=120&&[c.base,c.adicional,c.maximo??0].every(n=>n<=99999999);
export function validarDelivery(p){
 const extras={cotar:'atendimento,subtotalCentavos'+(p?.avulso!==undefined?',avulso':''),listar:'visao',fretes:'',bairro:'revisao,bairro'+(p?.revisaoOrigem!==undefined?',revisaoOrigem':''),mapear:'revisao,config,bairros'+(p?.revisaoOrigem!==undefined?',revisaoOrigem':''),'resolver-origem':'revisaoOrigem,localizacao',reajustar:'revisao,config,ids',aceitar:'pedidoId',agrupar:'ids',desagrupar:'saida',entregar:'pedidoId',ocorrencia:'pedidoId,motivo,observacao,retornar',cancelar:'pedidoId,motivo',relatorio:'caixaId'};
 if(!p||!Object.hasOwn(acoes,p.acao)||!id(p.estabelecimentoId)||!keys(p,'estabelecimentoId,acao'+(extras[p.acao]?','+extras[p.acao]:'')))throw erro(400,'Solicitação inválida.');
 if(p.acao==='resolver-origem'&&(!Number.isSafeInteger(p.revisaoOrigem)||p.revisaoOrigem<1||p.localizacao===null||!validarLocalizacao(p.localizacao))||p.revisaoOrigem!==undefined&&(!Number.isSafeInteger(p.revisaoOrigem)||p.revisaoOrigem<0)||p.acao==='listar'&&!['entregas','corridas'].includes(p.visao)||p.pedidoId!==undefined&&!PEDIDO.test(p.pedidoId)||p.ids!==undefined&&(!Array.isArray(p.ids)||p.ids.length<1||p.ids.length>(p.acao==='reajustar'?200:30)||new Set(p.ids).size!==p.ids.length||p.ids.some(x=>!id(x)))||p.saida!==undefined&&!id(p.saida)||p.caixaId!==undefined&&!id(p.caixaId)||p.motivo!==undefined&&(!texto(p.motivo,300)||!p.motivo.trim())||p.acao==='ocorrencia'&&(!texto(p.observacao,300)||typeof p.retornar!=='boolean')||p.revisao!==undefined&&(!Number.isSafeInteger(p.revisao)||p.revisao<0)||p.bairro!==undefined&&!validoB(p.bairro)||p.config!==undefined&&!validoC(p.config)||p.bairros!==undefined&&(!Array.isArray(p.bairros)||p.bairros.length>100||p.bairros.some(b=>!validoB(b))))throw erro(400,'Dados inválidos.');
 if(p.acao==='cotar'&&(!keys(p.atendimento,'bairro,cidade,uf')||!['bairro','cidade','uf'].every(k=>texto(p.atendimento[k],100)&&p.atendimento[k].trim())||!UFS.includes(p.atendimento.uf.trim().toUpperCase())||!Number.isSafeInteger(p.subtotalCentavos)||p.subtotalCentavos<=0||p.subtotalCentavos>99999999||p.avulso!==undefined&&!dadosFreteAvulsoValidos(p.avulso)))throw erro(400,'Dados de cotação inválidos.');
 return p;
}
export async function lerFonteFrete(tx,t){
 const b='estabelecimentos/'+t,[tabela,loja]=await tx.ler([b+'/deliveryFretes/atual',b+'/configuracoes/loja']);
 return {tabela,loja};
}
export async function cotarFretePedido(tx,t,a,subtotal,{avulso,autorUid,fonte}={}){
 const {tabela:gravado,loja}=fonte??await lerFonteFrete(tx,t);
 const falhar=m=>{throw new FalhaPedido(409,m,'frete_indisponivel');};
 const doc=gravado===null?fretesVazios(t):gravado;
 if(!dadosLojaValidos(loja,t)||doc?.estabelecimentoId!==t||doc.esquema!==1||!Number.isSafeInteger(doc.revisao)||doc.revisao<(gravado===null?0:1)||!Array.isArray(doc.bairros)||doc.bairros.length>200||!validoC(doc.config)||doc.bairros.some(x=>!validoB(x))||new Set(doc.bairros.map(x=>x.id)).size!==doc.bairros.length||doc.bairros.some(x=>!validarBairro(x,doc.bairros)))falhar('Configure os fretes e o endereço oficial da loja.');
 // A tabela pertence à cidade/UF da loja; homônimos de outro município NÃO herdam o frete.
 const mesmaCidade=normalizarDelivery(a.cidade)===normalizarDelivery(loja.endereco.cidade)&&normalizarDelivery(a.uf)===normalizarDelivery(loja.endereco.uf);
 const encontrados=mesmaCidade?doc.bairros.filter(x=>normalizarDelivery(x.nome)===normalizarDelivery(a.bairro)):[];
 if(!encontrados.length){
  if(avulso===undefined)throw new FalhaPedido(409,mesmaCidade?'Bairro não cadastrado nos fretes.':'Município/UF não cadastrados nos fretes. Defina um frete avulso se for atender este endereço.','frete_bairro_nao_cadastrado');
  if(!dadosFreteAvulsoValidos(avulso)||!id(autorUid))throw new FalhaPedido(403,'Frete avulso não autorizado.','nao_autorizado');
  return {tipo:'avulso',revisao:doc.revisao,revisaoOrigem:loja.revisaoOrigem,valorCentavos:avulso.valorCentavos,distanciaKm:null,tempoMin:avulso.tempoMin,tempoMax:avulso.tempoMax,autorUid};
 }
 if(avulso!==undefined)throw new FalhaPedido(409,'Este bairro já está cadastrado. Revise o frete em Atendimento.','frete_alterado');
 if(encontrados.length!==1||!encontrados[0].ativo)falhar('Bairro não atendido ou inativo.');
 const x=encontrados[0];
 if(x.origem==='OpenStreetMap'&&(!loja.localizacao||doc.origemBairros?.[x.id]!==loja.revisaoOrigem))falhar('Revise a referência geográfica do bairro em Fretes.');
 if(!Number.isSafeInteger(subtotal)||subtotal<=0||subtotal<x.minimo)falhar('O pedido não atingiu o valor mínimo deste bairro.');
 return {bairroId:x.id,revisao:doc.revisao,valorCentavos:x.gratisAcima>0&&subtotal>=x.gratisAcima?0:x.valor,distanciaKm:x.distancia,tempoMin:x.tempoMin,tempoMax:x.tempoMax};
}

export function fretesVazios(t){return {esquema:1,estabelecimentoId:t,revisao:0,config:{...CONFIG_INICIAL},bairros:[]};}
/** Oferta criada junto à finalização do preparo. Não altera pedido nem financeiro. */
export function materializarEntrega(t,id,p,fretes,agora=Date.now()){
 const a=p.atendimento;if(a?.tipo!=='entrega'||!p.caixaSessaoId||!Number.isSafeInteger(p.numeroPedido))return null;
 const bairro=fretes?.bairros?.find(b=>b.ativo&&normalizarDelivery(b.nome)===normalizarDelivery(a.bairro));
 return {esquema:1,estabelecimentoId:t,id,ticket:String(p.numeroPedido).padStart(3,'0'),caixaId:p.caixaSessaoId,cliente:a.nomeCliente,bairro:a.bairro,endereco:[a.endereco,a.numero,a.complementoEndereco,a.bairro,a.cidade,a.uf,a.cep].filter(Boolean).join(', '),referencia:a.observacoesEntrega||'',distanciaKm:p.frete?p.frete.distanciaKm:bairro?.distancia??null,total:p.totalCentavos,frete:p.frete?.valorCentavos??null,pagamento:null,troco:null,prontoEm:agora,prazoEm:agora+(p.frete?.tempoMax??bairro?.tempoMax??CONFIG_INICIAL.tempoMax)*60000,status:'disponivel',saida:'',ordemSaida:null,entregador:'',entregadorId:'',modalidade:'',aceitoEm:null,entregueEm:null,cancelamento:null,historico:[]};
}
function projetar(e,p,temValores){
 // Somente o snapshot de venda; nunca inferir uma cobrança pela tabela atual.
 const {total,frete,pagamento,troco,...resto}=e;
 if(!temValores)return {...resto,total:null,frete:null,pagamento:null,financeiro:null,troco:null};
 const pago=p?.pagamento?.situacao==='confirmado'||p?.pagamento?.situacao==='pago';
 const financeiro=estadoFinanceiroDaEntrega(p);
 return {...resto,total:p?.totalCentavos??total,frete:p?.frete?.valorCentavos??frete??null,pagamento:pago?'Já pago':'Pagamento a conferir',financeiro,troco:null};
}
// Mesmo contrato comercial para as duas rotas, sem I/O neste planejador.
export function planejarAlteracaoFretes(p,ant,loja,{ator,agora,configuracoesAtivas=true}){
 const origemLoja=loja?.localizacao??null,revisaoOrigem=loja?.revisaoOrigem??0;
 if(p.revisao!==ant.revisao)throw erro(409,'Fretes alterados. Atualize a consulta.');
 let bairros=ant.bairros,config=ant.config,origemBairros={...ant.origemBairros};
  if(configuracoesAtivas&&p.acao==='mapear'&&(!origemLoja||p.revisaoOrigem!==revisaoOrigem))throw erro(409,'Não foi possível utilizar o endereço da loja ou ele foi alterado. Atualize Fretes.');
  if(p.acao==='bairro'){if(configuracoesAtivas&&p.bairro.origem==='OpenStreetMap'&&p.revisaoOrigem!==revisaoOrigem)throw erro(409,'O endereço de referência foi alterado. Atualize Fretes antes de revisar o bairro.');bairros=[...bairros.filter(x=>x.id!==p.bairro.id),p.bairro];if(configuracoesAtivas&&origemLoja&&p.bairro.origem==='OpenStreetMap')origemBairros[p.bairro.id]=revisaoOrigem;}
  if(p.acao==='mapear'){config=p.config; const nomes=new Set(bairros.map(x=>normalizarDelivery(x.nome)));if(p.bairros.some(x=>nomes.has(normalizarDelivery(x.nome))||bairros.some(y=>x.id===y.id)||x.distancia>config.raio))throw erro(409,'Bairro já cadastrado ou fora da área.');bairros=[...bairros,...p.bairros.map(x=>({...x,...sugerirFrete(config,x.distancia),ativo:true,minimo:0,gratisAcima:0,origem:'OpenStreetMap'}))];if(configuracoesAtivas)for(const x of p.bairros)origemBairros[x.id]=revisaoOrigem;}
  if(p.acao==='reajustar'){config=p.config;if(p.ids.some(x=>!bairros.some(y=>y.id===x)))throw erro(409,'Bairro não encontrado.');bairros=recalcularBairros(bairros,config,p.ids);}
  if(bairros.length>200||new Set(bairros.map(x=>x.id)).size!==bairros.length||bairros.some(x=>!validoB(x)||!validarBairro(x,bairros)))throw erro(409,'Bairros duplicados ou inválidos.');
  const novo={...ant,bairros,config,...(configuracoesAtivas?{origemBairros}:{}),revisao:ant.revisao+1,atualizadoPorUid:ator.uid,atualizadoEm:agora};
 return novo;
}
export async function operarDelivery(tx,identidade,entrada,{uidResponsavel,agora=Date.now(),gerarSaida=()=>crypto.randomUUID(),configuracoesAtivas=false,fretePedidoAtivo=false}){
 const p=validarDelivery(entrada),t=p.estabelecimentoId,b='estabelecimentos/'+t;
 if(!id(identidade?.uid)||typeof identidade.email!=='string'||!/^\S+@[^\s/@]+\.[^\s/@]+$/.test(identidade.email)||identidade.email!==identidade.email.toLowerCase())throw erro(403,'Acesso negado.');
 const [v,e,plano,c,infra,caixa]=await tx.ler(['acessosWeb/'+identidade.uid,b,'planosWeb/'+t,'convitesWeb/'+identidade.email,'infraestrutura/pedidosContingencia',b+'/caixaControle/atual']);
 const dono=identidade.uid===uidResponsavel&&v?.gestaoWeb!==true&&v?.revogado!==true&&avaliarPermissaoPedido({autenticacao:identidade,vinculo:v,estabelecimento:e,plano},t,'consultar').permitido;
 const col=v?.uid===identidade.uid&&v?.email===identidade.email&&v?.estabelecimentoId===t&&v?.revogado!==true&&e?.situacao==='ativo'&&['essencial','plus','pro'].includes(e.plano)&&plano?.estabelecimentoId===t&&plano?.plano===e.plano;
 const perms=permissoesDoVinculo(v,c),tem=a=>dono||Boolean(col&&permissaoConcedida(perms,'delivery.'+a));
 const requerida=p.acao==='listar'?p.visao+'.consultar':acoes[p.acao];
 if(p.acao==='cotar'){
  if(!fretePedidoAtivo||!configuracoesAtivas||!dono||!avaliarPermissaoPedido({autenticacao:identidade,vinculo:v,estabelecimento:e,plano},t,'criar').permitido)throw erro(403,'Cotação não autorizada.');
  if(infra?.ativa!==false)throw erro(409,'Cotação temporariamente indisponível. Tente novamente mais tarde.');
  return cotarFretePedido(tx,t,p.atendimento,p.subtotalCentavos,{avulso:p.avulso,autorUid:identidade.uid});
 }
 if(!tem(requerida))throw erro(403,'Acesso negado.');
 const ator={uid:identidade.uid,nome:v?.nome||c?.nome||identidade.email,papel:dono?'responsavel':'colaborador'};
 if(!['listar','fretes','relatorio'].includes(p.acao)&&infra?.ativa!==false)throw erro(409,'Alterações nas entregas temporariamente indisponíveis.');
 const caixaAtualId=caixa?.situacao==='aberto'?caixa.sessaoId:null;
 if(p.acao==='resolver-origem'){
  if(!configuracoesAtivas)throw erro(409,'Configurações não habilitadas.');
  const [loja]=await tx.ler([b+'/configuracoes/loja']);
  if(!dadosLojaValidos(loja,t)||p.revisaoOrigem!==loja.revisaoOrigem)throw erro(409,'Endereço da loja alterado ou não cadastrado. Atualize Fretes.');
  // Permissão de mapeamento pode preencher somente a origem derivada ausente;
  // não permite editar nome/endereço ou substituir uma coordenada já gravada.
  if(loja.localizacao)return {origemLoja:loja.localizacao,revisaoOrigem:loja.revisaoOrigem};
  const novo={...loja,localizacao:p.localizacao,revisao:loja.revisao+1,revisaoOrigem:loja.revisaoOrigem+1,atualizadoPorUid:ator.uid,atualizadoEm:agora};
  const [tab]=await tx.ler([b+'/deliveryFretes/atual']);
  await tx.gravarConfiguracoesLoja(t,novo);
  return {origemLoja:novo.localizacao,revisaoOrigem:novo.revisaoOrigem,revisao:(tab?.revisao??0)+1};
 }
 if(['fretes','bairro','mapear','reajustar'].includes(p.acao)){
  const path=b+'/deliveryFretes/atual',[doc]=await tx.ler([path]),ant=doc??fretesVazios(t);
  if(ant.estabelecimentoId!==t||ant.esquema!==1||!Number.isSafeInteger(ant.revisao)||!validoC(ant.config)||!Array.isArray(ant.bairros)||ant.bairros.some(x=>!validoB(x)))throw erro(409,'Configuração inconsistente.');
  const [loja]=configuracoesAtivas?await tx.ler([b+'/configuracoes/loja']):[null];
  if(loja&&!dadosLojaValidos(loja,t))throw erro(409,'Dados da loja inconsistentes.');
  const origemLoja=loja?.localizacao??null,revisaoOrigem=loja?.revisaoOrigem??0;
  const enderecoLoja=configuracoesAtivas?(loja?formatarEndereco(loja.endereco):''):[e?.endereco?.logradouro,e?.endereco?.numero,e?.endereco?.bairro,e?.endereco?.cidade,e?.endereco?.uf,e?.endereco?.cep,'Brasil'].filter(Boolean).join(', ');
  const info=d=>({...d,enderecoLoja,...(configuracoesAtivas?{origemLoja,revisaoOrigem,enderecoOperacao:loja?.endereco??null,revisarOrigem:d.bairros.some(x=>x.origem==='OpenStreetMap'&&(!origemLoja||d.origemBairros?.[x.id]!==revisaoOrigem))}: {})});
  if(p.acao==='fretes')return info(ant);
  const novo=planejarAlteracaoFretes(p,ant,loja,{ator,agora,configuracoesAtivas});
  await tx.gravarDelivery(t,[{path,dados:novo}]);return info(novo);
 }
 const doRelatorio=p.acao==='relatorio';
 if(doRelatorio){const [origem]=await tx.ler([b+'/caixas/'+p.caixaId]);if(origem?.estabelecimentoId!==t)throw erro(404,'Caixa não encontrado.');}
 // Aceite é individual. Ler somente a corrida-alvo evita disputar locks de
 // toda a fila e das consultas de pendências; mantém a mesma transação de autorização.
 let entregas;
 if(p.acao==='aceitar'||p.acao==='cancelar'){
  const [alvo]=await tx.ler([b+'/deliveryEntregas/'+p.pedidoId]);
  if(alvo&&(alvo.id!==p.pedidoId||alvo.esquema!==1||alvo.estabelecimentoId!==t||!id(alvo.caixaId)))throw erro(409,'Corrida inconsistente. Atualize a consulta.');
  entregas=alvo?[alvo]:[];
 }else entregas=await tx.listarDelivery(t,doRelatorio?p.caixaId:caixaAtualId,!doRelatorio);
 entregas=entregas.filter(x=>['disponivel','rota','entregue','cancelado'].includes(x.status));
 const base={sequencia:1,prefixoSaida:'S-'+gerarSaida()+'-',caixaAtualId,caixas:[],entregas,motoristas:[{id:ator.uid,nome:ator.nome}]};
 if(p.acao==='listar'||doRelatorio){
  const gestao=doRelatorio||p.visao==='entregas',visiveis=gestao?entregas:entregas.filter(x=>x.status==='disponivel'||x.entregadorId===ator.uid);
  const valores=tem(gestao?'entregas.valores':'corridas.valores');
  const resultado=[];
  for(let i=0;i<visiveis.length;i+=40){const lote=visiveis.slice(i,i+40),autorizados=valores?lote.filter(x=>gestao||x.entregadorId===ator.uid):[],docs=autorizados.length?await tx.ler(autorizados.map(x=>b+'/pedidos/'+x.id)):[];resultado.push(...lote.map((x,j)=>projetar(!gestao&&x.status==='disponivel'?{...x,historico:[]}:x,docs[autorizados.findIndex(y=>y.id===x.id)],valores&&(gestao||x.entregadorId===ator.uid))));}
  return {base:{...base,entregas:resultado},ator,permissoes:dono?[...new Set(Object.values(acoes).filter(Boolean))].map(x=>'delivery.'+x).concat(['delivery.acessar','delivery.entregas.consultar','delivery.entregas.valores','delivery.corridas.consultar','delivery.corridas.valores']):perms};
 }
 const op={aceitar:()=>aceitarCorrida(base,p.pedidoId,ator.uid,agora),agrupar:()=>agruparCorridasProprias(base,p.ids,ator.uid,agora),desagrupar:()=>desagruparCorridasProprias(base,p.saida,ator.uid,agora),entregar:()=>concluirEntregaPropria(base,p.pedidoId,ator.uid,agora),ocorrencia:()=>registrarOcorrenciaPropria(base,p.pedidoId,ator.uid,p.motivo,p.observacao,p.retornar,agora),cancelar:()=>cancelarEntregaGestao(base,p.pedidoId,p.motivo,{...ator,papel:'responsavel'},agora)};
 const nova=op[p.acao]?.();if(!nova)throw erro(409,'Corrida indisponível para esta ação. Atualize a consulta.');
 const alteradas=nova.entregas.filter((x,i)=>x!==entregas[i]);
 if(alteradas.length>30||alteradas.some(x=>x.historico.length>100))throw erro(409,'Limite de alterações atingido.');
 // Cancelamento definitivo pela Gestão de entregas: o pedido comercial é
 // cancelado na MESMA transação (finalizado -> cancelado, excepcional).
 if(p.acao==='cancelar'){
  const entregaCancelada=alteradas[0];
  if(!entregaCancelada||alteradas.length!==1)throw erro(409,'Corrida indisponível para esta ação. Atualize a consulta.');
  const docs=await lerPedidoCancelamentoEntrega(tx,t,p.pedidoId,caixa);
  const perfil=dono||permissaoConcedida(perms,'pedidos.valores')?'atendimento':'cozinha';
  const plano=planejarCancelamentoPedidoEntrega({tenant:t,pedidoId:p.pedidoId,...docs,entregaCancelada,motivoEntrega:p.motivo,atorUid:ator.uid,perfil});
  const entrega={...entregaCancelada,historico:entregaCancelada.historico.map((h,i)=>i===entregaCancelada.historico.length-1?{...h,atorUid:ator.uid}:h)};
  await tx.cancelarEntregaPedidoAtomico(t,p.pedidoId,plano.patch,plano.projecoes,plano.evento,plano.resumo,entrega,null,{ajusteOrigem:plano.ajusteOrigem});
  return {ok:true};
 }
 await tx.gravarDelivery(t,alteradas.map(x=>({path:b+'/deliveryEntregas/'+x.id,dados:{...x,historico:x.historico.map((h,i)=>i===x.historico.length-1?{...h,atorUid:ator.uid}:h)}})));
 return {ok:true};
}

/** Retry somente do aceite, somente ABORTED explícito: repetir a transação
 * completa com autorização e estado relidos; nunca reenviar commit antigo.
 * Falhas de rede, commit indeterminado e conflitos de negócio não são repetidos.
 */
export async function executarAceiteDeliveryComRetry(abrir,identidade,entrada,opcoes,{esperar=ms=>new Promise(resolve=>setTimeout(resolve,ms)),sortear=Math.random}={}){
 if(entrada?.acao!=='aceitar')throw erro(400,'Ação de aceite inválida.');
 for(let tentativa=0;tentativa<4;tentativa++){
  let tx;
  try{
   tx=await abrir();
   return await operarDelivery(tx,identidade,entrada,opcoes);
  }catch(e){
   if(!(e instanceof FalhaPedido)||e.status!==409||e.codigo!=='transacao_abortada'||tentativa===3)throw e;
  }finally{await tx?.fechar();}
  await esperar([200,500,1000][tentativa]+Math.floor(sortear()*800));
 }
}
