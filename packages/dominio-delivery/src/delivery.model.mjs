/** Etapa 1: funções puras, sem rede/persistência. Valores monetários em centavos. */
export const DELIVERY_HOME='/web/delivery.html';
export const DELIVERY_ENTREGAS='/web/delivery/gestao-de-entregas.html';
export const DELIVERY_CORRIDAS='/web/delivery/corridas.html';
export const DELIVERY_FRETES='/web/delivery/fretes.html';
export const PERMISSOES_DELIVERY_PREVISTAS=Object.freeze([
 ['delivery.acessar','Acessar Delivery'],['delivery.entregas.consultar','Consultar gestão de entregas'],
 ['delivery.entregas.valores','Visualizar valores e informações de pagamento'],
 ['delivery.entregas.cancelar','Cancelar entregas com justificativa'],
 ['delivery.corridas.consultar','Consultar corridas disponíveis e próprias'],
 ['delivery.corridas.aceitar','Aceitar corridas disponíveis'],
 ['delivery.corridas.agrupar','Agrupar e desagrupar as próprias corridas'],
 ['delivery.corridas.finalizar','Confirmar entregas das próprias corridas'],['delivery.corridas.ocorrencias','Registrar ocorrências das próprias corridas'],
 ['delivery.corridas.valores','Consultar pagamento das próprias corridas'],
 ['delivery.fretes.consultar','Consultar fretes'],['delivery.fretes.gerenciar','Cadastrar, editar e suspender bairros'],
 ['delivery.fretes.mapear','Configurar área e mapear bairros'],['delivery.fretes.reajustar','Reajustar fretes em lote']
]);
export function resolverRotaDelivery(path){return path===DELIVERY_HOME?'central':path===DELIVERY_ENTREGAS?'entregas':path===DELIVERY_CORRIDAS?'corridas':path===DELIVERY_FRETES?'fretes':null;}
export function menuDelivery(rota,permitido){
 if(!rota||!permitido)return undefined;
 return {rootHref:DELIVERY_HOME,title:'Delivery',icon:'bike',routeKey:rota,activeHref:rota==='fretes'?DELIVERY_FRETES:rota==='corridas'?DELIVERY_CORRIDAS:DELIVERY_ENTREGAS,items:[{id:'entregas',label:'Gestão de entregas',href:DELIVERY_ENTREGAS,icon:'clipboard-check'},{id:'corridas',label:'Corridas',href:DELIVERY_CORRIDAS,icon:'bike'},{id:'fretes',label:'Fretes',href:DELIVERY_FRETES,icon:'map-pin'}]};
}
export const normalizarDelivery=v=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').trim().toLowerCase();
export const MODALIDADES=['Própria','Avulsa','Terceirizada'];
export const MOTIVOS=['Cliente ausente','Endereço incorreto','Cliente recusou o pedido','Problema com veículo','Retorno ao estabelecimento','Outro'];
export const ENTREGADORES_SIMULADOS=Object.freeze([{id:'sim-ricardo',nome:'Ricardo'},{id:'sim-anderson',nome:'Anderson'}]);
export const MOTOBOY_SIMULADO=ENTREGADORES_SIMULADOS[1];
const min=60000;
const motorista=(id,base)=> (base?.motoristas??ENTREGADORES_SIMULADOS).find(x=>x.id===id);
const novaSaida=(base,n=base.sequencia)=>(base.prefixoSaida??"S")+n;
const semEntregador=e=>e.status==='disponivel'&&!e.entregadorId&&!e.entregador;
export const entregaEmOperacao=e=>e.status==='disponivel'||e.status==='rota';
const pertence=(e,id)=>Boolean(e.entregadorId&&e.entregadorId===id&&e.modalidade==='Própria');
export function criarSimulacaoDelivery(agora=Date.now()){
 const lista=[
  [104,'Mariana','Centro','Rua de exemplo, 101',58,30,'rota','S1','Ricardo','Própria',12,.8],
  [107,'Paulo','Bosque','Rua de exemplo, 205',62,14,'rota','S5','Ricardo','Própria',12,1.7],
  [105,'Fernanda','Bosque','Rua de exemplo, 305',35,4,'rota','S2','Anderson','Própria',25,1.7],
  [106,'Carlos','Estação Experimental','Rua de exemplo, 405',89,-8,'rota','S3','Parceiro externo','Terceirizada',48,3.2],
  [108,'Aline','Centro','Rua de exemplo, 505',46,22,'disponivel','','','',null,.8],
  [109,'João','Bosque','Rua de exemplo, 605',57,17,'disponivel','','','',null,1.7],
  [110,'Rafael','Cadeia Velha','Rua de exemplo, 705',69,10,'disponivel','','','',null,2.4],
  [101,'Luana','Centro','Rua de exemplo, 805',52,-25,'entregue','S0','Ricardo','Própria',51,.8],
  [102,'Bruno','Bosque','Rua de exemplo, 905',72,-12,'entregue','S4','Anderson','Própria',36,1.7],
  [111,'Helena','Centro','Rua de exemplo, 110',39,6,'disponivel','','','',null,.8],
  [112,'Pedro','Bosque','Rua de exemplo, 112',62,17,'disponivel','','','',null,1.7],
  [113,'Rafael','Estação Experimental','Rua de exemplo, 113',54,-9,'disponivel','','','',null,3.2],
  [114,'Beatriz','Centro','Rua de exemplo, 114',35,19,'disponivel','','','',null,.8],
  [115,'Lucas','Bosque','Rua de exemplo, 115',42,24,'disponivel','','','',null,1.7],
  [116,'Ana','Floresta','Rua de exemplo, 116',49,28,'disponivel','','','',null,4.9],
  [117,'Mateus','Centro','Rua de exemplo, 117',32,30,'disponivel','','','',null,.8],
  [118,'Julia','Cadeia Velha','Rua de exemplo, 118',55,35,'disponivel','','','',null,2.4],
  [119,'Livia','Bosque','Rua de exemplo, 119',44,37,'disponivel','','','',null,1.7],
  [120,'Diego','Tucumã','Rua de exemplo, 120',64,39,'disponivel','','','',null,4.6]
 ];
 return {sequencia:8,caixaAtualId:'C1',caixas:[{id:'C1',abertoEm:agora-120*min,fechadoEm:null}],entregas:lista.map(([id,cliente,bairro,endereco,reais,prazo,status,saida,entregador,modalidade,tempo,distanciaKm])=>({id:String(id),caixaId:'C1',cliente,bairro,endereco,referencia:id%2===0?'Portão azul (simulado)':'Próximo à esquina (simulado)',distanciaKm,total:reais*100,frete:500,pagamento:[105,113].includes(id)?'Dinheiro na entrega':'Já pago',troco:id===105?1500:0,prontoEm:agora-60*min,prazoEm:agora+prazo*min,status,saida,ordemSaida:saida?1:null,entregador,entregadorId:modalidade==='Própria'?(ENTREGADORES_SIMULADOS.find(x=>x.nome===entregador)?.id??''):'',modalidade,aceitoEm:tempo===null?null:agora-tempo*min,entregueEm:status==='entregue'?agora-15*min:null,cancelamento:null,historico:[]}))};
}
/** Prévia de sessão: pendências atravessam caixas; concluídas só aparecem no histórico do caixa atual.
 * O caixa de origem nunca é reatribuído. Relatórios são apenas projeção da memória de teste. */
export function entregasOperacionais(base){
 return base.entregas.filter(e=>entregaEmOperacao(e)||Boolean(base.caixaAtualId&&e.caixaId===base.caixaAtualId));
}
export function fecharCaixaDelivery(base,agora=Date.now()){
 if(!base.caixaAtualId)return null;
 return {...base,caixaAtualId:null,caixas:base.caixas.map(c=>c.id===base.caixaAtualId?{...c,fechadoEm:agora}:c)};
}
export function abrirCaixaDelivery(base,agora=Date.now()){
 if(base.caixaAtualId)return null;
 const id='C'+(base.caixas.length+1);
 return {...base,caixaAtualId:id,caixas:[...base.caixas,{id,abertoEm:agora,fechadoEm:null}]};
}
/** Entrada fictícia para o teste de troca de sessão; jamais consulta Gestão de pedidos real. */
export function receberPedidoSimulado(base,agora=Date.now()){
 if(!base.caixaAtualId)return null;
 const id=String(Math.max(120,...base.entregas.map(e=>Number(e.id)))+1);
 const e={id,caixaId:base.caixaAtualId,cliente:'Cliente simulado',bairro:'Centro',endereco:'Rua de exemplo, '+id,referencia:'Portão azul (simulado)',distanciaKm:.8,total:4500,frete:500,pagamento:'Já pago',troco:0,prontoEm:agora,prazoEm:agora+30*min,status:'disponivel',saida:'',ordemSaida:null,entregador:'',entregadorId:'',modalidade:'',aceitoEm:null,entregueEm:null,cancelamento:null,historico:[]};
 return {...base,entregas:[...base.entregas,e]};
}
export function relatorioEntregasCaixa(base,caixaId){
 return base.caixas.some(c=>c.id===caixaId)?base.entregas.filter(e=>e.caixaId===caixaId):[];
}
export function prazoEntrega(item,agora=Date.now()){
 if(item.status==='cancelado')return {texto:'Cancelado',tone:'danger',restante:0};
 const diferenca=(item.prazoEm-(item.entregueEm??agora))/min;
 const restante=diferenca<0?-Math.ceil(-diferenca):Math.ceil(diferenca);
 return restante<0?{texto:`Atrasado · ${-restante} min`,tone:'danger',restante}:restante<=10?{texto:`Vence em ${restante} min`,tone:'warning',restante}:{texto:'No prazo',tone:'success',restante};
}
export function selecionarEntregas(lista,{aba,busca='',modalidade='',atrasadas=false,agora=Date.now()}){
 const q=normalizarDelivery(busca);
 return lista.filter(e=>e.status===aba&&(!modalidade||e.modalidade===modalidade)&&(!atrasadas||prazoEntrega(e,agora).restante<0)&&normalizarDelivery([e.ticket??e.id,e.cliente,e.bairro,e.entregador,e.saida].join(' ')).includes(q));
}
/** Mesmo identificador de saída preserva todas as paradas, inclusive já entregues. */
export function agruparSaidas(lista){
 const grupos=new Map();
 for(const e of lista){const k=e.status==='disponivel'?e.id:e.saida||e.id;grupos.set(k,[...(grupos.get(k)||[]),e]);}
 return [...grupos.entries()].map(([id,pedidos])=>({id,pedidos:pedidos.sort((a,b)=>(a.ordemSaida??0)-(b.ordemSaida??0))}));
}
export function pedidosDaSaida(base,id){
 const e=base.entregas.find(x=>x.id===id);
 return !e?[]:e.status!=='disponivel'&&e.saida?base.entregas.filter(x=>x.status!=='disponivel'&&x.saida===e.saida).sort((a,b)=>(a.ordemSaida??0)-(b.ordemSaida??0)):[e];
}
export function chaveDistribuicao(e){
 if(!e.entregadorId&&!e.entregador)return 'sem-entregador';
 return e.entregadorId&&e.modalidade==='Própria'?'propria:'+e.entregadorId:'externo:'+e.modalidade+':'+normalizarDelivery(e.entregador);
}
/** O filtro de distribuição é opt-in; null representa toda a operação. */
export function alternarFiltroDistribuicao(atual,id){
 return atual===id?null:id;
}
export function filtrarEntregador(lista,id){
 return id===null?lista:lista.filter(e=>chaveDistribuicao(e)===id);
}
export function distribuirEntregas(lista,motoristas=ENTREGADORES_SIMULADOS){
 const grupos=new Map();
 for(const e of lista){const id=chaveDistribuicao(e);
 if(!grupos.has(id))grupos.set(id,{id,nome:id==='sem-entregador'?'Sem entregador':e.entregador||'Não identificado',modalidade:e.modalidade,pedidos:[]});
 grupos.get(id).pedidos.push(e);}
 for(const pessoa of motoristas){const id='propria:'+pessoa.id;if(!grupos.has(id))grupos.set(id,{id,nome:pessoa.nome,modalidade:'Própria',pedidos:[]});}
 if(!grupos.has('sem-entregador'))grupos.set('sem-entregador',{id:'sem-entregador',nome:'Sem entregador',modalidade:'',pedidos:[]});
 return [...grupos.values()].sort((a,b)=>a.id==='sem-entregador'?-1:b.id==='sem-entregador'?1:a.nome.localeCompare(b.nome,'pt-BR'));
}
export function filtrarDistribuicao(lista,{historico=false,busca='',situacao='',modalidade='',agora=Date.now()}={}){
 const q=normalizarDelivery(busca);
 return lista.filter(e=>(historico?!entregaEmOperacao(e):entregaEmOperacao(e))&&(!situacao||(situacao==='atrasadas'?prazoEntrega(e,agora).restante<0:situacao==='pendentes'?semEntregador(e):e.status===situacao))&&(!modalidade||e.modalidade===modalidade)&&normalizarDelivery([e.ticket??e.id,e.cliente,e.bairro,e.entregador,e.saida].join(' ')).includes(q));
}
const historico=(e,em,acao,detalhe)=>[...e.historico,{em,acao,detalhe}];
/** Aceite individual: nenhum outro ticket muda de estado, mesmo com dados legados.
 * Uma nova saída individual é criada para o único pedido aceito.
 */
export function aceitarCorrida(base,id,entregadorId,agora=Date.now()){
 const pessoa=motorista(entregadorId,base),alvo=base.entregas.find(e=>e.id===id);
 if(!pessoa||!alvo||!semEntregador(alvo)||!Number.isFinite(agora))return null;
 const saida=novaSaida(base);
 return {...base,sequencia:base.sequencia+1,entregas:base.entregas.map(e=>e.id===id?{...e,status:'rota',saida,...(base.prefixoSaida?{grupo:false}:{}),ordemSaida:1,modalidade:'Própria',entregador:pessoa.nome,entregadorId:pessoa.id,aceitoEm:agora,historico:historico(e,agora,'Aceite',saida)}:e)};
}
const agrupavel=(e,id)=>e.status==='rota'&&pertence(e,id)&&Number.isFinite(e.aceitoEm)&&Boolean(e.saida);
/** Só pedidos distintos, em rota, do mesmo motoboy, em pelo menos duas saídas.
 * Seleção pode incluir pendências de grupos anteriores, sem mover os demais.
 */
export function podeAgruparCorridasProprias(base,ids,entregadorId){
 if(!motorista(entregadorId,base)||!Array.isArray(ids)||ids.length<2||new Set(ids).size!==ids.length)return false;
 const itens=ids.map(id=>base.entregas.find(e=>e.id===id));
 return itens.every(e=>e&&agrupavel(e,entregadorId))&&new Set(itens.map(e=>e.saida)).size>=2;
}
export function agruparCorridasProprias(base,ids,entregadorId,agora=Date.now()){
 if(!podeAgruparCorridasProprias(base,ids,entregadorId)||!Number.isFinite(agora))return null;
 const saida=novaSaida(base),ordens=new Map(ids.map((id,i)=>[id,i+1]));
 // A ordem de seleção organiza a apresentação da lista, sem otimização automática.
 return {...base,sequencia:base.sequencia+1,entregas:base.entregas.map(e=>ordens.has(e.id)?{...e,saida,...(base.prefixoSaida?{grupo:true}:{}),ordemSaida:ordens.get(e.id),historico:historico(e,agora,'Agrupamento',e.saida+' → '+saida+' · '+entregadorId+' · Parada '+ordens.get(e.id))}:e)};
}
export function desagruparCorridasProprias(base,saida,entregadorId,agora=Date.now()){
 if(!motorista(entregadorId,base)||!saida||!Number.isFinite(agora))return null;
 const grupo=base.entregas.filter(e=>e.saida===saida),pendentes=grupo.filter(e=>agrupavel(e,entregadorId));
 if(!pendentes.length||!grupo.every(e=>pertence(e,entregadorId))||(grupo.length<2&&!pendentes.some(e=>e.grupo===true)))return null;
 const individuais=new Map(pendentes.map((e,i)=>[e.id,novaSaida(base,base.sequencia+i)]));
 // Terminais preservam sua saída e auditoria; somente pendências passam a individuais.
 return {...base,sequencia:base.sequencia+pendentes.length,entregas:base.entregas.map(e=>individuais.has(e.id)?{...e,saida:individuais.get(e.id),...(base.prefixoSaida?{grupo:false}:{}),ordemSaida:1,historico:historico(e,agora,'Desagrupamento',saida+' → '+individuais.get(e.id)+' · '+entregadorId)}:e)};
}
export function corridasDoEntregador(base,entregadorId,aba){
 if(!motorista(entregadorId,base))return [];
 if(aba==='disponiveis')return base.entregas.filter(semEntregador).map(e=>({id:e.id,pedidos:[e]}));
 const proprias=base.entregas.filter(e=>pertence(e,entregadorId));
 if(aba==='minhas')return agruparSaidas(proprias).filter(g=>g.pedidos.some(e=>e.status==='rota'));
 // Não carregar grupos ainda ativos na aba Histórico. Concluídas de caixas anteriores ficam no relatório.
 if(aba==='historico')return agruparSaidas(proprias).filter(g=>g.pedidos.every(e=>!entregaEmOperacao(e))).map(g=>({...g,pedidos:g.pedidos.filter(e=>e.caixaId===base.caixaAtualId)})).filter(g=>g.pedidos.length);
 return [];
}
/** Fotografia temporária para o retorno verde do aceite; não modifica a fila real. */
export function ofertasComFeedback(disponiveis,feedback){
 if(!feedback||disponiveis.some(g=>g.id===feedback.grupo.id))return disponiveis;
 const i=Math.max(0,Math.min(disponiveis.length,feedback.indice));
 return [...disponiveis.slice(0,i),feedback.grupo,...disponiveis.slice(i)];
}
export function concluirEntrega(base,id,agora=Date.now()){
 if(!base.entregas.some(e=>e.id===id&&e.status==='rota'))return null;
 return {...base,entregas:base.entregas.map(e=>e.id===id?{...e,status:'entregue',entregueEm:agora,historico:historico(e,agora,'Entrega confirmada',e.saida)}:e)};
}
export function concluirEntregaPropria(base,id,entregadorId,agora=Date.now()){
 if(!base.entregas.some(e=>e.id===id&&pertence(e,entregadorId)))return null;
 return concluirEntrega(base,id,agora);
}
export function registrarOcorrencia(base,id,motivo,observacao,retornar,agora=Date.now()){
 const obs=String(observacao??'').trim();
 if(!MOTIVOS.includes(motivo)||motivo==='Outro'&&!obs||!base.entregas.some(e=>e.id===id&&e.status==='rota'))return null;
 // Uma parada devolvida volta automaticamente às Disponíveis, inclusive após fechar o caixa.
 return {...base,entregas:base.entregas.map(e=>e.id===id?{...e,...(retornar?{status:'disponivel',saida:'',ordemSaida:null,entregador:'',entregadorId:'',modalidade:'',aceitoEm:null}:{}),historico:historico(e,agora,retornar?'Corrida encerrada; nova tentativa':'Ocorrência',motivo+(obs?' · '+obs:''))}:e)};
}
export function registrarOcorrenciaPropria(base,id,entregadorId,motivo,observacao,retornar,agora=Date.now()){
 if(!base.entregas.some(e=>e.id===id&&pertence(e,entregadorId)))return null;
 return registrarOcorrencia(base,id,motivo,observacao,retornar,agora);
}
/** Etapa 1: somente o responsável autenticado abre a prévia.
 * A autorização efetiva por UID/tenant/permissão deve ser repetida no backend na Etapa 2.
 * O motorista não recebe esta ação; a ocorrência não transita para cancelado.
 */
export function podeCancelarEntregaGestao(ator){
 return Boolean(ator?.papel==='responsavel'&&typeof ator.uid==='string'&&ator.uid.trim()&&typeof ator.nome==='string'&&ator.nome.trim());
}
export function cancelarEntregaGestao(base,id,motivo,ator,agora=Date.now()){
 const justificativa=typeof motivo==='string'?motivo.trim():'';
 if(!podeCancelarEntregaGestao(ator)||!justificativa||justificativa.length>300||!Number.isFinite(agora))return null;
 if(!base.entregas.some(e=>e.id===id&&entregaEmOperacao(e)))return null;
 const cancelamento={em:agora,motivo:justificativa,usuarioId:ator.uid,usuarioNome:ator.nome.trim()};
 // Preserva a saída, o entregador eventual, caixaId e todos os valores.
 // A saída é histórica; o cancelamento não altera os demais tickets.
 return {...base,entregas:base.entregas.map(e=>e.id===id?{...e,status:'cancelado',cancelamento,historico:historico(e,agora,'Cancelamento da entrega',justificativa)}:e)};
}
export const CONFIG_INICIAL=Object.freeze({raio:5,base:500,incluidos:2,adicional:200,gratisAte:0,maximo:null,tempoMin:25,tempoMax:40,minutosKm:3});
export function validarConfig(c){
 return Number.isFinite(c.raio)&&c.raio>0&&c.raio<=30&&Number.isSafeInteger(c.base)&&c.base>=0&&Number.isFinite(c.incluidos)&&c.incluidos>=0&&c.incluidos<=c.raio&&Number.isSafeInteger(c.adicional)&&c.adicional>=0&&Number.isFinite(c.gratisAte)&&c.gratisAte>=0&&c.gratisAte<=c.raio&&(c.maximo===null||Number.isSafeInteger(c.maximo)&&c.maximo>=c.base)&&Number.isSafeInteger(c.tempoMin)&&c.tempoMin>0&&Number.isSafeInteger(c.tempoMax)&&c.tempoMax>=c.tempoMin&&Number.isFinite(c.minutosKm)&&c.minutosKm>=0;
}
export function sugerirFrete(c,distancia){
 if(!validarConfig(c)||!Number.isFinite(distancia)||distancia<0||distancia>c.raio)return null;
 const valor=c.gratisAte>0&&distancia<=c.gratisAte?0:Math.min(c.maximo??Infinity,Math.round(c.base+Math.max(0,distancia-c.incluidos)*c.adicional));
 return {valor,tempoMin:Math.ceil(c.tempoMin+distancia*c.minutosKm),tempoMax:Math.ceil(c.tempoMax+distancia*c.minutosKm)};
}
/** Prévia V1 adaptada à regra única de fretes V2: nenhum cálculo remoto ou arredondamento do limite. */
export function exemplosFrete(c){
 if(!validarConfig(c))return [];
 const primeira=c.gratisAte>0?c.gratisAte:Math.min(c.raio,Math.max(.5,c.raio*.2));
 const media=c.incluidos>primeira?c.incluidos:Math.min(c.raio,Math.max(primeira,c.raio*.6));
 const definicoes=[
  {rotulo:c.gratisAte>0?'Limite do frete grátis':'Próximo da loja',distancia:primeira},
  {rotulo:'Faixa intermediária',distancia:media},
  {rotulo:'Limite do raio',distancia:c.raio}
 ];
 const exemplos=[];
 for(const item of definicoes){
  const anterior=exemplos.find(x=>Math.abs(x.distancia-item.distancia)<1e-9);
  if(anterior){
   if(item.rotulo==='Limite do raio')anterior.rotulo=c.gratisAte>0&&Math.abs(primeira-c.raio)<1e-9?'Limite grátis e do raio':'Limite do raio';
   continue;
  }
  const sugestao=sugerirFrete(c,item.distancia);if(sugestao)exemplos.push({...item,...sugestao});
 }
 return exemplos;
}
export const REGIOES_FICTICIAS=Object.freeze([['Centro',.8],['Bosque',1.7],['Cadeia Velha',2.4],['Estação Experimental',3.2],['Tucumã',4.6],['Floresta',4.9],['Esperança',5.7],['Aeroporto Velho',6.2],['Distrito fictício',8.4]]);
export function criarBairros(){return REGIOES_FICTICIAS.slice(0,5).map(([nome,distancia],i)=>({id:'B'+(i+1),nome,distancia,valor:[0,500,600,800,1000][i],tempoMin:25+i*3,tempoMax:40+i*3,ativo:i!==4,minimo:0,gratisAcima:0,origem:'Mapeamento simulado'}));}
export function mapearBairros(config,bairros){if(!validarConfig(config))return [];const nomes=new Set(bairros.map(b=>normalizarDelivery(b.nome)));return REGIOES_FICTICIAS.flatMap(([nome,distancia],i)=>{const sugestao=sugerirFrete(config,distancia);return sugestao&&!nomes.has(normalizarDelivery(nome))?[{id:'map-'+(i+1),nome,distancia,...sugestao,ativo:true,minimo:0,gratisAcima:0,origem:'Mapeamento simulado'}]:[]});}
export function validarBairro(b,bairros){return b.nome.trim().length>=2&&!bairros.some(x=>x.id!==b.id&&normalizarDelivery(x.nome)===normalizarDelivery(b.nome))&&Number.isFinite(b.distancia)&&b.distancia>=0&&[b.valor,b.minimo,b.gratisAcima].every(x=>Number.isSafeInteger(x)&&x>=0)&&Number.isSafeInteger(b.tempoMin)&&b.tempoMin>0&&Number.isSafeInteger(b.tempoMax)&&b.tempoMax>=b.tempoMin;}
export function recalcularBairros(bairros,config,ids){const selecionados=new Set(ids);return bairros.map(b=>{const s=sugerirFrete(config,b.distancia);return selecionados.has(b.id)&&s?{...b,...s}:b});}
