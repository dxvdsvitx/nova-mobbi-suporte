import {executarComRecibo,caminhoDoRecibo} from '@mobbi/fundacao/recibo';
import {materializarApoioPedido} from '../pedidos/projecoes-apoio.model.mjs';
import {prepararOperacaoCanonica,projetarEntregaOperacional} from './delivery-canonico-direto.model.mjs';
import {startAfter,arrayUnion,serverTimestamp,setDoc} from 'firebase/firestore';
import {COLECAO_DELIVERY_CF,adicionarEventoDeliveryCF,projetarDeliveryCF} from './delivery-contingencia.model.mjs';
import {cotarFretePedido,fretesVazios,validarDelivery,planejarAlteracaoFretes,estadoFinanceiroDaEntrega} from '../../../../../infra/cloudflare/pedidos/src/delivery.mjs';
import {planejarCaixaCancelamento,MOTIVO_CANCELAMENTO_ENTREGA} from '../../../../../infra/cloudflare/pedidos/src/cancelamento-entrega.mjs';
import {prepararArquivoFrete} from './fretes-historico.model.mjs';
import {dadosLojaValidos} from '../../../../../infra/cloudflare/pedidos/src/configuracoes.mjs';
import {formatarEndereco} from '../configuracoes/configuracoes.model.mjs';
import {permissoesDoVinculo,permissaoConcedida} from '../usuarios/permissoes.model.mjs';
import {validarProjecao,CAMINHO_PROJECAO} from '../pedidos/contingencia-web.model.mjs';
import {CAMINHO_CONTADORES_3F} from '../pedidos/contadoresFila.model.mjs';
import {materializarAvisoOperacionalRefinado,COLECAO_NOVOS,COLECAO_AVISOS} from '../notificacoes/persistencia.model.mjs';
const assert=(x,m='Operação Delivery não autorizada ou corrida alterada.')=>{if(!x)throw Error(m);};
const id=v=>typeof v==='string'&&/^p_[a-f0-9]{48}$/.test(v);
const migracoesPorBanco=new WeakMap();
const acoes={aceitar:'corridas.aceitar',agrupar:'corridas.agrupar',desagrupar:'corridas.agrupar',entregar:'corridas.finalizar',ocorrencia:'corridas.ocorrencias',cancelar:'entregas.cancelar'};
export function criarDeliveryContingenciaSDK({db,doc,collection,query,where,limit,getDocFromServer,getDocsFromServer,runTransaction,identidade,tenant,uidResponsavel,conferirSessao=()=>{},agora=Date.now,gerar=()=>crypto.randomUUID()}){
 const b='estabelecimentos/'+tenant,ref=p=>doc(db,p),path=pid=>b+'/'+COLECAO_DELIVERY_CF+'/'+pid;
 const dados=s=>s.exists()?s.data():null,ler=async p=>dados(await getDocFromServer(ref(p)));
 const politica=async()=>{conferirSessao();const p=validarProjecao(await ler(CAMINHO_PROJECAO));conferirSessao();return p;};
 async function contexto(leitura,esperada){
  const [v,p]=await Promise.all([leitura('acessosWeb/'+identidade.uid),leitura(CAMINHO_PROJECAO)]);
  const pol=validarProjecao(p);
  assert(pol.ativa&&pol.versao===esperada.versao,'Modo operacional alterado. Atualize a tela.');
  assert(v?.uid===identidade.uid&&v.email===identidade.email&&v.estabelecimentoId===tenant&&v.ativo===true&&v.revogado!==true);
  const dono=identidade.uid===uidResponsavel&&v.papel==='responsavel'&&v.gestaoWeb!==true;
  const c=dono?null:await leitura('convitesWeb/'+identidade.email),permissoes=dono?[]:permissoesDoVinculo(v,c);
  assert(dono||v.papel==='colaborador'&&v.gestaoWeb===true&&permissoes);
  const nome=v.nome??identidade.email;assert(typeof nome==='string'&&nome.length>0&&nome.length<=160);
  return {dono,permissoes,ator:{uid:identidade.uid,nome,papel:dono?'responsavel':'colaborador'},pode:a=>dono||permissaoConcedida(permissoes,'delivery.'+a)};
 }
 async function listarDocs(ctx,visao,caixaId=null,canonico=false){
  const col=collection(db,b,canonico?(ctx.dono?'deliveryEntregas':'deliveryOperacional'):COLECAO_DELIVERY_CF),gestor=visao==='entregas'||ctx.dono;
  // Pendências atravessam expedientes. Histórico encerrado não ocupa a consulta diária.
  const status=canonico?'status':'estado.status',entregador=canonico?'entregadorId':'estado.entregadorId';
  const proprio=gestor?[]:[where(entregador,'==',identidade.uid)];
  const filtros=[[where(status,'==','disponivel')],[where(status,'==','rota'),...proprio],...(caixaId?[[where('caixaId','==',caixaId),...proprio]]:[])];
  const docs=new Map();
  for(const fs of filtros){
   let cursor;
   while(true){
    const snap=await getDocsFromServer(query(col,...fs,...(cursor?[startAfter(cursor)]:[]),limit(201)));
    conferirSessao();
    for(const x of snap.docs)docs.set(x.id,x.data());
    assert(docs.size<=6000,'Limite de corridas simultâneas/expediente atingido. Confira a operação.');
    if(snap.size<201)break;cursor=snap.docs.at(-1);
   }
  }
  return [...docs.values()];
 }
 async function executar(p,esperada){
  conferirSessao();const ctx=await contexto(ler,esperada);
  if(p.acao==='cotar'||p.acao==='fretes'){
   assert(p.acao==='cotar'?ctx.dono:ctx.pode('fretes.consultar'),'Ação não autorizada.');
   validarDelivery({estabelecimentoId:tenant,...p});
   if(p.acao==='cotar'){
    return cotarFretePedido({ler:ps=>Promise.all(ps.map(ler))},tenant,p.atendimento,p.subtotalCentavos,{avulso:p.avulso,autorUid:identidade.uid});
   }
   const [d,l]=await Promise.all([ler(b+'/deliveryFretes/atual'),ler(b+'/configuracoes/loja')]);
   return {...(d??fretesVazios(tenant)),enderecoLoja:l?formatarEndereco(l.endereco):'',enderecoOperacao:l?.endereco??null,origemLoja:l?.localizacao??null,revisaoOrigem:l?.revisaoOrigem??0,revisarOrigem:(d?.bairros??[]).some(x=>x.origem==='OpenStreetMap'&&(!l?.localizacao||d.origemBairros?.[x.id]!==l.revisaoOrigem)),modoContingencia:true};
  }
  if(['bairro','mapear','reajustar','resolver-origem'].includes(p.acao)){
   const acao=validarDelivery({estabelecimentoId:tenant,...p});
   const perm=({bairro:'gerenciar',mapear:'mapear',reajustar:'reajustar','resolver-origem':'mapear'})[p.acao];
   // As alterações em lote do documento legado ficam sob o responsável até
   // haver regras por bairro capazes de provar cada parcela da alteração.
   assert(ctx.pode('fretes.'+perm)&&(ctx.dono||p.acao==='bairro'||p.acao==='resolver-origem'),'Alteração indisponível para este acesso no momento.');
   return runTransaction(db,async tx=>{
    const l=async p=>dados(await tx.get(ref(p))),c=await contexto(l,esperada);
    assert(c.pode('fretes.'+perm)&&(c.dono||p.acao==='bairro'||p.acao==='resolver-origem'));
    const lojaPath=b+'/configuracoes/loja',fretesPath=b+'/deliveryFretes/atual';
    const [loja,tabela]=await Promise.all([l(lojaPath),l(fretesPath)]);
    const histPath=b+'/deliveryFretesHistorico/'+(tabela?.revisao??0),hist=await l(histPath);
    assert(dadosLojaValidos(loja,tenant),'Cadastre o endereço em Dados da loja.');
    const em=agora(),arquivo=prepararArquivoFrete(tabela,loja,hist);
    if(p.acao==='resolver-origem'){
     assert(acao.revisaoOrigem===loja.revisaoOrigem,'Endereço da loja alterado. Atualize Fretes.');
     if(loja.localizacao)return {origemLoja:loja.localizacao,revisaoOrigem:loja.revisaoOrigem};
     const novo={...loja,localizacao:acao.localizacao,revisao:loja.revisao+1,revisaoOrigem:loja.revisaoOrigem+1,atualizadoPorUid:identidade.uid,atualizadoEm:em};
     conferirSessao();tx.set(ref(histPath),arquivo);tx.set(ref(lojaPath),novo);tx.set(ref(fretesPath),{...(tabela??fretesVazios(tenant)),revisao:(tabela?.revisao??0)+1,atualizadoPorUid:identidade.uid,atualizadoEm:em});
     return {origemLoja:novo.localizacao,revisaoOrigem:novo.revisaoOrigem,revisao:(tabela?.revisao??0)+1};
    }
    const novo=planejarAlteracaoFretes(acao,tabela??fretesVazios(tenant),loja,{ator:c.ator,agora:em});
    conferirSessao();tx.set(ref(histPath),arquivo);tx.set(ref(fretesPath),novo);
    return {...novo,enderecoLoja:formatarEndereco(loja.endereco),enderecoOperacao:loja.endereco,origemLoja:loja.localizacao,revisaoOrigem:loja.revisaoOrigem,revisarOrigem:novo.bairros.some(x=>x.origem==='OpenStreetMap'&&(!loja.localizacao||novo.origemBairros?.[x.id]!==loja.revisaoOrigem)),modoContingencia:true};
   },{maxAttempts:3});
  }
  if(p.acao==='listar'){
   assert(['entregas','corridas'].includes(p.visao)&&ctx.pode(p.visao+'.consultar'));
   if(ctx.dono)await migrarCorridasCanonicas(esperada);
   const marcador=ctx.dono?{versaoPolitica:esperada.versao}:await ler(b+'/deliveryOperacionalControle/atual');
   const caixa=await ler(b+'/caixaControle/atual'),ds=await listarDocs(ctx,p.visao,caixa?.situacao==='aberto'?caixa.sessaoId:null);
   conferirSessao();
   const visiveis=ds.filter(d=>['disponivel','rota','entregue','cancelado'].includes(d.estado.status)&&(p.visao==='entregas'||d.estado.status==='disponivel'||d.estado.entregadorId===identidade.uid));
   const entregas=[];
   for(const d of visiveis){
    let eventos=[];
    if(d.revisao>0&&(p.visao==='entregas'||d.estado.entregadorId===identidade.uid)){
     const snap=await getDocsFromServer(query(collection(db,path(d.id),'eventos'),limit(101)));
     eventos=snap.docs.sort((a,b)=>Number(a.id)-Number(b.id)).map(x=>x.data());
     assert(eventos.length===d.revisao,'Histórico alterado. Atualize a consulta.');
    }
    const e=projetarDeliveryCF(d,eventos);
    if(ctx.dono&&(p.visao==='entregas'||d.estado.entregadorId===identidade.uid)){
     const reg=await ler(b+'/pedidosContingencia/'+d.id),f=reg?.solicitacao?.conferencia;
     if(reg?.estadoConciliacao==='pendente'&&reg.caixaSessaoId===d.caixaId&&reg.numeroPedido===d.numeroPedido&&Number.isSafeInteger(f?.totalEsperadoCentavos)&&Number.isSafeInteger(f?.frete?.valorCentavos)){e.total=f.totalEsperadoCentavos;e.frete=f.frete.valorCentavos;e.pagamento='Pagamento a conferir';}
    }
    if(!ctx.dono&&ctx.pode(p.visao+'.valores')&&(p.visao==='entregas'||d.estado.entregadorId===identidade.uid)){
     const v=await ler(b+'/deliveryValores/'+d.id).catch(()=>null);
     if(v?.estabelecimentoId===tenant&&v.pedidoId===d.id&&v.caixaId===d.caixaId&&v.provisorio===true){e.total=v.total;e.frete=v.frete;e.pagamento=v.pagamento;}
    }
    entregas.push(e);
   }
   {
    const canonicas=await listarDocs(ctx,p.visao,caixa?.situacao==='aberto'?caixa.sessaoId:null,true);
    const vistos=new Set(entregas.map(x=>x.id));
    for(const d of canonicas){if(vistos.has(d.id))throw Error('Corrida duplicada. Atualize a consulta.');if(['disponivel','rota','entregue','cancelado'].includes(d.status)&&(p.visao==='entregas'||d.status==='disponivel'||d.entregadorId===identidade.uid)){
      const venda=ctx.dono&&(p.visao==='entregas'||d.entregadorId===identidade.uid)?await ler(b+'/pedidos/'+d.id):null;
      const autorizado=!!venda&&venda.estabelecimentoId===tenant&&venda.caixaSessaoId===d.caixaId;
      const escopo=p.visao==='entregas'||d.entregadorId===identidade.uid;
      const h=!ctx.dono&&escopo?await ler(b+'/deliveryHistorico/'+d.id).catch(()=>null):null;
      const v=!ctx.dono&&escopo&&ctx.pode(p.visao+'.valores')?await ler(b+'/deliveryValores/'+d.id).catch(()=>null):null;
      const val=!!v&&v.estabelecimentoId===tenant&&v.pedidoId===d.id&&v.caixaId===d.caixaId&&v.provisorio===false;
      entregas.push({...d,historico:escopo?(ctx.dono?d.historico??[]:h?.historico??[]):[],
        total:autorizado?venda.totalCentavos:val?v.total:null,frete:autorizado?venda.frete?.valorCentavos??null:val?v.frete:null,
        pagamento:autorizado?(['confirmado','pago'].includes(venda.pagamento?.situacao)?'Já pago':'Pagamento a conferir'):val?v.pagamento:null,
        financeiro:autorizado?estadoFinanceiroDaEntrega(venda):null,troco:null});
     }}
   }
   const permissoes=ctx.dono?['delivery.acessar','delivery.entregas.consultar','delivery.corridas.consultar','delivery.entregas.valores','delivery.corridas.valores',...Object.values(acoes).map(a=>'delivery.'+a)]:ctx.permissoes;
   return {base:{sequencia:1,prefixoSaida:'CF-',caixaAtualId:caixa?.situacao==='aberto'?caixa.sessaoId:null,caixas:[],entregas,motoristas:[{id:ctx.ator.uid,nome:ctx.ator.nome}]},ator:ctx.ator,permissoes,modoContingencia:true,consultaParcial:marcador?.versaoPolitica!==esperada.versao||(!ctx.dono&&marcador?.esquema!==3)};
  }
  assert(Object.hasOwn(acoes,p.acao),'Alteração indisponível no momento.');
  assert(ctx.pode(acoes[p.acao]));
  if(p.acao==='cancelar')return cancelar(p,esperada);
  let ids=p.acao==='agrupar'?p.ids:[p.pedidoId];
  if(p.acao==='desagrupar'){
   const [ds,cs]=await Promise.all([listarDocs(ctx,'corridas'),listarDocs(ctx,'corridas',null,true)]);
   ids=[...ds.filter(d=>d.estado.saida===p.saida&&d.estado.status==='rota'&&d.estado.entregadorId===identidade.uid&&d.estado.grupo===true).map(d=>d.id),
    ...cs.filter(d=>d.saida===p.saida&&d.status==='rota'&&d.entregadorId===identidade.uid&&d.grupo===true).map(d=>d.id)];
  }
  assert(Array.isArray(ids)&&ids.length<=4&&new Set(ids).size===ids.length&&ids.every(id),'Selecione até quatro corridas próprias.');
  {
   const canonRef=pid=>b+'/deliveryEntregas/'+pid,viewRef=pid=>b+'/deliveryOperacional/'+pid;
   const leituraCanon=ctx.dono?canonRef:viewRef;
   const canonicas=ctx.dono?null:await listarDocs(ctx,p.acao==='cancelar'?'entregas':'corridas',null,true);

   if(p.acao==='desagrupar'&&!ids.length){
    const cs=await listarDocs(ctx,'corridas',null,true);ids=cs.filter(d=>d.saida===p.saida&&d.status==='rota'&&d.entregadorId===identidade.uid&&d.grupo===true).map(d=>d.id);
   }
   if(ids.length&&ids.length<=4&&ids.every(id)){
    const canon=ctx.dono?await Promise.all(ids.map(x=>ler(canonRef(x)))):ids.map(x=>canonicas.find(d=>d.id===x));
    if(canon.some(Boolean)){
     if(p.acao==='agrupar')return operarMisto(ids,canon.map(Boolean),p,esperada);
     if(!canon.every(Boolean)){
      assert(['agrupar','desagrupar'].includes(p.acao),'Seleção inconsistente.');
      return operarMisto(ids,canon.map(Boolean),p,esperada);
     }
     const resultado=await runTransaction(db,async tx=>{
      const l=async p=>dados(await tx.get(ref(p))),c=await contexto(l,esperada);assert(c.pode(acoes[p.acao]));
      const ds=await Promise.all(ids.map(x=>l(leituraCanon(x))));assert(ds.every((d,i)=>d?.id===ids[i]&&d.estabelecimentoId===tenant));
      const historicos=[];
      for(const d of prepararOperacaoCanonica(ds.map(x=>({...x,historico:x.historico??[]})),p,c.ator,agora(),gerar)){
       const view=projetarEntregaOperacional(d);
       if(c.dono)tx.set(ref(canonRef(d.id)),d);
       else{
        const anterior=ds.find(x=>x.id===d.id),patch=Object.fromEntries(Object.entries(view).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(anterior[k])));
        tx.update(ref(canonRef(d.id)),{...patch,historico:arrayUnion(d.historico.at(-1))});
       }
       tx.set(ref(viewRef(d.id)),view);
       historicos.push({id:d.id,event:d.historico.at(-1)});
      }
      conferirSessao();return {ok:true,historicos};
     },{maxAttempts:3});
     await sincronizarHistoricos(resultado.historicos);
     return {ok:true};
    }
   }
  }
  assert(ids.length>=1&&ids.length<=4,'Selecione até quatro corridas próprias.');
  const grupo='CF-'+identidade.uid+'-'+gerar();
  return runTransaction(db,async tx=>{
   const lendo=async p=>dados(await tx.get(ref(p))),c=await contexto(lendo,esperada);assert(c.pode(acoes[p.acao]));
   const ds=await Promise.all(ids.map(x=>lendo(path(x))));
   assert(ds.every((d,i)=>d?.id===ids[i]&&d.estabelecimentoId===tenant));
   if(p.acao==='agrupar')assert(ds.length>=2&&new Set(ds.map(d=>d.estado.saida)).size>=2);
   if(p.acao==='desagrupar')assert(ds.every(d=>d.estado.saida===p.saida&&d.estado.grupo===true));
   const em=agora();
   const eventos=ds.map((d,i)=>({acao:p.acao,uid:c.ator.uid,nome:c.ator.nome,em,
     saida:p.acao==='agrupar'||p.acao==='aceitar'?grupo:p.acao==='desagrupar'?'CF-'+identidade.uid+'-'+gerar():'',
     ordem:p.acao==='agrupar'?i+1:['aceitar','desagrupar'].includes(p.acao)?1:0,
     motivo:String(p.motivo??'').trim(),observacao:String(p.observacao??'').trim(),retornar:p.retornar===true,...(p.acao==='agrupar'?{membros:[...ids],saidasAnteriores:ds.map(x=>x.estado.saida)}:{})}));
   const novos=ds.map((d,i)=>adicionarEventoDeliveryCF(d,eventos[i]));
   conferirSessao();for(let i=0;i<ids.length;i++){tx.update(ref(path(ids[i])),{estado:novos[i].estado,revisao:novos[i].revisao,ultimoEm:novos[i].ultimoEm});tx.set(ref(path(ids[i])+'/eventos/'+novos[i].revisao),eventos[i]);}
   return {ok:true,provisorio:true};
  },{maxAttempts:3});
 }

 async function cancelar(p,esperada,comando=null){
  const pid=p.pedidoId,motivo=typeof p.motivo==='string'?p.motivo.trim():'';
  assert(id(pid)&&motivo&&motivo.length<=300,'Motivo ou pedido invalido.');
  const caminho=(col,key=pid)=>b+'/'+col+'/'+key;
  const c=await contexto(ler,esperada);
  assert(c.pode('entregas.cancelar'));
  // O recibo e imutavel e so pode nascer no commit da operacao.
  // Rele-lo apos uma disputa resolve o retorno sem repetir efeitos.
  const caminhoRecibo=comando?caminhoDoRecibo(tenant,comando.id):null;
  const argsRecibo=comando?{caminho:caminhoRecibo,comando:comando.cmd,id:comando.id,impressao:comando.impressao}:null;
  const conferirRecibo=async()=>{
   if(!argsRecibo)return null;
   const recebido=await ler(caminhoRecibo);
   return recebido?executarComRecibo({...argsRecibo,ler:()=>recebido,gravar:()=>{},aplicar:()=>{throw Error('Recibo invalido.');}}):null;
  };
  if(comando)assert(comando.cmd.atorUid===identidade.uid&&comando.cmd.tenantId===tenant);
  const existente=await conferirRecibo();
  if(existente)return existente;
  // As Rules verificam novamente a permissao e a politica no commit.
  try{return await runTransaction(db,async tx=>{
   const ler=async p=>dados(await tx.get(ref(p)));
   const aplicar=async()=>{
    const operacional=await ler(caminho('pedidosOperacionais'));
    assert(operacional?.estabelecimentoId===tenant&&operacional.situacao==='finalizado'&&operacional.versao===3&&operacional.atendimento?.tipo==='entrega');
    assert(operacional.esquemaProjecao===1||operacional.esquemaProjecao===2&&operacional.estadoConciliacao==='pendente');
    const provisoria=operacional.esquemaProjecao===2;
    const entregaPath=provisoria?path(pid):caminho('deliveryEntregas');
    const entregaLeitura=provisoria||c.dono?entregaPath:caminho('deliveryOperacional');
    const historicoPath=caminho('deliveryHistorico');
    const [entrega,sessao,historico]=await Promise.all([
     ler(entregaLeitura),ler(caminho('caixas',operacional.caixaSessaoId)),
     provisoria||c.dono?null:ler(historicoPath)
    ]);
    assert(entrega?.id===pid&&entrega.estabelecimentoId===tenant&&entrega.caixaId===operacional.caixaSessaoId);
    // A ancora das Rules valida o controle atual no commit do caixa aberto.
    const contadores=sessao?.situacao==='aberto'?await ler(b+'/'+CAMINHO_CONTADORES_3F):null;
    const em=agora(),{resumo,origemFechada}=planejarCaixaCancelamento({tenant,pedido:operacional,sessao,contadores});
    const perfil=c.dono||permissaoConcedida(c.permissoes,'pedidos.valores')?'atendimento':'cozinha';
    const patch={situacao:'cancelado',versao:4,atualizadoEm:serverTimestamp()};
    const comercial={motivoCancelamento:MOTIVO_CANCELAMENTO_ENTREGA,comentarioCancelamento:motivo};
    const evento={tipo:'operacao',acao:'cancelar',atorUid:c.ator.uid,perfil,versao:4,
     anterior:'finalizado',proxima:'cancelado',motivo:MOTIVO_CANCELAMENTO_ENTREGA,comentario:motivo};
    const aviso=materializarAvisoOperacionalRefinado(pid,{...operacional,...patch},evento);
    const {perfilAutor,...avisoFinanceiro}=aviso.dados;
    const registro=caminho(provisoria?'pedidosContingencia':'pedidos');

    const eventoDelivery=provisoria?{acao:'cancelar',uid:c.ator.uid,nome:c.ator.nome,em,saida:'',ordem:0,motivo,observacao:'',retornar:false}:null;
    const nova=provisoria?adicionarEventoDeliveryCF(entrega,eventoDelivery):
     prepararOperacaoCanonica([{...entrega,historico:c.dono?entrega.historico??[]:historico?.historico??[]}],p,c.ator,em,gerar)[0];
    const marca={pedidoId:pid,caixaSessaoId:operacional.caixaSessaoId,versao:4,atorUid:c.ator.uid,
     origemFechada,provisoria,politicaVersao:esperada.versao,atualizadoEm:serverTimestamp(),
     ...(comando?{comandoId:comando.id}:{})};
    conferirSessao();
    if(provisoria){
     tx.update(ref(entregaPath),{estado:nova.estado,revisao:nova.revisao,ultimoEm:nova.ultimoEm});
     tx.set(ref(entregaPath+'/eventos/'+nova.revisao),eventoDelivery);
    }else{
     const view=projetarEntregaOperacional(nova);
     tx.update(ref(entregaPath),{status:'cancelado',cancelamento:nova.cancelamento,historico:arrayUnion(nova.historico.at(-1))});
     tx.set(ref(caminho('deliveryOperacional')),view);
     tx.set(ref(historicoPath),{esquema:1,estabelecimentoId:tenant,id:pid,historico:nova.historico});
     tx.update(ref(registro),{...patch,...comercial});
    }
    tx.update(ref(caminho('pedidosOperacionais')),{...patch,...(provisoria?{}:{motivoCancelamento:MOTIVO_CANCELAMENTO_ENTREGA})});
    tx.update(ref(caminho('pedidosOperacionaisValores')),{...patch,...(provisoria?{}:comercial)});
    tx.set(ref(registro+'/eventos/operacao-4'),{...evento,criadoEm:serverTimestamp()});
    tx.set(ref(caminho(COLECAO_NOVOS,aviso.id)),{...aviso.dados,criadoEm:serverTimestamp()});
    tx.set(ref(caminho(COLECAO_AVISOS,aviso.id)),{...avisoFinanceiro,perfil,criadoEm:serverTimestamp()});
    tx.set(ref(caminho('cancelamentosEntrega')),marca);
    if(resumo){
     tx.update(ref(b+'/'+CAMINHO_CONTADORES_3F),resumo);
     tx.set(ref(caminho('contingenciaTransicoes','atual')),{pedidoId:pid,versao:4,revisao:resumo.revisao,
      atorUid:c.ator.uid,politicaVersao:esperada.versao,atualizadoEm:serverTimestamp()});
    }
    return {versao:4,dados:{ok:true,provisorio:provisoria,pedidoId:pid,operacao:'delivery.cancelar'}};
   };
   if(!argsRecibo)return (await aplicar()).dados;
   return executarComRecibo({...argsRecibo,ler:()=>null,gravar:(path,d)=>tx.set(ref(path),d),aplicar});
  },{maxAttempts:3});}catch(erro){
   const confirmado=await conferirRecibo().catch(()=>null);
   if(confirmado)return confirmado;
   throw erro;
  }
 }
 async function operarMisto(ids,tiposCanon,p,esperada){
  const canonRef=pid=>b+'/deliveryEntregas/'+pid,viewRef=pid=>b+'/deliveryOperacional/'+pid;
  const resultado=await runTransaction(db,async tx=>{
   const l=async p=>dados(await tx.get(ref(p))),c=await contexto(l,esperada);
   assert(c.pode('corridas.agrupar'));
   const ds=await Promise.all(ids.map((x,i)=>l(tiposCanon[i]?(c.dono?canonRef(x):viewRef(x)):path(x))));
   assert(ds.every((d,i)=>d?.id===ids[i]&&d.estabelecimentoId===tenant));
   const estados=ds.map((d,i)=>tiposCanon[i]?d:d.estado),saidasAnteriores=estados.map(d=>d.saida);
   assert(estados.every(d=>d.status==='rota'&&d.entregadorId===identidade.uid&&d.saida));
   const agrupar=p.acao==='agrupar',em=agora(),saida='CF-'+identidade.uid+'-'+gerar()+'-M';
   if(agrupar)assert(ids.length>=2&&new Set(saidasAnteriores).size>=2);
   else assert(estados.every(d=>d.grupo===true&&d.saida===p.saida));
   const tipos=tiposCanon.map(x=>x?'canonico':'diario');
   conferirSessao();
   const historicos=[];
   if(agrupar)tx.set(ref(b+'/deliveryGrupos/'+saida),{esquema:1,estabelecimentoId:tenant,uid:identidade.uid,saida,membros:ids,tipos,saidasAnteriores,em});
   for(let i=0;i<ids.length;i++){
    const d=ds[i],estado=estados[i],ordem=agrupar?i+1:1;
    if(tiposCanon[i]){
     const novaSaida=agrupar?saida:'S-'+gerar()+'-1';
     const h={em,acao:agrupar?'Agrupamento':'Desagrupamento',detalhe:estado.saida+' → '+novaSaida+' · '+identidade.uid,atorUid:identidade.uid,...(agrupar?{membros:ids,saidasAnteriores}:{})};
     const patch={saida:novaSaida,ordemSaida:ordem,grupo:agrupar};
     tx.update(ref(canonRef(ids[i])),{...patch,historico:arrayUnion(h)});
     tx.set(ref(viewRef(ids[i])),{...projetarEntregaOperacional(d),...patch});
     historicos.push({id:ids[i],event:h});
    }else{
     const e={acao:p.acao,uid:c.ator.uid,nome:c.ator.nome,em,saida:agrupar?saida:'CF-'+identidade.uid+'-'+gerar(),ordem,motivo:'',observacao:'',retornar:false,...(agrupar?{membros:ids,saidasAnteriores}:{})};
     const novo=adicionarEventoDeliveryCF(d,e);
     tx.update(ref(path(ids[i])),{estado:novo.estado,revisao:novo.revisao,ultimoEm:novo.ultimoEm});
     tx.set(ref(path(ids[i])+'/eventos/'+novo.revisao),e);
    }
   }
   return {ok:true,historicos};
  },{maxAttempts:3});
  await sincronizarHistoricos(resultado.historicos);
  return {ok:true};
 }
 // A corrida e seu histórico autoritativo já foram confirmados no commit.
 // Espelhos de grupos são atualizados separadamente para não exceder o
 // orçamento de expressões/acessos das regras do Firestore. Nunca reexecutar
 // uma corrida confirmada se o espelho não for atualizado.
 async function sincronizarHistoricos(eventos){
  await Promise.allSettled(eventos.map(async ({id,event})=>{
   conferirSessao();
   await setDoc(ref(b+'/deliveryHistorico/'+id),{esquema:1,estabelecimentoId:tenant,id,historico:arrayUnion(event)},{merge:true});
  }));
 }
 async function migrarCorridasCanonicas(esperada){
  const ctx=await contexto(ler,esperada);assert(ctx.dono);
  let mapa=migracoesPorBanco.get(db);
  if(!mapa){mapa=new Map();migracoesPorBanco.set(db,mapa);}
  const chave=tenant+':'+identidade.uid+':'+esperada.versao;
  if(mapa.has(chave))return mapa.get(chave);
  const caminhoMarcador=b+'/deliveryOperacionalControle/atual';
  const tarefa=(async()=>{
   const caixa=await ler(b+'/caixaControle/atual'),ds=await listarDocs(ctx,'entregas',caixa?.situacao==='aberto'?caixa.sessaoId:null,true);
   // Backfill das projeções do expediente anterior à atualização, por páginas.
   // Não materializar documentos de outras lojas, nem consultar o Worker.
   if(caixa?.situacao==='aberto'){
    let cursor,quantidade=0;
    do{
     const page=await getDocsFromServer(query(collection(db,b,'pedidosOperacionais'),where('caixaSessaoId','==',caixa.sessaoId),...(cursor?[startAfter(cursor)]:[]),limit(16)));
     for(const x of page.docs){conferirSessao();await materializarApoioPedido({db,doc,runTransaction,tenant,id:x.id,esperada,identidade,conferirSessao});}
     quantidade+=page.size;assert(quantidade<=6000,'Expediente excede o limite de atualização.');
     cursor=page.size===16?page.docs.at(-1):null;
    }while(cursor);
   }
   let escritas=0;
   for(const d of ds){
    if(d.caixaId!==caixa?.sessaoId&&await ler(b+'/pedidosOperacionais/'+d.id))await materializarApoioPedido({db,doc,runTransaction,tenant,id:d.id,esperada,identidade,conferirSessao});
    const alterou=await runTransaction(db,async tx=>{
     const l=async p=>dados(await tx.get(ref(p))),c=await contexto(l,esperada);assert(c.dono);
     const [atual,espelho,hist]=await Promise.all([l(b+'/deliveryEntregas/'+d.id),l(b+'/deliveryOperacional/'+d.id),l(b+'/deliveryHistorico/'+d.id)]);
     assert(atual?.id===d.id&&atual.estabelecimentoId===tenant);
     const novo=projetarEntregaOperacional(atual),ord=v=>Array.isArray(v)?v.map(ord):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ord(v[k])])):v;
     const espAlterado=JSON.stringify(ord(novo))!==JSON.stringify(ord(espelho)),novoHist={esquema:1,estabelecimentoId:tenant,id:d.id,historico:atual.historico??[]};
     conferirSessao();if(espAlterado)tx.set(ref(b+'/deliveryOperacional/'+d.id),novo);
     if(JSON.stringify(ord(novoHist))!==JSON.stringify(ord(hist)))tx.set(ref(b+'/deliveryHistorico/'+d.id),novoHist);
     return espAlterado;
    },{maxAttempts:3});
    if(alterou)escritas++;
   }
   await runTransaction(db,async tx=>{
    const l=async p=>dados(await tx.get(ref(p))),c=await contexto(l,esperada);assert(c.dono);
    const atual=await l(caminhoMarcador);
    if(atual?.versaoPolitica===esperada.versao&&atual.esquema===3)return;
    conferirSessao();tx.set(ref(caminhoMarcador),{esquema:3,estabelecimentoId:tenant,versaoPolitica:esperada.versao,atualizadoPorUid:identidade.uid,atualizadoEm:agora()});
   },{maxAttempts:3});
   return escritas;
  })();
  mapa.set(chave,tarefa);
  try{return await tarefa;}catch(e){mapa.delete(chave);throw e;}
 }
 return {politica,executar,cancelar,migrarCorridasCanonicas};
}
