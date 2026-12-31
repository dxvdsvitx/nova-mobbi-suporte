import {projetarApoioFinanceiro,COLECAO_APOIO_FINANCEIRO} from './financeiro-projecoes-escopo.mjs';
import {intencaoSequenciada,payloadRegistrado,instanteRegistrado} from './recebimento-direto-contrato.mjs';
import {assinaturaEfeitos} from './contingencia-financeira-efeitos.mjs';
import {fretesVazios} from './delivery.mjs';
import {projetarEntregaOperacional} from '../../../../apps/web/src/modules/delivery/delivery-canonico-direto.model.mjs';
import {prepararLiquidacaoPedidoAtomica} from './car-pedidos-liquidacao.mjs';
import {janelaFinanceira} from '../../../../apps/web/src/modules/financeiro/periodo.model.mjs';
import {prepararIndiceCem} from './cem-indice.mjs';
import {cursorFinanceiroValido,PAGINA_FINANCEIRO} from '../../../../apps/web/src/modules/financeiro/periodo.model.mjs';
/** Adapter Firestore REST para transação de criação atômica. Sem consulta global.
 * A credencial OAuth vem EXCLUSIVAMENTE do Worker (nunca do navegador).
 */
import {FalhaPedido} from './operacao.mjs';
import {materializarAviso,materializarAvisoNovo3H2,materializarAvisoOperacionalRefinado,COLECAO_AVISOS,COLECAO_NOVOS} from '../../../../apps/web/src/modules/notificacoes/persistencia.model.mjs';
import {materializarAvisoDelivery,COLECAO_EVENTOS_DELIVERY} from '../../../../apps/web/src/modules/delivery/deliveryEventos.model.mjs';
import {CAMINHO_CONTADORES_3F,normalizarContadores3F} from '../../../../apps/web/src/modules/pedidos/contadoresFila.model.mjs';
import {projetarPedido3B,COLECOES_3B} from '../../../../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
const ID=/^[A-Za-z0-9_-]{1,128}$/;
const DB=/^[A-Za-z0-9-]{4,100}$/;
const MAX_DEPTH=16;
function tipoValor(v,depth=0){
  if(depth>MAX_DEPTH||!v||typeof v!=='object'||Array.isArray(v))throw new Error('Valor Firestore inválido.');
  if(Object.hasOwn(v,'stringValue'))return v.stringValue;
  if(Object.hasOwn(v,'integerValue')){const n=Number(v.integerValue);if(!Number.isSafeInteger(n))throw new Error('Inteiro Firestore inválido.');return n;}
  if(Object.hasOwn(v,'doubleValue')){const n=Number(v.doubleValue);if(!Number.isFinite(n))throw new Error('Valor numérico Firestore inválido.');return n;}
  if(Object.hasOwn(v,'booleanValue'))return v.booleanValue;
  if(Object.hasOwn(v,'nullValue'))return null;
  if(Object.hasOwn(v,'timestampValue'))return v.timestampValue;
  if(Object.hasOwn(v,'mapValue'))return decodificarCampos(v.mapValue?.fields||{},depth+1);
  if(Object.hasOwn(v,'arrayValue'))return (v.arrayValue?.values||[]).map(x=>tipoValor(x,depth+1));
  throw new Error('Tipo Firestore não suportado.');
}
export function decodificarCampos(campos={},depth=0){
  if(depth>MAX_DEPTH||!campos||typeof campos!=='object'||Array.isArray(campos))throw new Error('Campos Firestore inválidos.');
  return Object.fromEntries(Object.entries(campos).map(([k,v])=>[k,tipoValor(v,depth+1)]));
}
function codificarValor(v,depth=0){
  if(depth>MAX_DEPTH)throw new Error('Documento excede profundidade permitida.');
  if(v===null)return {nullValue:null};
  if(typeof v==='string')return {stringValue:v};
  if(typeof v==='boolean')return {booleanValue:v};
  if(typeof v==='number'&&Number.isSafeInteger(v))return {integerValue:String(v)};
  if(typeof v==='number'&&Number.isFinite(v))return {doubleValue:v};
  if(Array.isArray(v))return {arrayValue:{values:v.map(x=>codificarValor(x,depth+1))}};
  if(v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype)
    return {mapValue:{fields:codificarCampos(v,depth+1)}};
  throw new Error('Campo Firestore não serializável.');
}
export function codificarCampos(obj,depth=0){
  if(!obj||typeof obj!=='object'||Array.isArray(obj))throw new Error('Documento inválido.');
  return Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,codificarValor(v,depth+1)]));
}
function caminhoValido(path){return typeof path==='string'&&(path.split('/').every(s=>ID.test(s))||(/^convitesWeb\/[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(path)&&path.length<=266));}
export function abrirTransacaoPedidos(projectId,token,{origin='https://firestore.googleapis.com',fetcher=fetch,avisosIndividuais=false,cemIndexado=false,carLaboratorio=false,carPedidosLaboratorio=false,carPilotoTenant=null,conciliacaoPilotoTenant=null,visaoGeralPilotoTenant=null,agoraCarPedidos=()=>new Date(),apoioFinanceiroEscopos=false}={}){
  if(typeof projectId!=='string'||!DB.test(projectId)||typeof token!=='string'||!token)throw new Error('Credenciais Firestore inválidas.');
  if(cemIndexado&&!['demo-mobbi-contas-pagar','gestao-mobbi-v2'].includes(projectId))throw Error('Projeto não autorizado para índice CEM.');
  if(carLaboratorio&&(!cemIndexado||projectId!=='demo-mobbi-contas-pagar'||!/^http:\/\/(127\.0\.0\.1|localhost):[0-9]{1,5}$/.test(origin)))throw Error('CAR restrito ao Emulator local.');
  if(carPedidosLaboratorio&&(!carLaboratorio||!cemIndexado))throw Error('Pedidos CAR restritos ao laboratório.');
  const carPiloto=carPilotoTenant!==null;
  if(carPiloto&&(!cemIndexado||carLaboratorio||carPedidosLaboratorio||projectId!=='gestao-mobbi-v2'||origin!=='https://firestore.googleapis.com'||carPilotoTenant!=='0MDFf7OZb2iDZSBPABP5'))throw Error('CAR piloto fora do escopo.');
  if(conciliacaoPilotoTenant!==null&&(!carPiloto||conciliacaoPilotoTenant!==carPilotoTenant))throw Error('Conciliação fora do piloto autorizado.');
  if(visaoGeralPilotoTenant!==null&&(!carPiloto||visaoGeralPilotoTenant!==conciliacaoPilotoTenant||visaoGeralPilotoTenant!==carPilotoTenant))throw Error('Visão geral fora do piloto autorizado.');
  const conciliacaoPermitida=t=>cemIndexado&&(carLaboratorio&&t==='tenant-cap-ficticio'||conciliacaoPilotoTenant!==null&&t===conciliacaoPilotoTenant);
  const carPermitido=(tenant)=>carLaboratorio||carPiloto&&tenant===carPilotoTenant;
  const pedidoCarPermitido=(tenant)=>carPedidosLaboratorio||carPiloto&&tenant===carPilotoTenant;
  const raiz=`projects/${projectId}/databases/(default)/documents`;
  const base=`${origin}/v1/${raiz}`;
  const metricasVisao={batchGet:0,consultas:0,documentos:0};
  const post=async(sufixo,body)=>{
    // Projeções cumulativas: acompanham toda escrita canônica de cadastro,
    // inclusive a utilização decorrente de CAR/CAP/CEM/pedido. Nenhuma
    // autorização de escrita dessas projeções é concedida ao navegador.
    let quantidadeOriginal=null;
    if(apoioFinanceiroEscopos&&sufixo===':commit'){
      const adicionais=[];
      for(const w of body.writes??[]){
        const path=w.update?.name?.slice(raiz.length+1)??'';
        const m=/^estabelecimentos\/([A-Za-z0-9_-]+)\/financeiroCadastros\/([a-z-]+)$/.exec(path);
        if(!m)continue;
        if(w.updateMask||w.updateTransforms?.length)throw Error('Cadastro parcial sem projeção segura.');
        const [,tenant,secao]=m;
        for(const {id,dados} of projetarApoioFinanceiro(tenant,secao,decodificarCampos(w.update.fields))){
          adicionais.push({update:{name:`${raiz}/estabelecimentos/${tenant}/${COLECAO_APOIO_FINANCEIRO}/${id}`,fields:codificarCampos(dados)}});
        }
      }
      if(adicionais.length){
        quantidadeOriginal=body.writes.length;
        if(new Set([...body.writes,...adicionais].map(w=>w.update?.name??w.delete)).size!==body.writes.length+adicionais.length)throw Error('Projeção duplicada.');
        body={...body,writes:[...body.writes,...adicionais]};
      }
    }
    if(visaoGeralPilotoTenant!==null&&![':beginTransaction',':batchGet',':rollback'].includes(sufixo)&&sufixo!==`/estabelecimentos/${visaoGeralPilotoTenant}:runQuery`)throw Error('Visão geral permite somente leitura.');
    let response;
    try{response=await fetcher(base+sufixo,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body)});}
    catch{throw new FalhaPedido(503,'Firestore indisponível.','rede_firestore');}
    if(!response.ok){
      // Só ABORTED explícito do Firestore permite reiniciar a transação inteira.
      // 409 genérico, 412, erro de rede e resposta perdida não autorizam replay.
      if(response.status===409){
        const detalhe=await response.json().catch(()=>null);
        if(detalhe?.error?.status==='ABORTED')throw new FalhaPedido(409,'Transação concorrente abortada. Confira a fila.','transacao_abortada');
      }
      throw new FalhaPedido([409,412].includes(response.status)?409:503,
        [409,412].includes(response.status)?'Dados alterados durante a confirmação. Revise e tente novamente.':'Firestore indisponível.','transacao_firestore');
    }
    try{let dados=await response.json();if(quantidadeOriginal!==null){if(!Array.isArray(dados.writeResults)||dados.writeResults.length!==body.writes.length)throw Error('Projeções não confirmadas.');dados={...dados,writeResults:dados.writeResults.slice(0,quantidadeOriginal)};}if(visaoGeralPilotoTenant!==null&&Array.isArray(dados)){if(sufixo===':batchGet'){metricasVisao.batchGet++;metricasVisao.documentos+=dados.length;}else if(sufixo.endsWith(':runQuery')){metricasVisao.consultas++;metricasVisao.documentos+=dados.filter(l=>l.document).length;}}return dados;}catch{throw new FalhaPedido(503,'Resposta Firestore inválida.','resposta_firestore');}
  };
  return (async()=>{
    const inicio=await post(':beginTransaction',{options:visaoGeralPilotoTenant!==null?{readOnly:{}}:{readWrite:{}}});
    if(typeof inicio.transaction!=='string'||!inicio.transaction)throw new FalhaPedido(503,'Transação não iniciada.','transacao_firestore');
    const transaction=inicio.transaction;let encerrada=false;let leituraFeita=false;let escritaFeita=false;const lidos=new Map();
    let reciboContingencia=null,reciboConfirmado=false,efeitosContingencia=null,instanteContingencia=null,checkpointContingencia=null;
    async function commitFinanceiro(writes){
      if(!reciboContingencia)return post(':commit',{transaction,writes});
      const extra=reciboContingencia;
      if(efeitosContingencia!==null&&await assinaturaEfeitos(writes)!==efeitosContingencia)throw new FalhaPedido(409,'Efeitos financeiros divergentes; nenhuma gravação realizada.','contingencia_efeitos');
      if(writes.some(w=>w.update?.name===extra.update.name))throw Error('Recibo de contingência duplicado.');
      // O hash foi comparado antes de materializar timestamps. A data da
      // operação permanece a original; apenas o recibo usa o horário de recuperação.
      const efetivos=instanteContingencia===null?writes:writes.map(w=>{
        if(!w.updateTransforms?.length)return w;
        if(w.updateTransforms.some(t=>t.setToServerValue!=='REQUEST_TIME'||t.fieldPath.includes('.')))throw Error('Transformação financeira histórica não suportada.');
        const {updateTransforms,...resto}=w,fields={...w.update.fields};
        for(const t of updateTransforms)fields[t.fieldPath]={timestampValue:instanteContingencia};
        return {...resto,...(w.updateMask?{updateMask:{fieldPaths:[...new Set([...w.updateMask.fieldPaths,...updateTransforms.map(t=>t.fieldPath)])]}}:{}),update:{...w.update,fields}};
      });
      const adicionais=[extra,...(checkpointContingencia?[checkpointContingencia]:[])];
      const r=await post(':commit',{transaction,writes:[...efetivos,...adicionais]});
      if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length+adicionais.length)throw new FalhaPedido(503,'Operação não confirmada. Consulte o recibo.','gravacao_indeterminada');
      reciboConfirmado=true;return {...r,writeResults:r.writeResults.slice(0,writes.length)};
    }

    async function anexarIndice(tx,tenant,alteracoes,writes,hoje){
      if(!cemIndexado){
        // Depois da primeira migração, CAP jamais pode escrever sem atualizar a projeção,
        // mesmo que uma flag seja desligada por engano. Antes da migração não há índice.
        if(projectId==='gestao-mobbi-v2'){const [indice]=await tx.ler([`estabelecimentos/${tenant}/financeiroCemIndice/atual`]);if(indice)throw new FalhaPedido(503,'Indexador financeiro desativado. Operação bloqueada.','cem_indice');}
        return;
      }
      const b=`estabelecimentos/${tenant}/`,paths=['financeiroPagarControle/atual','financeiroCemControle/atual','financeiroCadastros/contas'].map(x=>b+x);
      const faltam=paths.filter(x=>!lidos.has(x));if(faltam.length)await tx.ler(faltam);
      const [cap,cem,cad]=paths.map(x=>lidos.get(x));
      const extras=await prepararIndiceCem(tx,tenant,alteracoes,cap,cem,cad,hoje);
      const vistos=new Set(writes.map(w=>w.update.name));
      for(const {path,dados} of extras){
        const [col,id,...resto]=path.startsWith(b)?path.slice(b.length).split('/'):[];
        if(!['financeiroCemIndice','financeiroCemMeses','financeiroCemPaginas','financeiroCemEstornos'].includes(col)||!ID.test(id??'')||resto.length||!lidos.has(path)||vistos.has(`${raiz}/${path}`)||dados.esquema!==1||dados.estabelecimentoId!==tenant)throw Error('Projeção CEM fora do escopo.');
        const anterior=lidos.get(path);if(col==='financeiroCemEstornos'&&anterior!==null)throw Error('Estorno CEM duplicado.');
        vistos.add(`${raiz}/${path}`);writes.push({update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},currentDocument:{exists:anterior!==null}});
      }
    }
    async function anexarPedidoCar(tx,tenant,evento,writes){
      if(carPiloto&&tenant!==carPilotoTenant)throw Error('Pedido CAR fora do piloto.');
      if(!pedidoCarPermitido(tenant))return;
      const plano=lidos.get(`planosWeb/${tenant}`);
      if(!plano?.fusoHorario)throw Error('Fuso financeiro indisponível.');
      const hoje=janelaFinanceira(plano.fusoHorario,instanteContingencia?new Date(instanteContingencia):agoraCarPedidos()).hoje;
      const alteracoes=await prepararLiquidacaoPedidoAtomica(tx,tenant,evento,hoje);
      const prefix=`estabelecimentos/${tenant}/`,vistos=new Set(writes.map(w=>w.update.name));
      for(const {path,dados} of alteracoes){
        const [col,id,...resto]=path.startsWith(prefix)?path.slice(prefix.length).split('/'):[];
        if(!['financeiroCarPedidos','financeiroCarControle','financeiroCemMovimentos','financeiroCemControle','financeiroCadastros'].includes(col)||!ID.test(id??'')||resto.length||!lidos.has(path)||vistos.has(`${raiz}/${path}`)||dados.esquema!==1||dados.estabelecimentoId!==tenant)throw Error('Pedido CAR fora do escopo.');
        vistos.add(`${raiz}/${path}`);writes.push({update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},currentDocument:{exists:lidos.get(path)!==null},...(col==='financeiroCemMovimentos'?{updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]}:{})});
      }
      if(alteracoes.some(w=>w.path.startsWith(prefix+'financeiroCemMovimentos/')))await anexarIndice(tx,tenant,alteracoes,writes,hoje);
    }
    // Arquiva a fonte anterior na mesma transação do preço/endereço, também
    // quando a alteração ocorre após a retomada da rota HTTP.
    async function arquivarFrete(tx,tenant,writes){
      const b='estabelecimentos/'+tenant+'/',fp=b+'deliveryFretes/atual',lp=b+'configuracoes/loja';
      const [tabela,loja]=await tx.ler([fp,lp]);
      const rev=tabela?.revisao??0;
      if(!Number.isSafeInteger(rev)||rev<0||rev>=2147483647||tabela&&tabela.estabelecimentoId!==tenant)throw Error('Revisão de frete inválida.');
      const hp=b+'deliveryFretesHistorico/'+rev,[hist]=await tx.ler([hp]);
      if(hist!==null)throw Error('Revisão de frete já encerrada.');
      writes.push({update:{name:raiz+'/'+hp,fields:codificarCampos({tabela,loja})},currentDocument:{exists:false},updateTransforms:[{fieldPath:'encerradoEm',setToServerValue:'REQUEST_TIME'}]});
      return {fp,tabela,rev};
    }
    return {
      cemIndexado,carLaboratorio,carPedidosLaboratorio,carPilotoTenant,conciliacaoPilotoTenant,visaoGeralPilotoTenant,
      metricasVisao:()=>({...metricasVisao}),
      // Capacidade interna do recuperador: nunca aceitar dados de recibo do HTTP.
      armarReciboContingenciaFinanceira(path,dados,efeitos=null){
        const m=typeof path==='string'?path.match(/^estabelecimentos\/([A-Za-z0-9_-]{1,128})\/financeiroContingenciaRecibos\/([A-Za-z0-9_-]{1,100})$/):null;
        if(!m||encerrada||escritaFeita||reciboContingencia||!cemIndexado||!lidos.has(path)||lidos.get(path)!==null||dados?.esquema!==1||dados.estabelecimentoId!==m[1]||dados.intencaoId!==m[2]||!['aplicada','descartada'].includes(dados.estado)||typeof dados.payload!=='string'||dados.payload.length>30000||visaoGeralPilotoTenant!==null)throw Error('Recibo de contingência inválido.');
        const origem=`estabelecimentos/${m[1]}/financeiroContingenciaIntencoes/${m[2]}`,d=lidos.get(origem),modo=lidos.get('infraestrutura/pedidosContingencia');
        if(!d||payloadRegistrado(d)!==dados.payload||d.atorUid!==dados.atorUid||d.versaoPolitica!==dados.versaoOrigem||modo?.ativa!==false||modo.versao!==dados.versaoRetorno||modo.versao<=d.versaoPolitica)throw Error('Recibo sem intenção ou política correspondente.');
        if(d.esquema===2?efeitos!==d.efeitos||! /^[a-f0-9]{64}$/.test(efeitos):efeitos!==null)throw Error('Assinatura financeira inválida.');
        if(intencaoSequenciada(d)){
          const cp=`estabelecimentos/${m[1]}/financeiroContingenciaControle/aplicado`,anterior=lidos.get(cp);
          if(!lidos.has(cp)||(anterior?.ordem??0)!==d.ordem-1||(anterior?.ultimoId??'')!==d.anteriorId||dados.estado!=='aplicada')throw Error('Checkpoint financeiro fora de sequência.');
          checkpointContingencia={update:{name:`${raiz}/${cp}`,fields:codificarCampos({esquema:2,ordem:d.ordem,ultimoId:m[2]})},currentDocument:{exists:anterior!==null}};
        }
        efeitosContingencia=efeitos;instanteContingencia=intencaoSequenciada(d)?instanteRegistrado(d):null;reciboContingencia={update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},currentDocument:{exists:false},updateTransforms:[{fieldPath:'conferidoEm',setToServerValue:'REQUEST_TIME'}]};
      },
      async finalizarReciboContingenciaFinanceira(){
        if(!reciboContingencia||encerrada||escritaFeita||reciboConfirmado)throw Error('Recibo indisponível.');escritaFeita=true;await commitFinanceiro([]);encerrada=true;
      },
      reciboContingenciaFinanceiraConfirmado:()=>reciboConfirmado,

      async ler(paths){
        if(encerrada||escritaFeita||!Array.isArray(paths)||!paths.length||paths.length>44||paths.some(p=>!caminhoValido(p)))throw new Error('Leitura transacional inválida.');
        const nomes=paths.map(p=>`${raiz}/${p}`);
        const resposta=await post(':batchGet',{documents:nomes,transaction});
        if(!Array.isArray(resposta)||resposta.length!==nomes.length)throw new FalhaPedido(503,'Resposta Firestore incompleta.','leitura_incompleta');
        const mapa=new Map();
        for(const linha of resposta){
          const nome=linha.found?.name??linha.missing;
          if(!nomes.includes(nome)||mapa.has(nome)||(!linha.found&&!linha.missing))throw new FalhaPedido(503,'Leitura Firestore inconsistente.','leitura_incompleta');
          mapa.set(nome,linha.found?decodificarCampos(linha.found.fields):null);
        }
        for(const [nome,doc] of mapa)lidos.set(nome.slice(raiz.length+1),doc);
        leituraFeita=true;
        return nomes.map(n=>{if(!mapa.has(n))throw new FalhaPedido(503,'Leitura Firestore incompleta.','leitura_incompleta');return mapa.get(n);});
      },
      async criarAtomico(pedidoPath,pedido,eventoPath,evento,reserva,numeracao,integracao3H2,recibo=null){
        if(encerrada||escritaFeita||!leituraFeita||!caminhoValido(pedidoPath)||eventoPath!==`${pedidoPath}/eventos/criacao`)throw new Error('Escrita fora do escopo do pedido.');
        const grava=(path,obj,campos)=>({update:{name:`${raiz}/${path}`,fields:codificarCampos(obj)},currentDocument:{exists:false},
          updateTransforms:campos.map(fieldPath=>({fieldPath,setToServerValue:'REQUEST_TIME'}))});
        const writes=[grava(pedidoPath,pedido,['criadoEm','atualizadoEm',...(integracao3H2?.financeiro?['financeiroRecebidoEm']:[])]),grava(eventoPath,evento,['criadoEm'])];
        if(reserva!==undefined){
          const partes=pedidoPath.match(/^estabelecimentos\/([A-Za-z0-9_-]{1,128})\/pedidos\/(p_[a-f0-9]{48})$/);
          if(!partes||!['normal','encerrada'].includes(reserva)||!ID.test(pedido.criadoPorUid??'')||pedido.estabelecimentoId!==partes[1])throw new Error('Reserva fora do escopo.');
          // Mesmo documento que a rota Firebase deve criar; nunca sobrescrever.
          writes.push({update:{name:`${raiz}/estabelecimentos/${partes[1]}/reservasPedidos/${partes[2]}`,fields:codificarCampos({rota:reserva,atorUid:pedido.criadoPorUid})},currentDocument:{exists:false}});
        }
        if(numeracao!==undefined){
          const partes=pedidoPath.match(/^estabelecimentos\/([A-Za-z0-9_-]{1,128})\/pedidos\/(p_[a-f0-9]{48})$/);
          const {path,incremento}=numeracao;
          if(!partes||reserva!=='normal'||path!==`estabelecimentos/${partes[1]}/caixas/${pedido.caixaSessaoId}`||!caminhoValido(path)||incremento.ultimoPedidoId!==partes[2]||incremento.ultimoNumeroPedido!==pedido.numeroPedido||!Number.isInteger(pedido.numeroPedido)||pedido.numeroPedido<1||pedido.numeroPedido>2147483647)throw Error('Numeração fora do escopo.');
          writes.push({update:{name:`${raiz}/${path}`,fields:codificarCampos({ultimoNumeroPedido:incremento.ultimoNumeroPedido,ultimoPedidoId:incremento.ultimoPedidoId})},updateMask:{fieldPaths:['ultimoNumeroPedido','ultimoPedidoId']},currentDocument:{exists:true}});
        }
        if(integracao3H2!==undefined){
          const m=pedidoPath.match(/^estabelecimentos\/([A-Za-z0-9_-]{1,128})\/pedidos\/(p_[a-f0-9]{48})$/);
          if(!m||!numeracao||reserva!=='normal'||pedido.situacao!=='novo'||pedido.versao!==1||evento.tipo!=='criacao'||evento.proxima!=='novo'||evento.versao!==1)throw Error('Criação integrada fora do escopo.');
          const [,tenant,id]=m,b=`estabelecimentos/${tenant}`,r=normalizarContadores3F(tenant,integracao3H2.resumo);
          if(!r||r.totais.novo<1||Object.values(r.totais).reduce((a,n)=>a+n,0)!==pedido.numeroPedido)throw Error('Resumo integrado inválido.');
          const proj=integracao3H2.projecoes;
          for(const [col,d] of [[COLECOES_3B[0],proj.operacional],[COLECOES_3B[1],proj.valores]]){
            if(d.estabelecimentoId!==tenant||d.situacao!=='novo'||d.versao!==1||d.numeroPedido!==pedido.numeroPedido||d.caixaSessaoId!==pedido.caixaSessaoId)throw Error('Projeção integrada inválida.');
            const {criadoEm,atualizadoEm,...campos}=d;
            writes.push(grava(`${b}/${col}/${id}`,campos,['criadoEm','atualizadoEm']));
          }
          writes.push({update:{name:`${raiz}/${b}/${CAMINHO_CONTADORES_3F}`,fields:codificarCampos(r)},currentDocument:{exists:true}});
          if(integracao3H2.financeiro){
            const {evento:ev,movimento,existe}=integracao3H2.financeiro,mp=`${b}/financeiroCaixas/${pedido.caixaSessaoId}`;
            if(!lidos.has(mp)||existe!==(lidos.get(mp)!==null)||pedido.pagamento?.situacao!=='confirmado'||pedido.pagamento.revisaoFinanceira!==1||ev.pedidoId!==id||ev.estabelecimentoId!==tenant||ev.caixaMovimentoId!==pedido.caixaSessaoId||movimento.estabelecimentoId!==tenant||movimento.caixaSessaoId!==pedido.caixaSessaoId)throw Error('Recebimento inicial fora do escopo.');
            writes.push(grava(`${pedidoPath}/eventos/financeiro-1`,ev,['criadoEm']),{update:{name:`${raiz}/${mp}`,fields:codificarCampos(movimento)},currentDocument:{exists:existe}});
            await anexarPedidoCar(this,tenant,ev,writes);
          }
          const aviso=materializarAvisoNovo3H2(id,proj.operacional,evento);
          writes.push(grava(`${b}/${COLECAO_NOVOS}/${aviso.id}`,aviso.dados,['criadoEm']));
        }
        if(recibo){
          const prefixo=`estabelecimentos/${pedido.estabelecimentoId}/fundacaoComandos/`;
          if(typeof recibo.path!=='string'||!recibo.path.startsWith(prefixo)||!lidos.has(recibo.path)||lidos.get(recibo.path)!==null)throw Error('Recibo inválido.');
          writes.push({update:{name:raiz+'/'+recibo.path,fields:codificarCampos(recibo.dados)},currentDocument:{exists:false}});
        }
        const resultado=await post(':commit',{transaction,writes});
        if(!Array.isArray(resultado.writeResults)||resultado.writeResults.length!==writes.length)throw new FalhaPedido(503,'Gravação não confirmada. Verifique antes de reenviar.','gravacao_indeterminada');
        escritaFeita=true;encerrada=true;
      },
      async reconciliarAtomico(provisorioPath,resultado,promocao,indexado=false){
        const partes=provisorioPath.match(/^estabelecimentos\/([A-Za-z0-9_-]{1,128})\/pedidosContingencia\/(p_[a-f0-9]{48})$/);
        if(encerrada||escritaFeita||!leituraFeita||!partes||!['conciliado','divergente'].includes(resultado?.situacao)||Boolean(promocao)!==(resultado.situacao==='conciliado'))throw Error('Reconciliação fora do escopo.');
        const writes=[{update:{name:`${raiz}/${provisorioPath}`,fields:codificarCampos({conciliacao:resultado,...(indexado?{estadoConciliacao:resultado.situacao}:{})})},updateMask:{fieldPaths:['conciliacao',...(indexado?['estadoConciliacao']:[])]},currentDocument:{exists:true},updateTransforms:[{fieldPath:'conciliacao.processadoEm',setToServerValue:'REQUEST_TIME'}]}];
        if(promocao){
          const path=`estabelecimentos/${partes[1]}/pedidos/${partes[2]}`;
          if(promocao.path!==path||typeof promocao.criadoEm!=='string'||!Number.isFinite(Date.parse(promocao.criadoEm)))throw Error('Promoção inválida.');
          const criar=(p,d,atualizar=false)=>({update:{name:`${raiz}/${p}`,fields:{...codificarCampos(d),criadoEm:{timestampValue:promocao.criadoEm}}},currentDocument:{exists:false},...(atualizar?{updateTransforms:[{fieldPath:'atualizadoEm',setToServerValue:'REQUEST_TIME'}]}:{})});
          writes.push(criar(path,promocao.registro,true),criar(`${path}/eventos/criacao`,promocao.evento));
          if(promocao.integracao3G===true){
            const [tenant,id]=partes.slice(1),b=`estabelecimentos/${tenant}`;
            if(promocao.registro.situacao!=='novo'||promocao.registro.versao!==1||promocao.registro.origemRegistro!=='contingencia'||promocao.evento?.proxima!=='novo'||promocao.evento?.versao!==1)throw Error('Promoção 3G inválida.');
            const proj=projetarPedido3B(tenant,id,{...promocao.registro,criadoEm:promocao.criadoEm,atualizadoEm:promocao.criadoEm});
            for(const [col,doc] of [[COLECOES_3B[0],proj.operacional],[COLECOES_3B[1],proj.valores]]){
              const {criadoEm,atualizadoEm,...campos}=doc;
              writes.push(criar(`${b}/${col}/${id}`,campos,true));
            }
            if(promocao.resumo!==undefined){
              const r=normalizarContadores3F(tenant,promocao.resumo);if(!r)throw Error('Resumo fora do escopo.');
              writes.push({update:{name:`${raiz}/${b}/${CAMINHO_CONTADORES_3F}`,fields:codificarCampos(r)},currentDocument:{exists:true}});
            }
          }else if(promocao.resumo!==undefined)throw Error('Resumo sem integração 3G.');
        }
        const r=await post(':commit',{transaction,writes});
        if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Reconciliação não confirmada. Consulte novamente.','gravacao_indeterminada');
        escritaFeita=true;encerrada=true;
      },
      // 3H.2C.3B: promoção de uma pendência numerada. Sem incrementar
      // caixa/resumo ou recriar avisos. O planejador é exclusivamente servidor.
      async promoverIntegradoAtomico(tenant,id,plano){
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!/^p_[a-f0-9]{48}$/.test(id)||!Array.isArray(plano))throw Error('Promoção fora do escopo.');
        const b=`estabelecimentos/${tenant}`,of=`${b}/pedidos/${id}`,prov=`${b}/pedidosContingencia/${id}`;
        const registro=plano.find(w=>w.caminho===of)?.dados;
        if(!registro||registro.estabelecimentoId!==tenant||registro.origemRegistro!=='contingencia'||!((registro.situacao==='novo'&&registro.versao===1)||(registro.situacao==='confirmado'&&registro.versao===2)||(registro.situacao==='finalizado'&&registro.versao===3)||(registro.situacao==='cancelado'&&[2,3,4].includes(registro.versao))))throw Error('Registro fora do escopo.');
        const eventos=[`${of}/eventos/criacao`,...Array.from({length:registro.versao-1},(_,i)=>`${of}/eventos/operacao-${i+2}`)];
        const proj=COLECOES_3B.map(c=>`${b}/${c}/${id}`);
        const permitidos=new Map([[of,'criar'],...eventos.map(p=>[p,'criar']),...proj.map(p=>[p,'substituir_existente']),[prov,'atualizar']]);
        const stage=`${b}/deliveryContingencia/${id}`,entrega=`${b}/deliveryEntregas/${id}`;
        const cancelamentoV4=registro.situacao==='cancelado'&&registro.versao===4;
        if(cancelamentoV4){
          const marca=lidos.get(b+'/cancelamentosEntrega/'+id);
          const cancelamento=plano.find(w=>w.caminho===eventos.at(-1))?.dados;
          if(registro.atendimento?.tipo!=='entrega'||marca?.provisoria!==true||marca.pedidoId!==id||marca.versao!==4||marca.caixaSessaoId!==registro.caixaSessaoId||cancelamento?.atorUid!==marca.atorUid||lidos.get(stage)?.estado?.status!=='cancelado')throw Error('Cancelamento provisorio sem vinculo validado.');
        }
        if(registro.atendimento?.tipo==='entrega'){
          permitidos.set(stage,'excluir');
          const rev=lidos.get(stage)?.revisao;
          if(!Number.isSafeInteger(rev)||rev<0||rev>100)throw Error('Revisão Delivery inválida.');
          for(let i=1;i<=rev;i++)permitidos.set(stage+'/eventos/'+i,'excluir');
          if(registro.situacao==='finalizado'||cancelamentoV4)permitidos.set(entrega,'criar');
        }
        if(plano.length!==permitidos.size||new Set(plano.map(w=>w.caminho)).size!==permitidos.size||plano.some(w=>permitidos.get(w.caminho)!==w.operacao||!lidos.has(w.caminho)||(lidos.get(w.caminho)===null)!==(w.operacao==='criar')))throw Error('Lote de promoção incompleto ou fora do escopo.');
        const timestamp=v=>{if(typeof v!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(v)||!Number.isFinite(Date.parse(v)))throw Error('Timestamp de origem inválido.');return {timestampValue:v};};
        const writes=plano.map(({caminho,dados,operacao})=>{
          if(caminho.startsWith(stage+'/eventos/')){
            if(operacao!=='excluir'||!lidos.get(caminho))throw Error('Evento Delivery não confirmado.');
            return {delete:`${raiz}/${caminho}`,currentDocument:{exists:true}};
          }
          if(caminho===stage){
            if(operacao!=='excluir'||lidos.get(stage)?.id!==id||lidos.get(stage)?.estabelecimentoId!==tenant)throw Error('Diário Delivery fora do escopo.');
            return {delete:`${raiz}/${stage}`,currentDocument:{exists:true}};
          }
          const fields=codificarCampos(dados),w={update:{name:`${raiz}/${caminho}`,fields},currentDocument:{exists:operacao!=='criar'}};
          if(caminho===entrega){
            if(dados.id!==id||dados.estabelecimentoId!==tenant||dados.caixaId!==registro.caixaSessaoId||dados.total!==registro.totalCentavos||dados.frete!==registro.frete?.valorCentavos||cancelamentoV4&&dados.status!=='cancelado')throw Error('Entrega fora do escopo.');
            return w;
          }
          if(caminho===prov){
            if(Object.keys(dados).sort().join(',')!=='conciliacao,estadoConciliacao'||dados.estadoConciliacao!=='conciliado'||dados.conciliacao?.situacao!=='conciliado'||dados.conciliacao.hashIntencao!==registro.hashIntencao||lidos.get(prov)?.estadoConciliacao!=='pendente')throw Error('Resultado fora do escopo.');
            w.updateMask={fieldPaths:['estadoConciliacao','conciliacao']};w.updateTransforms=[{fieldPath:'conciliacao.processadoEm',setToServerValue:'REQUEST_TIME'}];
          }else{
            fields.criadoEm=timestamp(dados.criadoEm);
            if(caminho===of||proj.includes(caminho))fields.atualizadoEm=timestamp(dados.atualizadoEm);
          }
          return w;
        });
        const entregaPromovida=plano.find(w=>w.caminho===entrega)?.dados;
        if(entregaPromovida){
          writes.push({update:{name:raiz+'/'+b+'/deliveryOperacional/'+id,fields:codificarCampos(projetarEntregaOperacional(entregaPromovida))},currentDocument:{exists:false}});
          writes.push({update:{name:raiz+'/'+b+'/deliveryHistorico/'+id,fields:codificarCampos({esquema:1,estabelecimentoId:tenant,id,historico:entregaPromovida.historico??[]})},currentDocument:{exists:false}});
        }
        // Mesmo em erro de rede, não permitir um segundo commit nesta transação.
        escritaFeita=true;
        const r=await post(':commit',{transaction,writes});
        if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Reconciliação não confirmada. Consulte novamente.','gravacao_indeterminada');
        encerrada=true;
      },
      async criarProjecoes3BAtomico(tenant,projecoes){
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!Array.isArray(projecoes)||projecoes.length<1||projecoes.length>8||new Set(projecoes.map(p=>p.path)).size!==projecoes.length)throw Error('Recuperação fora do escopo.');
        const writes=projecoes.map(({path,dados})=>{
          const m=path.match(/^estabelecimentos\/([A-Za-z0-9_-]{1,128})\/(pedidosOperacionais|pedidosOperacionaisValores)\/(p_[a-f0-9]{48})$/);
          if(!m||m[1]!==tenant||dados.estabelecimentoId!==tenant||dados.esquemaProjecao!==1||![dados.criadoEm,dados.atualizadoEm].every(v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(v)&&Number.isFinite(Date.parse(v))))throw Error('Projeção inválida.');
          const fields={...codificarCampos(dados),criadoEm:{timestampValue:dados.criadoEm},atualizadoEm:{timestampValue:dados.atualizadoEm}};
          return {update:{name:`${raiz}/${path}`,fields},currentDocument:{exists:false}};
        });
        const r=await post(':commit',{transaction,writes});
        if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Recuperação não confirmada. Consulte o inventário.','gravacao_indeterminada');
        escritaFeita=true;encerrada=true;
      },
      async transicionar3CDAtomico(tenant,id,patch,projecoes,evento,resumo,entrega=null,recibo=null){
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!/^p_[a-f0-9]{48}$/.test(id)||!['confirmado','finalizado','cancelado'].includes(patch.situacao)||!Number.isSafeInteger(patch.versao)||patch.versao<2||evento.versao!==patch.versao||evento.proxima!==patch.situacao||Object.keys(patch).some(k=>!['situacao','versao','motivoCancelamento','comentarioCancelamento'].includes(k)))throw Error('Transição fora do escopo.');
        const b=`estabelecimentos/${tenant}`,p=`${b}/pedidos/${id}`;
        const atualizar=(path,dados)=>({update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},updateMask:{fieldPaths:Object.keys(dados)},currentDocument:{exists:true},updateTransforms:[{fieldPath:'atualizadoEm',setToServerValue:'REQUEST_TIME'}]});
        const projPatch=d=>({situacao:d.situacao,versao:d.versao,...(patch.situacao==='cancelado'?{motivoCancelamento:d.motivoCancelamento,...(Object.hasOwn(d,'comentarioCancelamento')?{comentarioCancelamento:d.comentarioCancelamento}:{})}:{})});
        const writes=[atualizar(p,patch),atualizar(`${b}/pedidosOperacionais/${id}`,projPatch(projecoes.operacional)),atualizar(`${b}/pedidosOperacionaisValores/${id}`,projPatch(projecoes.valores)),{update:{name:`${raiz}/${p}/eventos/operacao-${patch.versao}`,fields:codificarCampos(evento)},currentDocument:{exists:false},updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]}];
        if(resumo!==undefined){
          const r=normalizarContadores3F(tenant,resumo);if(!r)throw Error('Resumo fora do escopo.');
          writes.push({update:{name:`${raiz}/${b}/${CAMINHO_CONTADORES_3F}`,fields:codificarCampos(r)},currentDocument:{exists:true}});
        }
        if(avisosIndividuais&&resumo!==undefined){
          const operacional=materializarAvisoOperacionalRefinado(id,projecoes.operacional,evento);
          writes.push({update:{name:`${raiz}/${b}/${COLECAO_NOVOS}/${operacional.id}`,fields:codificarCampos(operacional.dados)},currentDocument:{exists:false},updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]});
        }
        if(entrega!==null){
          const path=b+'/deliveryEntregas/'+id;
          if(patch.situacao!=='finalizado'||entrega.id!==id||entrega.estabelecimentoId!==tenant||entrega.status!=='disponivel'||!lidos.has(path)||lidos.get(path)!==null&&lidos.get(path)?.status!=='preparo')throw Error('Entrega fora do escopo.');
          const preexistente=lidos.get(path)!==null;
          writes.push({update:{name:`${raiz}/${path}`,fields:codificarCampos(entrega)},currentDocument:{exists:preexistente}});
          writes.push({update:{name:raiz+'/'+b+'/deliveryOperacional/'+id,fields:codificarCampos(projetarEntregaOperacional(entrega))},currentDocument:{exists:preexistente}});
          writes.push({update:{name:raiz+'/'+b+'/deliveryHistorico/'+id,fields:codificarCampos({esquema:1,estabelecimentoId:tenant,id,historico:entrega.historico??[]})}});
          {const av=materializarAvisoDelivery('nova_corrida',entrega,tenant);if(av)writes.push({update:{name:`${raiz}/${b}/${COLECAO_EVENTOS_DELIVERY}/${av.id}`,fields:codificarCampos(av.dados)},currentDocument:{exists:false},updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]});}
        }
        const aviso=materializarAviso(id,projecoes.valores,evento);
        if(aviso)writes.push({update:{name:`${raiz}/${b}/${COLECAO_AVISOS}/${aviso.id}`,fields:codificarCampos(aviso.dados)},currentDocument:{exists:false},updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]});
        if(recibo){
          const prefixo=`estabelecimentos/${tenant}/fundacaoComandos/`;
          if(typeof recibo.path!=='string'||!recibo.path.startsWith(prefixo)||!lidos.has(recibo.path)||lidos.get(recibo.path)!==null)throw Error('Recibo inválido.');
          writes.push({update:{name:raiz+'/'+recibo.path,fields:codificarCampos(recibo.dados)},currentDocument:{exists:false}});
        }
        const r=await post(':commit',{transaction,writes});
        if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Operação não confirmada. Confira a fila.','gravacao_indeterminada');
        escritaFeita=true;encerrada=true;
      },
      async listarRecebimentos(tenant,filtro,cursor,intervalo,agregar=false,caixaAberto=null){
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!(['finalizado','cancelado'].includes(filtro.situacao)||Array.isArray(filtro.situacao)&&filtro.situacao.join(',')==='novo,confirmado,finalizado')||!['a_confirmar','confirmado','estornado'].includes(filtro.pagamento)||(!cursorFinanceiroValido(cursor)||!intervalo||!['criadoEm','financeiroRecebidoEm','financeiroEstornadoEm'].includes(intervalo.campo)||!Number.isFinite(Date.parse(intervalo.ate))||(intervalo.de!==null&&!Number.isFinite(Date.parse(intervalo.de)))))throw Error('Consulta financeira inválida.');
        const prefix=`${raiz}/estabelecimentos/${tenant}/pedidos/`;
        const filtros=[{fieldFilter:{field:{fieldPath:'situacao'},...(Array.isArray(filtro.situacao)?{op:'IN',value:{arrayValue:{values:filtro.situacao.map(stringValue=>({stringValue}))}}}:{op:'EQUAL',value:{stringValue:filtro.situacao}})}},{fieldFilter:{field:{fieldPath:'pagamento.situacao'},op:'EQUAL',value:{stringValue:filtro.pagamento}}}];
        if(caixaAberto!==null&&(!ID.test(caixaAberto)||filtro.situacao!=='finalizado'||filtro.pagamento!=='a_confirmar'))throw Error('Escopo do caixa inválido.');
        if(caixaAberto)filtros.push({fieldFilter:{field:{fieldPath:'caixaSessaoId'},op:'NOT_EQUAL',value:{stringValue:caixaAberto}}});
        const campo=intervalo.campo;
        const ordem=[...(caixaAberto?[{field:{fieldPath:'caixaSessaoId'},direction:'ASCENDING'}]:[]),{field:{fieldPath:campo},direction:'DESCENDING'}];
        if(intervalo.de!==null)filtros.push({fieldFilter:{field:{fieldPath:campo},op:'GREATER_THAN_OR_EQUAL',value:{timestampValue:intervalo.de}}});
        filtros.push({fieldFilter:{field:{fieldPath:campo},op:'LESS_THAN',value:{timestampValue:intervalo.ate}}});
        if(agregar){
          if(cursor!==null)throw Error('Resumo não utiliza cursor.');
          const r=await post(`/estabelecimentos/${tenant}:runAggregationQuery`,{transaction,structuredAggregationQuery:{structuredQuery:{from:[{collectionId:'pedidos'}],where:{compositeFilter:{op:'AND',filters:filtros}},orderBy:ordem},aggregations:[{alias:'quantidade',count:{}},...(agregar==='contar'?[]:[{alias:'totalCentavos',sum:{field:{fieldPath:'totalCentavos'}}}])]}});
          const resultados=Array.isArray(r)?r.filter(x=>x.result?.aggregateFields):[];
          if(resultados.length!==1)throw Error('Resumo financeiro indisponível.');
          const dados=decodificarCampos(resultados[0].result.aggregateFields);
          if(!Number.isSafeInteger(dados.quantidade)||dados.quantidade<0)throw Error('Resumo financeiro inconsistente.');
          if(agregar==='contar')return {quantidade:dados.quantidade};
          if(!Number.isSafeInteger(dados.totalCentavos)||dados.totalCentavos<0)throw Error('Resumo financeiro inconsistente.');
          return {quantidade:dados.quantidade,totalCentavos:dados.totalCentavos};
        }
        const partes=cursor?cursor.split('|'):[];
        if(cursor&&(caixaAberto?(partes.length!==4||partes[0]!==caixaAberto):partes.length!==2))throw Error('Cursor de caixa inválido.');
        const [dataCursor,idCursor]=partes.slice(-2);
        const r=await post(`/estabelecimentos/${tenant}:runQuery`,{transaction,structuredQuery:{from:[{collectionId:'pedidos'}],where:{compositeFilter:{op:'AND',filters:filtros}},orderBy:[...ordem,{field:{fieldPath:'__name__'},direction:'DESCENDING'}],...(cursor?{startAt:{values:[...(caixaAberto?[{stringValue:partes[1]}]:[]),{timestampValue:dataCursor},{referenceValue:prefix+idCursor}],before:false}}:{}),limit:PAGINA_FINANCEIRO+1}});
        if(!Array.isArray(r)||r.length>PAGINA_FINANCEIRO+2)throw Error('Consulta financeira inconsistente.');
        return r.filter(x=>x.document).map(x=>{const name=x.document.name;if(!name.startsWith(prefix)||!/^p_[a-f0-9]{48}$/.test(name.slice(prefix.length)))throw Error('Pedido fora do escopo.');return {id:name.slice(prefix.length),dados:decodificarCampos(x.document.fields)};});
      },
      async gravarRecebimento(tenant,id,pagamento,projecao,evento,resumo,movimento=null){
        const b=`estabelecimentos/${tenant}`,p=`${b}/pedidos/${id}`,f=`${b}/pedidosOperacionaisValores/${id}`,ep=`${p}/eventos/financeiro-${evento.revisaoFinanceira}`,rp=`${b}/${CAMINHO_CONTADORES_3F}`;
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!/^p_[a-f0-9]{48}$/.test(id)||![p,f,ep,rp].every(x=>lidos.has(x))||evento.pedidoId!==id||evento.estabelecimentoId!==tenant||![1,2].includes(evento.revisaoFinanceira)||pagamento.revisaoFinanceira!==evento.revisaoFinanceira||projecao.revisaoFinanceira!==evento.revisaoFinanceira||(resumo!==null&&!normalizarContadores3F(tenant,resumo)))throw Error('Escrita financeira fora do escopo.');
        const w=(path,dados,existe,mask=false,tempo=false)=>({update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},currentDocument:{exists:existe},...(mask?{updateMask:{fieldPaths:Object.keys(dados)}}:{}),...(tempo?{updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]}:{})});
        const canonico=w(p,{pagamento},true,true);canonico.updateTransforms=[{fieldPath:evento.acao==='receber'?'financeiroRecebidoEm':'financeiroEstornadoEm',setToServerValue:'REQUEST_TIME'}];
        const writes=[canonico,w(f,{pagamento:projecao},true,true),w(ep,evento,false,false,true)];if(resumo)writes.push(w(rp,resumo,true));
        if(movimento){const mp=`${b}/financeiroCaixas/${evento.caixaMovimentoId}`;if(!ID.test(evento.caixaMovimentoId??'')||!lidos.has(mp)||movimento.existe!==(lidos.get(mp)!==null)||movimento.dados.estabelecimentoId!==tenant||movimento.dados.caixaSessaoId!==evento.caixaMovimentoId||!resumo)throw Error('Movimento fora do escopo.');writes.push(w(mp,movimento.dados,movimento.existe));}
        await anexarPedidoCar(this,tenant,evento,writes);
        escritaFeita=true;const r=await post(':commit',{transaction,writes});if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Recebimento não confirmado. Consulte novamente.','gravacao_indeterminada');encerrada=true;
      },
      async gravarRecebimentoHistorico(tenant,id,pagamento,projecao,evento,movimento=null){
        const b=`estabelecimentos/${tenant}`,p=`${b}/pedidos/${id}`,f=`${b}/pedidosOperacionaisValores/${id}`,ep=`${p}/eventos/financeiro-${evento.revisaoFinanceira}`;
        if(!pedidoCarPermitido(tenant)||encerrada||escritaFeita||!leituraFeita||!/^p_[a-f0-9]{48}$/.test(id)||![p,f,ep].every(x=>lidos.has(x))||!lidos.get(p)||!lidos.get(f)||lidos.get(ep)!==null||evento.pedidoId!==id||evento.estabelecimentoId!==tenant||![1,2].includes(evento.revisaoFinanceira)||pagamento.revisaoFinanceira!==evento.revisaoFinanceira||projecao.revisaoFinanceira!==evento.revisaoFinanceira)throw Error('Recebimento histórico fora do escopo.');
        const w=(path,dados,existe,mask=false,tempo=false)=>({update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},currentDocument:{exists:existe},...(mask?{updateMask:{fieldPaths:Object.keys(dados)}}:{}),...(tempo?{updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]}:{})});
        const canonico=w(p,{pagamento},true,true);canonico.updateTransforms=[{fieldPath:evento.acao==='receber'?'financeiroRecebidoEm':'financeiroEstornadoEm',setToServerValue:'REQUEST_TIME'}];
        const writes=[canonico,w(f,{pagamento:projecao},true,true),w(ep,evento,false,false,true)];
        if(movimento){const mp=`${b}/financeiroCaixas/${evento.caixaMovimentoId}`;if(!ID.test(evento.caixaMovimentoId??'')||!lidos.has(mp)||movimento.existe!==(lidos.get(mp)!==null)||movimento.dados.estabelecimentoId!==tenant||movimento.dados.caixaSessaoId!==evento.caixaMovimentoId)throw Error('Movimento fora do escopo.');writes.push(w(mp,movimento.dados,movimento.existe));}
        await anexarPedidoCar(this,tenant,evento,writes);
        escritaFeita=true;const r=await commitFinanceiro(writes);if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Recebimento não confirmado. Consulte novamente.','gravacao_indeterminada');encerrada=true;
      },
      async listarDelivery(tenant,sid,incluirPendentes){
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||(sid!==null&&!ID.test(sid)))throw Error('Consulta Delivery inválida.');
        const prefix=`estabelecimentos/${tenant}/deliveryEntregas/`,mapa=new Map();
        const filtros=[...(sid?[{fieldFilter:{field:{fieldPath:'caixaId'},op:'EQUAL',value:{stringValue:sid}}}]:[]),...(incluirPendentes?[{fieldFilter:{field:{fieldPath:'status'},op:'IN',value:{arrayValue:{values:[{stringValue:'disponivel'},{stringValue:'rota'}]}}}}]:[])];
        const consultar=async where=>{
          const r=await post(`/estabelecimentos/${tenant}:runQuery`,{transaction,structuredQuery:{from:[{collectionId:'deliveryEntregas'}],where,limit:2001}});
          if(!Array.isArray(r)||r.filter(x=>x.document).length>2000)throw new FalhaPedido(409,'Limite de entregas atingido. Consulte a operação.','delivery_limite');
          for(const {document:d} of r){if(!d)continue;if(!d.name.startsWith(raiz+'/'+prefix))throw Error('Entrega fora do escopo.');
            const path=d.name.slice(raiz.length+1),id=path.slice(prefix.length),dados=decodificarCampos(d.fields);
            if(!/^p_[a-f0-9]{48}$/.test(id)||dados.id!==id||dados.estabelecimentoId!==tenant||dados.esquema!==1)throw Error('Entrega inválida.');
            lidos.set(path,dados);mapa.set(id,dados);
          }
        }
        for(const filtro of filtros)await consultar(filtro);
        // Preservar paradas terminais de uma saída ainda ativa, mesmo após fechar o caixa.
        const grupos=incluirPendentes?[...new Set([...mapa.values()].filter(x=>x.status==='rota'&&x.grupo===true&&x.saida).map(x=>x.saida))]:[];
        for(let i=0;i<grupos.length;i+=30)await consultar({fieldFilter:{field:{fieldPath:'saida'},op:'IN',value:{arrayValue:{values:grupos.slice(i,i+30).map(stringValue=>({stringValue}))}}}});
        return [...mapa.values()];
      },
      async gravarConfiguracoesLoja(tenant,dados,recibo=null){
        const path='estabelecimentos/'+tenant+'/configuracoes/loja';
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!lidos.has(path)||dados.estabelecimentoId!==tenant||dados.esquema!==1)throw Error('Escrita fora do escopo Configurações.');
        const ant=lidos.get(path),writes=[{update:{name:raiz+'/'+path,fields:codificarCampos(dados)},currentDocument:{exists:ant!==null}}];
        if(recibo){
          const prefixo=`estabelecimentos/${tenant}/fundacaoComandos/`;
          if(typeof recibo.path!=='string'||!recibo.path.startsWith(prefixo)||!lidos.has(recibo.path)||lidos.get(recibo.path)!==null)throw Error('Recibo inválido.');
          writes.push({update:{name:raiz+'/'+recibo.path,fields:codificarCampos(recibo.dados)},currentDocument:{exists:false}});
        }
        if(ant&&ant.revisaoOrigem!==dados.revisaoOrigem){
          const {fp,tabela,rev}=await arquivarFrete(this,tenant,writes);
          writes.push({update:{name:raiz+'/'+fp,fields:codificarCampos({...(tabela??fretesVazios(tenant)),revisao:rev+1,atualizadoPorUid:dados.atualizadoPorUid,atualizadoEm:dados.atualizadoEm})},currentDocument:{exists:tabela!==null}});
        }
        escritaFeita=true;const r=await post(':commit',{transaction,writes});
        if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Operação não confirmada. Atualize a consulta.','gravacao_indeterminada');
        encerrada=true;
      },
      async gravarDelivery(tenant,alteracoes,recibo=null){
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!Array.isArray(alteracoes)||!alteracoes.length||alteracoes.length>30||new Set(alteracoes.map(x=>x.path)).size!==alteracoes.length)throw Error('Escrita Delivery inválida.');
        const prefix=`estabelecimentos/${tenant}/`,writes=alteracoes.map(({path,dados})=>{
          const rel=path.startsWith(prefix)?path.slice(prefix.length):'';
          if(!/^(deliveryEntregas\/p_[a-f0-9]{48}|deliveryFretes\/atual)$/.test(rel)||!lidos.has(path)||dados.estabelecimentoId!==tenant||dados.esquema!==1)throw Error('Escrita fora do escopo Delivery.');
          const ant=lidos.get(path);if(rel.startsWith('deliveryEntregas/')&&(!ant||ant.id!==dados.id||ant.caixaId!==dados.caixaId))throw Error('Identidade da entrega alterada.');
          return {update:{name:raiz+'/'+path,fields:codificarCampos(dados)},currentDocument:{exists:ant!==null}};
        });
        const tarifa=alteracoes.find(x=>x.path===prefix+'deliveryFretes/atual');
        if(tarifa){
          const {rev}=await arquivarFrete(this,tenant,writes);
          if(tarifa.dados.revisao!==rev+1)throw Error('Revisão de frete divergente.');
        }
        for(const {path,dados} of alteracoes)if(path.startsWith(prefix+'deliveryEntregas/')){
          writes.push({update:{name:raiz+'/'+prefix+'deliveryOperacional/'+dados.id,fields:codificarCampos(projetarEntregaOperacional(dados))}});
          writes.push({update:{name:raiz+'/'+prefix+'deliveryHistorico/'+dados.id,fields:codificarCampos({esquema:1,estabelecimentoId:tenant,id:dados.id,historico:dados.historico??[]})}});
          const anterior=lidos.get(path);
          if(anterior?.status==='rota'&&dados.status==='disponivel'){const av=materializarAvisoDelivery('corrida_devolvida',dados,tenant);if(av)writes.push({update:{name:`${raiz}/${prefix}${COLECAO_EVENTOS_DELIVERY}/${av.id}`,fields:codificarCampos(av.dados)},currentDocument:{exists:false},updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]});}
        }
        if(recibo){
          const prefixoRecibo=`estabelecimentos/${tenant}/fundacaoComandos/`;
          if(typeof recibo.path!=='string'||!recibo.path.startsWith(prefixoRecibo)||!lidos.has(recibo.path)||lidos.get(recibo.path)!==null)throw Error('Recibo inválido.');
          writes.push({update:{name:raiz+'/'+recibo.path,fields:codificarCampos(recibo.dados)},currentDocument:{exists:false}});
        }
        escritaFeita=true;const r=await post(':commit',{transaction,writes});
        if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Operação não confirmada. Atualize a consulta.','gravacao_indeterminada');
        encerrada=true;
      },
      // Cancelamento definitivo da entrega: pedido + projeções + contadores + avisos
      // + entrega canônica/espelho/histórico no MESMO commit. Escopo restrito ao
      // comando de Gestão de entregas (finalizado -> cancelado).
      async cancelarEntregaPedidoAtomico(tenant,id,patch,projecoes,evento,resumo,entregaCancelada,recibo=null,{ajusteOrigem=null,recuperacao=false}={}){
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!/^p_[a-f0-9]{48}$/.test(id))throw Error('Cancelamento fora do escopo.');
        if(!patch||patch.situacao!=='cancelado'||!Number.isSafeInteger(patch.versao)||patch.versao<2||Object.keys(patch).some(k=>!['situacao','versao','motivoCancelamento','comentarioCancelamento'].includes(k)))throw Error('Transição fora do escopo.');
        if(!evento||evento.versao!==patch.versao||evento.proxima!=='cancelado'||evento.anterior!=='finalizado'||evento.acao!=='cancelar')throw Error('Evento fora do escopo.');
        if(!entregaCancelada||entregaCancelada.id!==id||entregaCancelada.estabelecimentoId!==tenant||entregaCancelada.status!=='cancelado')throw Error('Entrega fora do escopo.');
        const b=`estabelecimentos/${tenant}`,p=`${b}/pedidos/${id}`,entregaPath=`${b}/deliveryEntregas/${id}`;
        const anterior=lidos.get(entregaPath);
        if(!lidos.has(entregaPath)||!anterior||anterior.id!==id||anterior.estabelecimentoId!==tenant||!(recuperacao?anterior===entregaCancelada&&anterior.status==='cancelado':['disponivel','rota'].includes(anterior.status)))throw Error('Entrega fora do escopo.');
        const atualizar=(path,dados)=>({update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},updateMask:{fieldPaths:Object.keys(dados)},currentDocument:{exists:true},updateTransforms:[{fieldPath:'atualizadoEm',setToServerValue:'REQUEST_TIME'}]});
        const projPatch=d=>({situacao:d.situacao,versao:d.versao,motivoCancelamento:d.motivoCancelamento,...(Object.hasOwn(d,'comentarioCancelamento')?{comentarioCancelamento:d.comentarioCancelamento}:{})});
        const writes=[
          atualizar(p,patch),
          atualizar(`${b}/pedidosOperacionais/${id}`,projPatch(projecoes.operacional)),
          atualizar(`${b}/pedidosOperacionaisValores/${id}`,projPatch(projecoes.valores)),
          {update:{name:`${raiz}/${p}/eventos/operacao-${patch.versao}`,fields:codificarCampos(evento)},currentDocument:{exists:false},updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]},
          ...(!recuperacao?[{update:{name:`${raiz}/${entregaPath}`,fields:codificarCampos(entregaCancelada)},currentDocument:{exists:true}}]:[]),
          {update:{name:`${raiz}/${b}/deliveryOperacional/${id}`,fields:codificarCampos(projetarEntregaOperacional(entregaCancelada))}},
          {update:{name:`${raiz}/${b}/deliveryHistorico/${id}`,fields:codificarCampos({esquema:1,estabelecimentoId:tenant,id,historico:entregaCancelada.historico??[]})}},
        ];
        if(resumo!==undefined){
          const r=normalizarContadores3F(tenant,resumo);if(!r)throw Error('Resumo fora do escopo.');
          writes.push({update:{name:`${raiz}/${b}/${CAMINHO_CONTADORES_3F}`,fields:codificarCampos(r)},currentDocument:{exists:true}});
        }
        if(ajusteOrigem){
          const path=b+'/cancelamentosEntrega/'+id;
          writes.push({update:{name:raiz+'/'+path,fields:codificarCampos({...ajusteOrigem,pedidoId:id,origemFechada:true,provisoria:false})},currentDocument:{exists:false},updateTransforms:[{fieldPath:'atualizadoEm',setToServerValue:'REQUEST_TIME'}]});
        }
        if(avisosIndividuais){
          const operacional=materializarAvisoOperacionalRefinado(id,projecoes.operacional,evento);
          writes.push({update:{name:`${raiz}/${b}/${COLECAO_NOVOS}/${operacional.id}`,fields:codificarCampos(operacional.dados)},currentDocument:{exists:false},updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]});
        }
        const aviso=materializarAviso(id,projecoes.valores,evento);
        if(aviso)writes.push({update:{name:`${raiz}/${b}/${COLECAO_AVISOS}/${aviso.id}`,fields:codificarCampos(aviso.dados)},currentDocument:{exists:false},updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]});
        if(recibo){
          const prefixo=`estabelecimentos/${tenant}/fundacaoComandos/`;
          if(typeof recibo.path!=='string'||!recibo.path.startsWith(prefixo)||!lidos.has(recibo.path)||lidos.get(recibo.path)!==null)throw Error('Recibo inválido.');
          writes.push({update:{name:raiz+'/'+recibo.path,fields:codificarCampos(recibo.dados)},currentDocument:{exists:false}});
        }
        escritaFeita=true;const r=await post(':commit',{transaction,writes});
        if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Operação não confirmada. Atualize a consulta.','gravacao_indeterminada');
        encerrada=true;
      },
      async gravarFinanceiro(tenant,escritas,recibo=null){
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!Array.isArray(escritas)||!escritas.length||escritas.length>12)throw Error('Escrita financeira fora do escopo.');
        const prefixo=`estabelecimentos/${tenant}/`;
        const permitido=x=>{
          if(!x.startsWith(prefixo))return false;
          const rel=x.slice(prefixo.length);
          return /^(financeiroCadastros\/(fornecedores|pessoas|categorias|contas|formas-de-pagamento)|financeiroCadastrosAuditoria\/[A-Za-z0-9_-]{1,80}|financeiroCarReceitas\/[A-Za-z0-9_-]{1,80}|financeiroCarAuditoria\/[A-Za-z0-9_-]{1,80}|financeiroCarControle\/atual|financeiroCemMovimentos\/[A-Za-z0-9_-]{1,100}|financeiroCemControle\/atual|financeiroPagarOrigens\/[A-Za-z0-9_-]{1,80}|financeiroPagarObrigacoes\/[A-Za-z0-9_-]{1,100}|financeiroPagarAuditoria\/[A-Za-z0-9_-]{1,80}|financeiroPagarMovimentos\/[A-Za-z0-9_-]{1,80}|financeiroPagarControle\/atual|financeiroPagarNfe\/[A-Za-z0-9_-]{1,80}|financeiroConciliacaoRegistros\/[A-Za-z0-9_-]{1,80}|financeiroConciliacaoAuditoria\/[A-Za-z0-9_-]{1,80}|financeiroConciliacaoControle\/atual)$/.test(rel);
        };
        const writes=escritas.map(({path,dados,existe})=>{
          if(!permitido(path)||!lidos.has(path)||(existe?lidos.get(path)===null:lidos.get(path)!==null))throw Error('Escrita financeira fora do escopo.');
          return {update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},currentDocument:{exists:existe},...(existe?{updateMask:{fieldPaths:Object.keys(dados)}}:{})};
        });
        if(recibo){
          const prefixoRecibo=`estabelecimentos/${tenant}/fundacaoComandos/`;
          if(typeof recibo.path!=='string'||!recibo.path.startsWith(prefixoRecibo)||!lidos.has(recibo.path)||lidos.get(recibo.path)!==null)throw Error('Recibo inválido.');
          writes.push({update:{name:raiz+'/'+recibo.path,fields:codificarCampos(recibo.dados)},currentDocument:{exists:false}});
        }
        escritaFeita=true;const r=await post(':commit',{transaction,writes});
        if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Operação não confirmada. Atualize a consulta.','gravacao_indeterminada');
        encerrada=true;
      },
      async gravarUsuarios(tenant,escritas,recibo=null){
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!Array.isArray(escritas)||!escritas.length||escritas.length>10)throw Error('Escrita de usuários fora do escopo.');
        const prefixo=`estabelecimentos/${tenant}/`;
        const writes=escritas.map(({path,dados,existe})=>{
          const permitido=path.startsWith('convitesWeb/')||path.startsWith('acessosWeb/')||path.startsWith('primeiroAcessoConsulta/')||path===`${prefixo}gestaoUsuarios/atual`||path.startsWith(`${prefixo}historicoAcessos/`);
          if(!permitido||!lidos.has(path)||(existe?lidos.get(path)===null:lidos.get(path)!==null))throw Error('Escrita de usuários fora do escopo.');
          return {update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},currentDocument:{exists:existe},...(existe?{updateMask:{fieldPaths:Object.keys(dados)}}:{})};
        });
        if(recibo){
          const prefixoRecibo=`estabelecimentos/${tenant}/fundacaoComandos/`;
          if(typeof recibo.path!=='string'||!recibo.path.startsWith(prefixoRecibo)||!lidos.has(recibo.path)||lidos.get(recibo.path)!==null)throw Error('Recibo inválido.');
          writes.push({update:{name:raiz+'/'+recibo.path,fields:codificarCampos(recibo.dados)},currentDocument:{exists:false}});
        }
        escritaFeita=true;const r=await post(':commit',{transaction,writes});
        if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Operação não confirmada. Atualize a consulta.','gravacao_indeterminada');
        encerrada=true;
      },
      async gravarConvite(tenant,email,dados,recibo=null){
        const path='convitesWeb/'+email,ant=lidos.get(path);
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!lidos.has(path)||!ant||ant.estabelecimentoId!==tenant)throw Error('Escrita fora do escopo Usuários.');
        const writes=[{update:{name:raiz+'/'+path,fields:codificarCampos(dados)},currentDocument:{exists:true}}];
        if(recibo){
          const prefixo=`estabelecimentos/${tenant}/fundacaoComandos/`;
          if(typeof recibo.path!=='string'||!recibo.path.startsWith(prefixo)||!lidos.has(recibo.path)||lidos.get(recibo.path)!==null)throw Error('Recibo inválido.');
          writes.push({update:{name:raiz+'/'+recibo.path,fields:codificarCampos(recibo.dados)},currentDocument:{exists:false}});
        }
        escritaFeita=true;const r=await post(':commit',{transaction,writes});
        if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Operação não confirmada. Atualize a consulta.','gravacao_indeterminada');
        encerrada=true;
      },
      async gravarPedido(tenant,pedidoId,patch,recibo=null){
        const path=`estabelecimentos/${tenant}/pedidos/${pedidoId}`;
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!/^p_[a-f0-9]{48}$/.test(pedidoId)||!lidos.has(path)||lidos.get(path)===null||!patch||typeof patch.situacao!=='string'||!Number.isSafeInteger(patch.versao)||patch.versao<1)throw Error('Escrita de pedido fora do escopo.');
        const dados={situacao:patch.situacao,versao:patch.versao};
        const writes=[{update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},updateMask:{fieldPaths:['situacao','versao']},currentDocument:{exists:true}}];
        if(recibo){
          const prefixo=`estabelecimentos/${tenant}/fundacaoComandos/`;
          if(typeof recibo.path!=='string'||!recibo.path.startsWith(prefixo)||!lidos.has(recibo.path)||lidos.get(recibo.path)!==null)throw Error('Recibo inválido.');
          writes.push({update:{name:raiz+'/'+recibo.path,fields:codificarCampos(recibo.dados)},currentDocument:{exists:false}});
        }
        escritaFeita=true;const r=await post(':commit',{transaction,writes});
        if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Operação não confirmada. Atualize a consulta.','gravacao_indeterminada');
        encerrada=true;
      },
      async listarPedidosExpediente(tenant,sid,limite){
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!ID.test(sid)||limite!==2001)throw Error('Consulta de expediente inválida.');
        const r=await post(`/estabelecimentos/${tenant}:runQuery`,{transaction,structuredQuery:{from:[{collectionId:'pedidos'}],where:{fieldFilter:{field:{fieldPath:'caixaSessaoId'},op:'EQUAL',value:{stringValue:sid}}},select:{fields:['estabelecimentoId','caixaSessaoId','numeroPedido','situacao','totalCentavos','pagamento.situacao','financeiroRecebidoEm','financeiroEstornadoEm'].map(fieldPath=>({fieldPath}))},limit:limite}});
        if(!Array.isArray(r)||r.length>limite+1)throw Error('Resposta de expediente inválida.');
        return r.filter(x=>x.document).map(x=>{const prefix=`${raiz}/estabelecimentos/${tenant}/pedidos/`;if(!x.document.name.startsWith(prefix))throw Error('Pedido fora do expediente.');return {id:x.document.name.slice(prefix.length),dados:decodificarCampos(x.document.fields)};});
      },
      async gravarFechamentoCF(tenant,sid,resumo,uid){
        const path=`estabelecimentos/${tenant}/caixaFechamentos/${sid}`,h=lidos.get(path);
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!ID.test(sid)||!ID.test(uid)||h?.estadoConciliacao!=='pendente'||h.estabelecimentoId!==tenant||h.sessaoId!==sid||h.totalPedidos!==resumo.totalPedidos||!['novo','confirmado','finalizado','cancelado'].every(k=>h.totais[k]===resumo.totais[k]))throw Error('Fechamento CF fora do escopo.');
        // Não reescrever campos de identidade nem o timestamp original do fechamento.
        const {totais,totalPedidos,...valores}=resumo,d={...valores,estadoConciliacao:'conciliado',conciliadoPorUid:uid};
        const writes=[{update:{name:raiz+'/'+path,fields:codificarCampos(d)},updateMask:{fieldPaths:Object.keys(d)},updateTransforms:[{fieldPath:'conciliadoEm',setToServerValue:'REQUEST_TIME'}],currentDocument:{exists:true}}];
        escritaFeita=true;const r=await post(':commit',{transaction,writes});
        if(!Array.isArray(r.writeResults)||r.writeResults.length!==1)throw new FalhaPedido(503,'Fechamento não confirmado. Consulte novamente.','gravacao_indeterminada');encerrada=true;
      },
      async gravarExpediente(tenant,sid,p,recibo=null){
        const b=`estabelecimentos/${tenant}`,cp=`${b}/caixaControle/atual`,sp=`${b}/caixas/${sid}`,rp=`${b}/pedidosResumo/contadores`,hp=`${b}/caixaFechamentos/${sid}`;
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||!ID.test(sid)||![cp,sp,rp,hp].every(x=>lidos.has(x))||!['abrir','fechar'].includes(p.acao)||!normalizarContadores3F(tenant,p.resumo)||p.controle.sessaoId!==sid)throw Error('Escrita de expediente fora do escopo.');
        const abrir=p.acao==='abrir';
        const w=(path,d,existe,transform=[],mask=false)=>({update:{name:`${raiz}/${path}`,fields:codificarCampos(d)},currentDocument:{exists:existe},...(mask?{updateMask:{fieldPaths:Object.keys(d)}}:{}),...(transform.length?{updateTransforms:transform.map(fieldPath=>({fieldPath,setToServerValue:'REQUEST_TIME'}))}:{})});
        const {atualizadoEm,...c}=p.controle;const {abertoEm,...s}=p.sessao;
        const writes=[w(cp,c,true,['atualizadoEm']),w(sp,s,!abrir,[abrir?'abertoEm':'fechadoEm'],!abrir),w(rp,p.resumo,true)];
        if(!abrir)writes.push(w(hp,p.fechamento,false,['fechadoEm']));
        if(recibo){
          const prefixo=`estabelecimentos/${tenant}/fundacaoComandos/`;
          if(typeof recibo.path!=='string'||!recibo.path.startsWith(prefixo)||!lidos.has(recibo.path)||lidos.get(recibo.path)!==null)throw Error('Recibo inválido.');
          writes.push({update:{name:raiz+'/'+recibo.path,fields:codificarCampos(recibo.dados)},currentDocument:{exists:false}});
        }
        escritaFeita=true;const r=await post(':commit',{transaction,writes});
        if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Operação não confirmada. Consulte o caixa.','gravacao_indeterminada');encerrada=true;
      },
      async listarIdsRegularizacao3H1(tenant,colecao){
        if(encerrada||escritaFeita||!ID.test(tenant)||!['pedidos','pedidosOperacionais','pedidosOperacionaisValores','pedidosContingencia'].includes(colecao))throw Error('Consulta fora do escopo 3H.1.');
        const prefixo=`${raiz}/estabelecimentos/${tenant}/${colecao}/`;
        const r=await post(`/estabelecimentos/${tenant}:runQuery`,{transaction,structuredQuery:{from:[{collectionId:colecao}],select:{fields:[{fieldPath:'__name__'}]},limit:5}});
        if(!Array.isArray(r)||r.length>6)throw Error('Consulta 3H.1 inválida.');
        const ids=r.filter(x=>x.document).map(x=>{const n=x.document.name;if(typeof n!=='string'||!n.startsWith(prefixo)||!/^p_[a-f0-9]{48}$/.test(n.slice(prefixo.length)))throw Error('Documento fora do escopo.');return n.slice(prefixo.length);});
        if(new Set(ids).size!==ids.length||ids.length>5)throw Error('Consulta 3H.1 inconsistente.');leituraFeita=true;return ids;
      },
      async abrirCaixa3H1Atomico(tenant,{controle,sessao,controleExiste,patches,resumo,resumoExiste}){
        const sid=controle?.sessaoId,b=`estabelecimentos/${tenant}`;
        if(encerrada||escritaFeita||!leituraFeita||!ID.test(tenant)||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(sid)||sessao?.sessaoId!==sid||sessao.estabelecimentoId!==tenant||sessao.ultimoNumeroPedido!==4||patches?.length!==4||new Set(patches.map(p=>p.id)).size!==4||sessao.ultimoPedidoId!==patches[3].id||!normalizarContadores3F(tenant,resumo))throw Error('Abertura fora do escopo.');
        const gravar=(path,dados,exists,mask,tempos=[])=>({update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},currentDocument:{exists},...(mask?{updateMask:{fieldPaths:Object.keys(dados)}}:{}),...(tempos.length?{updateTransforms:tempos.map(fieldPath=>({fieldPath,setToServerValue:'REQUEST_TIME'}))}:{})});
        const writes=[gravar(`${b}/caixaControle/atual`,controle,controleExiste,false,['atualizadoEm']),gravar(`${b}/caixas/${sid}`,sessao,false,false,['abertoEm'])];
        for(const [i,p] of patches.entries()){
          if(!/^p_[a-f0-9]{48}$/.test(p.id)||p.vinculo?.caixaSessaoId!==sid||p.vinculo?.numeroPedido!==i+1||p.versao!==3||p.auditoria?.caixaSessaoId!==sid||p.auditoria?.numeroPedido!==i+1)throw Error('Vínculo fora do escopo.');
          const vinculo={caixaSessaoId:sid,numeroPedido:i+1};
          for(const col of ['pedidos','pedidosOperacionais','pedidosOperacionaisValores'])writes.push(gravar(`${b}/${col}/${p.id}`,vinculo,true,true));
          writes.push(gravar(`${b}/pedidos/${p.id}/eventos/regularizacao-caixa-3h1`,p.auditoria,false,false,['criadoEm']));
          if(p.aviso)writes.push(gravar(`${b}/${COLECAO_AVISOS}/${p.id}-3`,{cicloVida:{natureza:'por-ciclo',caixaSessaoId:sid},referencia:`Pedido nº ${String(i+1).padStart(3,'0')}`},true,true));
        }
        if(!resumoExiste)writes.push(gravar(`${b}/${CAMINHO_CONTADORES_3F}`,resumo,false,false));
        const r=await post(':commit',{transaction,writes});if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Abertura não confirmada. Consulte o caixa.','gravacao_indeterminada');escritaFeita=true;encerrada=true;
      },
      // Contas a pagar: documentos previamente lidos na mesma transação;
      // somente coleções privadas deste tenant, sem atualização arbitrária de outros módulos.
      async listarContasPagar(tenant,colecao,limite,filtro,apos){
        if(encerrada||escritaFeita||!ID.test(tenant)||!['financeiroPagarOrigens','financeiroPagarObrigacoes'].includes(colecao)||!Number.isInteger(limite)||limite<1||limite>241)throw Error('Consulta CAP fora do escopo.');
        const prefix=`${raiz}/estabelecimentos/${tenant}/${colecao}/`;
        if(apos!==undefined&&!ID.test(apos))throw Error('Cursor CAP inválido.');
        if(filtro!==undefined&&(colecao!=='financeiroPagarOrigens'||Object.keys(filtro).length!==1||! /^(fornecedores|pessoas):[A-Za-z0-9_-]{1,100}$/.test(filtro.beneficiario)))throw Error('Filtro CAP inválido.');
        const where=filtro?{fieldFilter:{field:{fieldPath:'modelo.beneficiario'},op:'EQUAL',value:{stringValue:filtro.beneficiario}}}:undefined;
        const r=await post(`/estabelecimentos/${tenant}:runQuery`,{transaction,structuredQuery:{from:[{collectionId:colecao}],...(where?{where}:{}),orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],...(apos?{startAt:{values:[{referenceValue:prefix+apos}],before:false}}:{}),limit:limite}});
        if(!Array.isArray(r)||r.length>limite+1)throw Error('Consulta CAP inválida.');
        const docs=[],vistos=new Set();for(const linha of r){if(!linha.document){if(!linha.readTime&&!linha.transaction)throw Error('Consulta CAP incompleta.');continue;}const {name,fields}=linha.document; if(typeof name!=='string'||!name.startsWith(prefix)||!ID.test(name.slice(prefix.length))||vistos.has(name))throw Error('Consulta CAP fora do escopo.');if(apos&&name<=prefix+apos)throw Error('Cursor CAP não avançou.');const d=decodificarCampos(fields);if(colecao==='financeiroPagarOrigens'&&d.id!==name.slice(prefix.length))throw Error('Origem CAP inconsistente.');vistos.add(name);docs.push(d);}if(docs.length>limite)throw Error('Página CAP excedida.');return docs;
      },
      // CEM: query privada, limitada e dentro da mesma transação de autorização.
      async listarRazaoCem(tenant,colecao,limite){
        if(encerrada||escritaFeita||!ID.test(tenant)||!['financeiroPagarMovimentos','financeiroCemMovimentos'].includes(colecao)||!Number.isInteger(limite)||limite<1||limite>601)throw Error('Consulta CEM fora do escopo.');
        const prefix=`${raiz}/estabelecimentos/${tenant}/${colecao}/`;
        const r=await post(`/estabelecimentos/${tenant}:runQuery`,{transaction,structuredQuery:{from:[{collectionId:colecao}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:limite}});
        if(!Array.isArray(r)||r.length>limite+1)throw Error('Consulta CEM inválida.');
        const docs=[],vistos=new Set();for(const linha of r){if(!linha.document){if(!linha.readTime&&!linha.transaction)throw Error('Consulta CEM incompleta.');continue;}const {name,fields}=linha.document;if(typeof name!=='string'||!name.startsWith(prefix)||!ID.test(name.slice(prefix.length))||vistos.has(name))throw Error('Consulta CEM fora do escopo.');vistos.add(name);docs.push({id:name.slice(prefix.length),dados:decodificarCampos(fields)});}if(docs.length>limite)throw Error('Consulta CEM excedida.');return docs;
      },
      async gravarCem(tenant,alteracoes,hoje){
        if(encerrada||escritaFeita||!ID.test(tenant)||!Array.isArray(alteracoes)||alteracoes.length<2||alteracoes.length>3)throw Error('Gravação CEM fora do escopo.');
        const prefix=`estabelecimentos/${tenant}/`,vistos=new Set();let movimentos=0,controles=0;
        const writes=alteracoes.map(({path,dados})=>{
          const [col,id,...resto]=typeof path==='string'&&path.startsWith(prefix)?path.slice(prefix.length).split('/'):[];
          if(!['financeiroCemMovimentos','financeiroCemControle','financeiroCadastros'].includes(col)||!ID.test(id??'')||resto.length||vistos.has(path)||!lidos.has(path)||dados?.estabelecimentoId!==tenant||dados.esquema!==1)throw Error('Documento CEM fora do escopo.');
          vistos.add(path);const anterior=lidos.get(path);const imutavel=col==='financeiroCemMovimentos';
          if(imutavel){movimentos++;if(anterior!==null||dados.movimento?.id!=='cem_'+id)throw Error('Histórico CEM imutável.');}
          else if(col==='financeiroCemControle'){controles++;if(id!=='atual'||dados.revisao!==(anterior?.revisao??0)+1)throw Error('Controle CEM inválido.');}
          else{if(id!=='contas'||anterior?.secao!==id||dados.secao!==id||dados.revisao!==anterior.revisao+1||dados.registros.length!==anterior.registros.length)throw Error('Vínculo CEM inválido.');const esperado=anterior.registros.map((r,i)=>({...r,jaUtilizado:r.jaUtilizado||dados.registros[i]?.jaUtilizado===true}));if(JSON.stringify(esperado)!==JSON.stringify(dados.registros))throw Error('Alteração de cadastro não autorizada.');}
          return {update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},currentDocument:{exists:anterior!==null},...(imutavel?{updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]}:{})};
        });
        if(movimentos!==1||controles!==1)throw Error('Operação CEM sem controle único.');await anexarIndice(this,tenant,alteracoes,writes,hoje);escritaFeita=true;const r=await commitFinanceiro(writes);if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Operação não confirmada. Consulte novamente.','gravacao_indeterminada');encerrada=true;
      },
      // Conciliação: demo ou capacidade exclusiva do piloto; escrita limitada a três documentos.
      async buscarItemHistorico(tenant,id,instante){
        if(encerrada||escritaFeita||!ID.test(tenant)||!ID.test(id)||typeof instante!=='string'||!Number.isFinite(Date.parse(instante)))throw Error('Consulta histórica inválida.');
        const parent=`/estabelecimentos/${tenant}/cardapioItens/${id}`,prefix=raiz+parent+'/historico/';
        const r=await post(parent+':runQuery',{transaction,structuredQuery:{from:[{collectionId:'historico'}],where:{fieldFilter:{field:{fieldPath:'encerradoEm'},op:'GREATER_THAN',value:{timestampValue:instante}}},orderBy:[{field:{fieldPath:'encerradoEm'},direction:'ASCENDING'}],limit:1}});
        if(!Array.isArray(r)||r.filter(x=>x.document).length>1)throw Error('Histórico indisponível.');
        const d=r.find(x=>x.document)?.document;if(!d)return null;if(!d.name.startsWith(prefix)||!/^\d+$/.test(d.name.slice(prefix.length)))throw Error('Histórico fora do escopo.');
        return decodificarCampos(d.fields);
      },
      async listarPendenciasDiarioCore(tenant){
        if(!carPiloto||tenant!==carPilotoTenant||encerrada||escritaFeita)throw Error('Diário fora do piloto.');
        const b=`estabelecimentos/${tenant}/`,prefix=`${raiz}/${b}financeiroContingenciaIntencoes/`;
        const [head,cp]=await this.ler([b+'financeiroContingenciaControle/atual',b+'financeiroContingenciaControle/aplicado']);
        const inicio=cp?.ordem??0,fim=head?.ordem??0;
        if(!Number.isSafeInteger(inicio)||!Number.isSafeInteger(fim)||inicio<0||fim<inicio||inicio===fim&&(cp?.ultimoId??'')!==(head?.ultimoId??''))throw Error('Controle financeiro inconsistente.');
        const pendentes=[];let cursor='',ordem=inicio,anterior=cp?.ultimoId??'';
        for(const sequencia of [false,true]){
          while(true){
            const q=sequencia?{from:[{collectionId:'financeiroContingenciaIntencoes'}],where:{fieldFilter:{field:{fieldPath:'ordem'},op:'GREATER_THAN',value:{integerValue:String(ordem)}}},orderBy:[{field:{fieldPath:'ordem'},direction:'ASCENDING'}],limit:100}:{from:[{collectionId:'financeiroContingenciaIntencoes'}],where:{fieldFilter:{field:{fieldPath:'esquema'},op:'EQUAL',value:{integerValue:'1'}}},orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],...(cursor?{startAt:{values:[{referenceValue:cursor}],before:false}}:{}),limit:100};
            const rs=await post('/estabelecimentos/'+tenant+':runQuery',{transaction,structuredQuery:q});
            if(!Array.isArray(rs))throw Error('Consulta financeira inválida.');
            const docs=rs.filter(r=>r.document).map(r=>{const n=r.document.name,id=n.startsWith(prefix)?n.slice(prefix.length):'',dados=decodificarCampos(r.document.fields);if(!ID.test(id)||dados.estabelecimentoId!==tenant||!(sequencia?intencaoSequenciada(dados):dados.esquema===1))throw Error('Intenção fora do escopo.');if(sequencia){if(dados.ordem!==ordem+1||dados.anteriorId!==anterior)throw Error('Sequência financeira inconsistente.');ordem=dados.ordem;anterior=id;}else{if(cursor&&n<=cursor)throw Error('Cursor inválido.');cursor=n;}return {id,dados};});
            if(docs.length>100)throw Error('Página financeira inválida.');
            if(sequencia)pendentes.push(...docs);else for(let i=0;i<docs.length;i+=44){const parte=docs.slice(i,i+44),recibos=await this.ler(parte.map(x=>b+'financeiroContingenciaRecibos/'+x.id));for(const [j,x] of parte.entries()){const r=recibos[j];if(!r)pendentes.push(x);else if(r.payload!==x.dados.payload||!['aplicada','descartada'].includes(r.estado))throw Error('Recibo legado inconsistente.');}}
            if(docs.length<100)break;
          }
        }
        if(ordem!==fim||anterior!==(head?.ultimoId??''))throw Error('Diário incompleto.');
        const divergencias=[];for(let i=0;i<pendentes.length;i+=44){const parte=pendentes.slice(i,i+44),ds=await this.ler(parte.map(x=>b+'financeiroContingenciaDivergencias/'+x.id));for(const [j,dados] of ds.entries())if(dados)divergencias.push({id:parte[j].id,dados});}
        return {pendentes,divergencias};
      },
      async listarDiarioCore(tenant,colecao){
        if(!carPiloto||tenant!==carPilotoTenant||encerrada||escritaFeita||!['financeiroContingenciaIntencoes','financeiroContingenciaRecibos','financeiroContingenciaDivergencias'].includes(colecao))throw Error('Diário Core fora do piloto.');
        const prefix=`${raiz}/estabelecimentos/${tenant}/${colecao}/`;
        const r=await post(`/estabelecimentos/${tenant}:runQuery`,{transaction,structuredQuery:{from:[{collectionId:colecao}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:501}});
        if(!Array.isArray(r))throw Error('Consulta inválida.');const docs=[],vistos=new Set();
        for(const l of r){if(!l.document){if(!l.readTime&&!l.transaction)throw Error('Consulta incompleta.');continue;}const {name,fields}=l.document,id=typeof name==='string'&&name.startsWith(prefix)?name.slice(prefix.length):'',dados=decodificarCampos(fields);if(!ID.test(id)||vistos.has(id)||(dados.esquema!==1&&!(colecao==='financeiroContingenciaIntencoes'&&intencaoSequenciada(dados)))||dados.estabelecimentoId!==tenant)throw Error('Documento fora do escopo.');vistos.add(id);docs.push({id,dados});}
        if(docs.length>500)throw new FalhaPedido(409,'Limite de 500 registros do diário atingido; consulta não truncada.','diario_limite');return docs;
      },
      async gravarDivergenciaCore(tenant,id,dados){
        const b=`estabelecimentos/${tenant}/`,p=b+'financeiroContingenciaDivergencias/'+id,origem=lidos.get(b+'financeiroContingenciaIntencoes/'+id),admin=lidos.get('coreAdmins/'+dados.atorCoreUid),modo=lidos.get('infraestrutura/pedidosContingencia');
        if(!carPiloto||tenant!==carPilotoTenant||!ID.test(id)||encerrada||escritaFeita||!lidos.has(p)||lidos.get(b+'financeiroContingenciaRecibos/'+id)!==null||!origem||origem.versaoPolitica>=dados.versao||modo?.ativa!==false||modo.versao!==dados.versao||admin?.role!=='admin'||admin.ativo!==true||dados.estabelecimentoId!==tenant||dados.intencaoId!==id)throw Error('Divergência fora do escopo.');
        escritaFeita=true;const r=await post(':commit',{transaction,writes:[{update:{name:`${raiz}/${p}`,fields:codificarCampos(dados)},currentDocument:{exists:lidos.get(p)!==null},updateTransforms:[{fieldPath:'registradoEm',setToServerValue:'REQUEST_TIME'}]}]});
        if(r.writeResults?.length!==1)throw Error('Divergência não confirmada.');encerrada=true;
      },
      async listarConciliacaoLocal(tenant,colecao,limite){
        if(!conciliacaoPermitida(tenant)||encerrada||escritaFeita||!['financeiroCarPedidos','financeiroConciliacaoRegistros','financeiroConciliacaoAuditoria',...(carLaboratorio||visaoGeralPilotoTenant===tenant?['financeiroCarReceitas']:[])].includes(colecao)||!Number.isInteger(limite)||limite<1||limite>2001)throw Error('Consulta de conciliação fora do escopo.');
        const prefix=`${raiz}/estabelecimentos/${tenant}/${colecao}/`;
        const r=await post(`/estabelecimentos/${tenant}:runQuery`,{transaction,structuredQuery:{from:[{collectionId:colecao}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:limite}});
        if(!Array.isArray(r))throw Error('Consulta de conciliação inválida.');const docs=[],vistos=new Set();
        for(const l of r){if(!l.document){if(!l.readTime&&!l.transaction)throw Error('Consulta incompleta.');continue;}const {name,fields}=l.document,id=typeof name==='string'&&name.startsWith(prefix)?name.slice(prefix.length):'',dados=decodificarCampos(fields);if(!ID.test(id)||vistos.has(id)||(dados.esquema!==1&&!(colecao==='financeiroContingenciaIntencoes'&&intencaoSequenciada(dados)))||dados.estabelecimentoId!==tenant)throw Error('Documento fora do escopo.');vistos.add(id);docs.push({id,dados});}
        if(docs.length>limite)throw Error('Consulta excedida.');return docs;
      },
      async gravarConciliacaoLocal(tenant,alteracoes){
        if(!conciliacaoPermitida(tenant)||encerrada||escritaFeita||!Array.isArray(alteracoes)||alteracoes.length!==3)throw Error('Gravação de conciliação fora do escopo.');
        const b=`estabelecimentos/${tenant}/`,cols=['financeiroConciliacaoRegistros','financeiroConciliacaoAuditoria','financeiroConciliacaoControle'];
        const vistos=new Set();const writes=alteracoes.map(({path,dados})=>{const [col,id,...resto]=path.startsWith(b)?path.slice(b.length).split('/'):[];if(!cols.includes(col)||vistos.has(col)||!ID.test(id??'')||resto.length||!lidos.has(path)||dados.esquema!==1||dados.estabelecimentoId!==tenant||JSON.stringify(dados).length>30000)throw Error('Documento de conciliação inválido.');vistos.add(col);const a=lidos.get(path);if(col===cols[1]?a!==null||dados.operacaoId!==id: dados.revisao!==(a?.revisao??0)+1)throw Error('Revisão inválida.');if(col===cols[0]&&dados.registro.id!==id||col===cols[2]&&id!=='atual')throw Error('Identidade inválida.');return {update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},currentDocument:{exists:a!==null},...(col===cols[1]?{updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]}:{})};});
        const registro=alteracoes.find(w=>w.path.startsWith(b+cols[0]+'/')).dados,aud=alteracoes.find(w=>w.path.startsWith(b+cols[1]+'/')).dados,controle=alteracoes.find(w=>w.path.startsWith(b+cols[2]+'/')).dados;
        if(JSON.stringify(registro.registro)!==JSON.stringify(aud.registro)||registro.operacaoId!==aud.operacaoId||controle.ultimaOperacao!==aud.operacaoId)throw Error('Auditoria inconsistente.');
        escritaFeita=true;const r=await commitFinanceiro(writes);if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Conferência não confirmada. Recupere a mesma intenção.','gravacao_indeterminada');encerrada=true;
      },
      // Fundação CAR: exclusivamente adaptador de laboratório, sem despacho HTTP.
      async listarPedidosCarLocal(tenant){
        if(!pedidoCarPermitido(tenant)||encerrada||escritaFeita||!ID.test(tenant))throw Error('Consulta de pedidos restrita ao laboratório.');
        const prefix=`${raiz}/estabelecimentos/${tenant}/pedidos/`;
        const r=await post(`/estabelecimentos/${tenant}:runQuery`,{transaction,structuredQuery:{from:[{collectionId:'pedidos'}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:1001}});
        if(!Array.isArray(r))throw Error('Consulta de pedidos inválida.');
        const docs=[],vistos=new Set();for(const linha of r){if(!linha.document){if(!linha.readTime&&!linha.transaction)throw Error('Consulta de pedidos incompleta.');continue;}const {name,fields}=linha.document,id=typeof name==='string'&&name.startsWith(prefix)?name.slice(prefix.length):'';const dados=decodificarCampos(fields);if(!/^p_[a-f0-9]{48}$/.test(id)||vistos.has(id)||dados.estabelecimentoId!==tenant)throw Error('Pedido fora do escopo.');vistos.add(id);docs.push({id,dados});}
        if(docs.length>1000)throw Error('Limite de 1.000 pedidos do laboratório.');return docs;
      },
      async gravarParcelaCar(tenant,alteracoes,hoje){
        if(!pedidoCarPermitido(tenant)||encerrada||escritaFeita||!ID.test(tenant)||!Array.isArray(alteracoes)||alteracoes.length<3||alteracoes.length>5)throw Error('Gravação de parcela fora do laboratório.');
        const b=`estabelecimentos/${tenant}/`,vistos=new Set(),counts={financeiroCarPedidos:0,financeiroCarPedidoAuditoria:0,financeiroCarControle:0,financeiroCemMovimentos:0,financeiroCemControle:0};
        const writes=alteracoes.map(({path,dados})=>{const [col,id,...resto]=path.startsWith(b)?path.slice(b.length).split('/'):[];if(!Object.hasOwn(counts,col)||!ID.test(id??'')||resto.length||vistos.has(path)||!lidos.has(path)||dados.esquema!==1||dados.estabelecimentoId!==tenant)throw Error('Parcela CAR fora do escopo.');vistos.add(path);counts[col]++;const anterior=lidos.get(path),imutavel=['financeiroCarPedidoAuditoria','financeiroCemMovimentos'].includes(col);if(imutavel&&anterior!==null)throw Error('Histórico imutável.');if(col==='financeiroCarPedidos'&&(!anterior||dados.pedidoId!==id||dados.revisao!==anterior.revisao||dados.revisaoRepasses!==(anterior.revisaoRepasses??0)+1))throw Error('Revisão de parcela inválida.');if(col.endsWith('Controle')&&(id!=='atual'||dados.revisao!==(anterior?.revisao??0)+1))throw Error('Controle inválido.');if(col==='financeiroCemMovimentos'&&(dados.movimento?.id!=='cem_'+id||dados.movimento.origem!=='receber'||!['entrada','estorno'].includes(dados.movimento.tipo)))throw Error('Movimento de parcela inválido.');return {update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},currentDocument:{exists:anterior!==null},...(imutavel?{updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]}:{})};});
        if(counts.financeiroCarPedidos!==1||counts.financeiroCarPedidoAuditoria!==1||counts.financeiroCarControle!==1||counts.financeiroCemMovimentos>1||counts.financeiroCemMovimentos!==counts.financeiroCemControle)throw Error('Operação de parcela sem controle único.');
        if(counts.financeiroCemMovimentos)await anexarIndice(this,tenant,alteracoes,writes,hoje);
        escritaFeita=true;const r=await commitFinanceiro(writes);if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Operação não confirmada. Consulte novamente.','gravacao_indeterminada');encerrada=true;
      },
      async listarCarManual(tenant,limite,estado,clienteId,apos){
        if(!carPermitido(tenant)||encerrada||escritaFeita||!ID.test(tenant)||limite!==11||!['','pendentes','recebidos','estornos','estornados'].includes(estado)||!(clienteId===''||ID.test(clienteId))||estado&&clienteId||!(apos===null||ID.test(apos)))throw Error('Consulta CAR fora do escopo.');
        const col='financeiroCarReceitas',prefix=`${raiz}/estabelecimentos/${tenant}/${col}/`;
        const where=estado||clienteId?{fieldFilter:{field:{fieldPath:estado?'estado':'clienteId'},op:'EQUAL',value:{stringValue:estado||clienteId}}}:undefined;
        const r=await post(`/estabelecimentos/${tenant}:runQuery`,{transaction,structuredQuery:{from:[{collectionId:col}],...(where?{where}:{}),orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],...(apos?{startAt:{values:[{referenceValue:prefix+apos}],before:false}}:{}),limit:limite}});
        if(!Array.isArray(r)||r.length>limite+1)throw Error('Resposta CAR inválida.');
        const docs=[],vistos=new Set();let ultimo=apos??'';for(const linha of r){if(!linha.document){if(!linha.readTime&&!linha.transaction)throw Error('Consulta CAR incompleta.');continue;}const {name,fields}=linha.document;if(typeof name!=='string'||!name.startsWith(prefix))throw Error('Consulta CAR fora do escopo.');const id=name.slice(prefix.length);if(!ID.test(id)||vistos.has(id)||id<=ultimo)throw Error('Cursor CAR inválido.');const dados=decodificarCampos(fields);if(dados.id!==id||dados.estabelecimentoId!==tenant||estado&&dados.estado!==estado||clienteId&&dados.clienteId!==clienteId)throw Error('Documento CAR fora do escopo.');docs.push({id,dados});vistos.add(id);ultimo=id;}
        if(docs.length>limite)throw Error('Página CAR excedida.');return docs;
      },
      async gravarCarManual(tenant,alteracoes,hoje){
        if(!carPermitido(tenant)||!cemIndexado||encerrada||escritaFeita||!ID.test(tenant)||!Array.isArray(alteracoes)||alteracoes.length<3||alteracoes.length>9)throw Error('Gravação CAR fora do laboratório.');
        const b=`estabelecimentos/${tenant}/`,vistos=new Set(),contagem={financeiroCarReceitas:0,financeiroCarAuditoria:0,financeiroCarControle:0,financeiroCemMovimentos:0,financeiroCemControle:0,financeiroCadastros:0};
        const writes=alteracoes.map(({path,dados})=>{
          const [col,id,...resto]=typeof path==='string'&&path.startsWith(b)?path.slice(b.length).split('/'):[];
          if(!Object.hasOwn(contagem,col)||!ID.test(id??'')||resto.length||vistos.has(path)||!lidos.has(path)||dados?.estabelecimentoId!==tenant||dados.esquema!==1)throw Error('Documento CAR fora do escopo.');
          vistos.add(path);contagem[col]++;const anterior=lidos.get(path),imutavel=['financeiroCarAuditoria','financeiroCemMovimentos'].includes(col);
          if(imutavel&&anterior!==null)throw Error('Histórico CAR imutável.');
          if(!imutavel&&dados.revisao!==(anterior?.revisao??0)+1)throw Error('Revisão CAR inválida.');
          if(col==='financeiroCarReceitas'&&dados.id!==id||col.endsWith('Controle')&&id!=='atual')throw Error('Identificação CAR inválida.');
          if(col==='financeiroCemMovimentos'&&(!/^car_[A-Za-z0-9_-]{1,80}$/.test(id)||dados.movimento?.id!=='cem_'+id||dados.movimento.origem!=='receber'||!['entrada','estorno'].includes(dados.movimento.tipo)||!ID.test(dados.carReceitaId??'')))throw Error('Movimento CAR inválido.');
          if(col==='financeiroCadastros'){
            if(!['pessoas','categorias','contas','formas-de-pagamento'].includes(id)||anterior?.secao!==id||dados.secao!==id||!Array.isArray(dados.registros)||anterior.registros.length!==dados.registros.length)throw Error('Vínculo CAR inválido.');
            const esperado=anterior.registros.map((r,i)=>({...r,jaUtilizado:r.jaUtilizado||dados.registros[i]?.jaUtilizado===true}));if(JSON.stringify(esperado)!==JSON.stringify(dados.registros))throw Error('Alteração de cadastro não autorizada.');
          }
          if(new TextEncoder().encode(JSON.stringify(dados)).length>500000)throw Error('Documento CAR excede limite preventivo.');
          return {update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},currentDocument:{exists:anterior!==null},...(imutavel?{updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]}:{})};
        });
        if(contagem.financeiroCarReceitas!==1||contagem.financeiroCarAuditoria!==1||contagem.financeiroCarControle!==1||contagem.financeiroCemMovimentos>1||contagem.financeiroCemMovimentos!==contagem.financeiroCemControle)throw Error('Operação CAR sem auditoria ou controle único.');
        const receita=alteracoes.find(w=>w.path.startsWith(b+'financeiroCarReceitas/')).dados,aud=alteracoes.find(w=>w.path.startsWith(b+'financeiroCarAuditoria/')).dados,mov=alteracoes.find(w=>w.path.startsWith(b+'financeiroCemMovimentos/'))?.dados;
        if(aud.receitaId!==receita.id||JSON.stringify(aud.posterior)!==JSON.stringify(receita)||mov&&(mov.carReceitaId!==receita.id||mov.atorUid!==aud.atorUid))throw Error('Vínculo de auditoria CAR inválido.');
        if(mov)await anexarIndice(this,tenant,alteracoes,writes,hoje);
        escritaFeita=true;const r=await commitFinanceiro(writes);if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Operação não confirmada. Consulte novamente.','gravacao_indeterminada');encerrada=true;
      },
      async gravarContasPagar(tenant,alteracoes,hoje){
        if(encerrada||escritaFeita||!ID.test(tenant)||!Array.isArray(alteracoes)||!alteracoes.length||alteracoes.length>71)throw Error('Gravação de contas a pagar fora do escopo.');
        const prefixo=`estabelecimentos/${tenant}/`,vistos=new Set(),permitidas=new Set(['financeiroPagarOrigens','financeiroPagarObrigacoes','financeiroPagarAuditoria','financeiroPagarMovimentos','financeiroPagarNfe','financeiroCadastros','financeiroPagarControle']);
        let auditorias=0,controles=0;
        const writes=alteracoes.map(({path,dados})=>{
          const [col,id,...resto]=typeof path==='string'&&path.startsWith(prefixo)?path.slice(prefixo.length).split('/'):[];
          if(!permitidas.has(col)||!ID.test(id??'')||resto.length||vistos.has(path)||!lidos.has(path)||dados?.estabelecimentoId!==tenant)throw Error('Documento financeiro fora do escopo.');
          vistos.add(path);const anterior=lidos.get(path),imutavel=['financeiroPagarAuditoria','financeiroPagarMovimentos','financeiroPagarNfe'].includes(col);
          if(col==='financeiroPagarAuditoria')auditorias++;
          if(col==='financeiroPagarControle'){if(id!=='atual'||dados.esquema!==1||!ID.test(dados.ultimaOperacao??''))throw Error('Controle CAP inválido.');controles++;}
          if(imutavel&&anterior!==null)throw Error('Histórico financeiro imutável.');
          if(!imutavel&&dados.revisao!==(anterior?.revisao??0)+1)throw Error('Revisão financeira inválida.');
          if(col==='financeiroCadastros'){
            if(!['fornecedores','pessoas','categorias','contas'].includes(id)||anterior?.secao!==id||dados.secao!==id||anterior.registros.length!==dados.registros.length)throw Error('Vínculo de cadastro inválido.');
            // Nesta operação apenas jaUtilizado pode passar de false para true.
            const esperado=anterior.registros.map((r,i)=>({...r,jaUtilizado:r.jaUtilizado||dados.registros[i]?.jaUtilizado===true}));
            if(JSON.stringify(esperado)!==JSON.stringify(dados.registros))throw Error('Alteração não autorizada de cadastro.');
          }
          if(new TextEncoder().encode(JSON.stringify(dados)).length>500000)throw Error('Documento financeiro excede limite preventivo.');
          return {update:{name:`${raiz}/${path}`,fields:codificarCampos(dados)},currentDocument:{exists:anterior!==null},...(imutavel?{updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]}:{})};
        });
        if(auditorias!==1||controles!==1)throw Error('Operação financeira sem auditoria ou controle único.');
        await anexarIndice(this,tenant,alteracoes,writes,hoje);escritaFeita=true;const r=await commitFinanceiro(writes);if(!Array.isArray(r.writeResults)||r.writeResults.length!==writes.length)throw new FalhaPedido(503,'Operação não confirmada. Consulte novamente.','gravacao_indeterminada');encerrada=true;
      },
      async gravarCadastroFinanceiro(tenant,secao,doc,operacaoId,event){
        const seccoes=['fornecedores','pessoas','categorias','contas','formas-de-pagamento'];
        const path=`estabelecimentos/${tenant}/financeiroCadastros/${secao}`,ev=`estabelecimentos/${tenant}/financeiroCadastrosAuditoria/${operacaoId}`;
        if(encerrada||escritaFeita||!ID.test(tenant)||!ID.test(operacaoId)||!seccoes.includes(secao)||!lidos.has(path)||lidos.get(ev)!==null||doc.estabelecimentoId!==tenant||doc.secao!==secao||event.estabelecimentoId!==tenant||event.secao!==secao||doc.revisao!==(lidos.get(path)?.revisao??0)+1)throw Error('Gravação de cadastro fora do escopo.');
        escritaFeita=true;
        const writes=[{update:{name:`${raiz}/${path}`,fields:codificarCampos(doc)},currentDocument:{exists:lidos.get(path)!==null}},{update:{name:`${raiz}/${ev}`,fields:codificarCampos(event)},currentDocument:{exists:false},updateTransforms:[{fieldPath:'criadoEm',setToServerValue:'REQUEST_TIME'}]}];
        const r=await commitFinanceiro(writes);if(!Array.isArray(r.writeResults)||r.writeResults.length!==2)throw new FalhaPedido(503,'Cadastro não confirmado. Atualize a consulta.','gravacao_indeterminada');encerrada=true;
      },
      async fechar(){
        if(encerrada)return;
        encerrada=true;
        try{await post(':rollback',{transaction});}catch{/* Não repetir gravação. */}
      }
    };
  })();
}
