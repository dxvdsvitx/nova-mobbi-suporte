import {acaoRecebimento,parcelasValidas} from './recebimentos.model.mjs';
import {destinosDemoValidos} from './destinos-demo.model.mjs';
import {resolverPeriodo,PAGINA_FINANCEIRO,dataValida,janelaFinanceira,inicioDiaUtc} from './periodo.model.mjs';
const FUSO='America/Rio_Branco';
const abas=['pendentes','recebidos','estornos','estornados'];
export function criarSimulacaoRecebimentos(agora=()=>new Date(),{carCompleto=false}={}){
 const registros=[];let numero=100;
 const produtos=[['X-Bacon',2800],['X-Salada',2200],['Batata frita',1800],['Coca-Cola 350 ml',600],['Pizza calabresa',5800],['Marmita executiva',2500],['Suco de laranja',900],['Açaí 500 ml',2400]];
 const formas=['dinheiro','debito_presencial','credito_presencial','pix_online'];
 const destino=m=>m==='dinheiro'?'caixa_demo':'banco_a_demo';
 const base=agora().getTime();
 for(const [a,qtd] of [18,20,14,12].entries())for(let i=0;i<qtd;i++){
  const aba=abas[a],n=++numero, itens=[0,1,...(i%3===0?[2]:[])].map(j=>{const [nome,preco]=produtos[(n+j*3)%produtos.length];const quantidade=j===0?1+i%3:1;return {nome,quantidade,subtotalCentavos:preco*quantidade,variacao:null,escolhas:[]};});
  const totalCentavos=itens.reduce((s,x)=>s+x.subtotalCentavos,0),m=formas[i%4],dividido=i%5===2;
  const parcelas=aba==='pendentes'&&i%3===0?[]:dividido?[{metodo:'dinheiro',valorCentavos:Math.floor(totalCentavos/2)},{metodo:'debito_presencial',valorCentavos:Math.ceil(totalCentavos/2)}]:[{metodo:m,valorCentavos:totalCentavos}];
  const financeiroDataMs=base-(i<4?i*15*60000:(i-3)*86400000)-(a%2)*60000-(i===qtd-1&&(a===0||a===2)?35*86400000:0);
  const tipo=['local','retirada','entrega'][i%3],cancelado=a>=2;
  registros.push({id:`simulado-financeiro-${n}`,numeroPedido:n,caixaSessaoId:'caixa-simulado',versao:3,revisaoFinanceira:a===0?0:a===3?2:1,situacao:cancelado?'cancelado':'finalizado',pagamento:a===0?'a_confirmar':a===3?'estornado':'confirmado',momentoPagamento:a===0?'depois':'antes',itens,totalCentavos,parcelas,destinosDemo:a===0?undefined:parcelas.map(p=>destino(p.metodo)),criadoEmMs:financeiroDataMs-(a===0||a===2?0:45*60000),atualizadoEmMs:financeiroDataMs,financeiroDataMs,atendimento:{tipo,referencia:tipo==='local'?`Mesa ${String(i+1).padStart(2,'0')}`:tipo==='retirada'?`Retirada ${i+1}`:`Delivery ${i+1}`,previsao:'',bairro:tipo==='entrega'?'Centro':'',observacoesCozinha:''},...(cancelado?{motivoCancelamento:'Solicitação do cliente'}:{})});
 }
 const clientes=[{id:'cliente-demo-1',nome:'Empresa Alfa',tipo:'juridica'},{id:'cliente-demo-2',nome:'Empresa Beta',tipo:'juridica'},{id:'cliente-demo-3',nome:'Mariana Costa',tipo:'fisica'}];
 let sequencia=0;
 function criarLancamento(entrada){
  const descricao=entrada.descricao?.trim(),categoria=entrada.categoria?.trim(),valor=entrada.totalCentavos,hoje=janelaFinanceira(FUSO,agora()).hoje;
  if(!descricao||descricao.length>120||!categoria||categoria.length>80||!Number.isSafeInteger(valor)||valor<=0||valor>99999999||!dataValida(entrada.data)||entrada.data>hoje||!dataValida(entrada.vencimento)||entrada.vencimento<entrada.data||!['pendentes','recebidos'].includes(entrada.situacao)||entrada.clienteId&&!clientes.some(c=>c.id===entrada.clienteId))throw Error('Confira os dados do lançamento.');
  const nomeNovo=entrada.novoCliente?.trim();if(entrada.novoCliente!==undefined&&(!nomeNovo||nomeNovo.length>100||entrada.clienteId))throw Error('Confira o novo cliente.');
  const recebido=entrada.situacao==='recebidos';
  if(recebido&&(!parcelasValidas(entrada.parcelas,valor,{pixDemo:true})||!destinosDemoValidos(entrada.parcelas,entrada.destinosDemo)))throw Error('Confira forma e destino do recebimento.');
  const t=agora().getTime(),id=`receita-demo-${++sequencia}`,clienteId=nomeNovo?`cliente-demo-novo-${++sequencia}`:entrada.clienteId||null;
  if(nomeNovo)clientes.push({id:clienteId,nome:nomeNovo});
  const item={id,manual:{descricao,categoria,data:entrada.data,vencimento:entrada.vencimento,clienteId},situacao:'finalizado',pagamento:recebido?'confirmado':'a_confirmar',momentoPagamento:'depois',versao:1,revisaoFinanceira:recebido?1:0,totalCentavos:valor,itens:[],parcelas:recebido?entrada.parcelas.map(x=>({...x})):[],destinosDemo:recebido?[...entrada.destinosDemo]:[],criadoEmMs:Date.parse(inicioDiaUtc(entrada.data,FUSO)),atualizadoEmMs:t,financeiroDataMs:recebido?t:Date.parse(inicioDiaUtc(entrada.data,FUSO))};
  registros.push(item);return id;
 }
 if(carCompleto){
  const hoje=janelaFinanceira(FUSO,agora()).hoje;
  for(const [descricao,categoria,totalCentavos,clienteId,situacao] of [['Fornecimento de marmitas','Fornecimento',120000,'cliente-demo-1','pendentes'],['Encomenda para evento','Eventos',85000,'cliente-demo-3','recebidos'],['Fornecimento de refeições','Fornecimento',350000,'cliente-demo-2','pendentes']])criarLancamento({descricao,categoria,totalCentavos,clienteId,situacao,data:hoje,vencimento:hoje,parcelas:[{metodo:'pix_online',valorCentavos:totalCentavos}],destinosDemo:['banco_a_demo']});
  registros[0].clienteId='cliente-demo-1';registros[18].clienteId='cliente-demo-3';
 }
 const classificar=p=>p.pagamento==='estornado'?'estornados':p.situacao==='cancelado'?'estornos':p.pagamento==='confirmado'?'recebidos':'pendentes';
 function selecionar(aba,periodo,filtros={}){const r=resolverPeriodo(aba,periodo,FUSO,agora());return {...r,itens:registros.filter(p=>classificar(p)===aba&&(!filtros.origem||(filtros.origem==='manual')===Boolean(p.manual))&&(!filtros.clienteId||(p.manual?.clienteId??p.clienteId)===filtros.clienteId)&&(!filtros.forma||(filtros.forma==='dividido'?p.parcelas?.length>1:p.parcelas?.some(x=>x.metodo===filtros.forma)))&&(!filtros.busca||[p.numeroPedido,p.numeroPedido?'#'+String(p.numeroPedido).padStart(3,'0'):'',p.atendimento?.referencia,p.manual?.descricao,p.manual?.categoria,clientes.find(c=>c.id===(p.manual?.clienteId??p.clienteId))?.nome,...p.itens.map(i=>i.nome)].join(' ').toLocaleLowerCase('pt-BR').includes(filtros.busca.trim().toLocaleLowerCase('pt-BR')))&&(!r.de||p.financeiroDataMs>=Date.parse(r.de))&&p.financeiroDataMs<Date.parse(r.ate)).sort((a,b)=>b.financeiroDataMs-a.financeiroDataMs||b.numeroPedido-a.numeroPedido)};}
 return {
  listar(aba,cursor,periodo,filtros){const r=selecionar(aba,periodo,filtros),offset=cursor===null?0:Number(cursor);if(!Number.isSafeInteger(offset)||offset<0||offset%PAGINA_FINANCEIRO!==0)throw Error('Página simulada inválida.');return {itens:r.itens.slice(offset,offset+PAGINA_FINANCEIRO),cursor:offset+PAGINA_FINANCEIRO<r.itens.length?String(offset+PAGINA_FINANCEIRO):null,janela:r.janela,periodo:r.periodo};},
  resumo(periodo,clienteId){const totais=Object.fromEntries(abas.map(a=>{const r=selecionar(a,a==='pendentes'||a==='estornos'?{todas:true}:periodo,clienteId===undefined?{}:{clienteId:clienteId||'__sem_cliente__'});return [a,{quantidade:r.itens.length,totalCentavos:r.itens.reduce((s,p)=>s+p.totalCentavos,0)}];}));return {...totais,periodo:selecionar('recebidos',periodo).periodo};},
  clientes:()=>clientes.map(c=>({...c})),
  adicionarCliente(nome){nome=nome?.trim();if(!nome||nome.length>100)throw Error('Informe o nome do cliente.');const id=`cliente-demo-novo-${++sequencia}`;clientes.push({id,nome});return id;},
  lancamentos:()=>registros.filter(p=>p.manual).map(p=>({...p,manual:{...p.manual},estado:classificar(p)})),
  historico(clienteId){return registros.filter(p=>(p.manual?.clienteId??p.clienteId)===clienteId&&clientes.some(c=>c.id===clienteId)).map(p=>({...p,estado:classificar(p)}));},
  criarLancamento,
  operarLancamento(id,revisao,entrada){const i=registros.findIndex(p=>p.id===id&&p.manual),p=registros[i];if(!p||p.revisaoFinanceira!==revisao)throw Error('Lançamento alterado.');const estado=classificar(p),t=agora().getTime();let alteracao;
   if(entrada.acao==='receber'&&estado==='pendentes'&&parcelasValidas(entrada.parcelas,p.totalCentavos,{pixDemo:true})&&destinosDemoValidos(entrada.parcelas,entrada.destinosDemo))alteracao={pagamento:'confirmado',parcelas:entrada.parcelas.map(x=>({...x})),destinosDemo:[...entrada.destinosDemo]};
   else if(entrada.acao==='solicitar-estorno'&&estado==='recebidos'&&entrada.motivo?.trim().length>=3)alteracao={situacao:'cancelado',motivoCancelamento:entrada.motivo.trim(),recebidoEmAntesEstorno:p.financeiroDataMs};
   else if(entrada.acao==='cancelar-solicitacao-estorno'&&estado==='estornos'&&entrada.motivo?.trim().length>=3&&entrada.motivo.length<=300)alteracao={situacao:'finalizado',motivoCancelamento:null,motivoEstorno:undefined,financeiroDataMs:p.recebidoEmAntesEstorno??p.criadoEmMs,ultimoCancelamentoEstorno:{data:janelaFinanceira(FUSO,agora()).hoje,motivo:entrada.motivo.trim()}};
   else if(entrada.acao==='estornar'&&estado==='estornos'&&entrada.motivo?.trim().length>=3)alteracao={pagamento:'estornado',motivoEstorno:entrada.motivo.trim()};
   else throw Error('Operação ou dados inválidos para este lançamento.');
   registros[i]={...p,...alteracao,revisaoFinanceira:p.revisaoFinanceira+1,atualizadoEmMs:t,financeiroDataMs:t,...(entrada.acao==='cancelar-solicitacao-estorno'?{financeiroDataMs:alteracao.financeiroDataMs}:{})};
  },
  confirmar(pedido,entrada){const i=registros.findIndex(p=>p.id===pedido.id),p=registros[i];if(!p||p.manual||p.revisaoFinanceira!==pedido.revisaoFinanceira||acaoRecebimento(p)!==entrada.acao)throw Error('Registro simulado alterado. Atualize a página.');
   if(entrada.acao==='receber'&&(!parcelasValidas(entrada.parcelas,p.totalCentavos,{pixDemo:true})||!destinosDemoValidos(entrada.parcelas,entrada.destinosDemo)))throw Error('Confira valores e destinos fictícios.');
   if(entrada.acao==='estornar'&&(typeof entrada.motivo!=='string'||entrada.motivo.trim().length<3))throw Error('Informe o motivo do estorno.');
   const t=agora().getTime();registros[i]={...p,pagamento:entrada.acao==='receber'?'confirmado':'estornado',revisaoFinanceira:p.revisaoFinanceira+1,atualizadoEmMs:t,financeiroDataMs:t,...(entrada.acao==='receber'?{parcelas:entrada.parcelas.map(x=>({...x})),destinosDemo:[...entrada.destinosDemo]}:{})};
  }
 };
}
