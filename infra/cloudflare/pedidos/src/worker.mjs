import {exigirRazaoRecuperado} from './contingencia-financeira-barreira.mjs';
import {ROTA_COMANDOS, executarComandoPedidos} from './comandos.mjs';
import {ROTA_IMPRESSAO_PEDIDO,validarImpressaoPedido,consultarImpressaoPedido} from './impressao-pedido.mjs';
import {ROTA_CONFIGURACOES,validarConfiguracoes,operarConfiguracoes} from './configuracoes.mjs';
import {ROTA_DELIVERY,validarDelivery,operarDelivery,executarAceiteDeliveryComRetry} from './delivery.mjs';
import {ROTA_CORE_FINANCEIRO,validarCoreFinanceiro,operarCoreFinanceiro} from './contingencia-financeira-core.mjs';
import {ROTA_CONTINGENCIA_FINANCEIRA,validarRecuperacaoFinanceira,recuperarIntencaoFinanceira} from './contingencia-financeira-registro.mjs';
import {ROTA_VISAO_GERAL,validarVisaoGeral,operarVisaoGeral} from './visao-geral.mjs';
import {ROTA_CONCILIACAO_FINANCEIRA,validarConciliacao as validarConferenciaFinanceira,operarConciliacao} from './conciliacao-financeira.mjs';
import {validarCarManual,operarCarManual} from './car-manual.mjs';
import {ROTA_CEM,validarCem,operarCem} from './contas-movimentacoes.mjs';
import {ROTA_PAGAR,validarContasPagar,operarContasPagar} from './contas-pagar.mjs';
import {ROTA_CADASTROS,validarCadastros,operarCadastros} from './cadastros-financeiros.mjs';
import {ROTA_RECEBIMENTOS,validarRecebimentos,operarRecebimentos} from './recebimentos.mjs';
/** Mobbi — 4.4B / V117. Worker EXCLUSIVO de Pedidos, OFF por padrão, SEM DEPLOY.
 * Nunca reutiliza a chave administrativa do Worker mobbi-cardapio.
 * NÃO expor este endpoint publicamente antes da homologação 4.4D.
 */
import {FalhaPedido} from './operacao.mjs';
import {validarSolicitacaoCriacaoV2,ROTA_CRIACAO_V2} from './contrato-criacao-v2.mjs';
import {criarPedidoAutorizadoV2} from './operacao-v2.mjs';
import {ROTA_CONCILIACAO,validarConciliacao,conciliarPedidoV2} from './conciliacao-v2.mjs';
import {ROTA_RECONCILIAR_CONTINGENCIA,validarReconciliacaoContingencia,reconciliarContingencia} from './reconciliacao-contingencia.mjs';
import {reconciliarContingenciaIntegrada} from './promocao-integrada.mjs';
import {ROTA_RECUPERACAO_3B,validarRecuperacao3B,recuperarProjecoes3B} from './recuperacao-3b.mjs';
import {ROTA_TRANSICAO_3CD,validarTransicao3CD,executarTransicao3CDComRetry} from './transicoes-3cd.mjs';
import {ROTA_CAIXA_3H1,validarAbertura3H1,abrirCaixa3H1} from './caixa-3h1.mjs';
import {validarReconciliacaoCaixaCF,reconciliarCaixaCF} from './caixa-conciliacao-cf.mjs';
import {ROTA_CAIXA_FECHAMENTO,validarExpediente,operarExpediente} from './caixa-fechamento.mjs';
import {abrirTransacaoPedidos} from './firestore-rest.mjs';

const enc=new TextEncoder();
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const json64=v=>b64(enc.encode(JSON.stringify(v)));
const sha256=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),n=>n.toString(16).padStart(2,'0')).join('');
let tokenCache=null;
async function tokenGoogle(env){
  if(tokenCache?.email===env.GOOGLE_CLIENT_EMAIL&&tokenCache.projeto===env.FIREBASE_PROJECT_ID&&tokenCache.expira>Date.now()+60000)return tokenCache.token;
  const now=Math.floor(Date.now()/1000),aud='https://oauth2.googleapis.com/token';
  const jwt=`${json64({alg:'RS256',typ:'JWT'})}.${json64({iss:env.GOOGLE_CLIENT_EMAIL,scope:'https://www.googleapis.com/auth/datastore',aud,iat:now,exp:now+3500})}`;
  const pem=env.GOOGLE_PRIVATE_KEY.replace(/\\n/g,'\n').replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'');
  const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const signature=b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(jwt))));
  const r=await fetch(aud,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:`${jwt}.${signature}`})});
  if(!r.ok)throw new FalhaPedido(503,'Credenciais do servidor indisponíveis.','autorizacao_servidor');
  const dados=await r.json();
  if(typeof dados.access_token!=='string'||!dados.access_token)throw new FalhaPedido(503,'Credenciais do servidor indisponíveis.','autorizacao_servidor');
  tokenCache={email:env.GOOGLE_CLIENT_EMAIL,projeto:env.FIREBASE_PROJECT_ID,token:dados.access_token,expira:Date.now()+Math.min(Number(dados.expires_in)||3000,3500)*1000};
  return dados.access_token;
}
async function validarFirebase(request,env){
  const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9._-]+)$/)?.[1];
  if(!token||token.length>8192)throw new FalhaPedido(401,'Sessão inválida.','sem_sessao');
  let resposta;
  try{resposta=await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`,
    {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})});}
  catch{throw new FalhaPedido(503,'Verificação de sessão indisponível.','auth_indisponivel');}
  if(!resposta.ok)throw new FalhaPedido(401,'Sessão expirada ou inválida.','sem_sessao');
  const user=(await resposta.json()).users?.[0];
  let claims;
  try{
    const parte=token.split('.')[1];
    claims=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(parte.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))));
  }catch{throw new FalhaPedido(401,'Sessão inválida.','sem_sessao');}
  if(!user||user.disabled||!user.email||!user.localId||!claims||
    !/^[A-Za-z0-9_-]{1,128}$/.test(user.localId)||claims.sub!==user.localId||
    typeof claims.email!=='string'||claims.email.toLowerCase()!==user.email.toLowerCase()||
    claims.aud!==env.FIREBASE_PROJECT_ID||claims.iss!==`https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`||
    typeof claims.exp!=='number'||claims.exp<=Date.now()/1000||
    typeof claims.auth_time!=='number'||claims.auth_time<Number(user.validSince||0))
    throw new FalhaPedido(401,'Sessão inválida ou revogada.','sem_sessao');
  return {uid:user.localId,email:user.email.toLowerCase()};
}
/** Não armazenar na memória um corpo arbitrário acima do teto, mesmo sem Content-Length. */
async function lerCorpoLimitado(request,maxBytes=32768){
  if(!request.body)throw new FalhaPedido(400,'Pedido inválido.','pedido_invalido');
  const reader=request.body.getReader();const partes=[];let total=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;
      total+=value.byteLength;
      if(total>maxBytes)throw new FalhaPedido(400,'Pedido excede tamanho permitido.','pedido_invalido');
      partes.push(value);
    }
  }finally{reader.releaseLock();}
  const bytes=new Uint8Array(total);let off=0;for(const parte of partes){bytes.set(parte,off);off+=parte.byteLength;}
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw new FalhaPedido(400,'Texto do pedido inválido.','pedido_invalido');}
}
const respostas={
  proibido:'Origem não autorizada.',
  metodo:'Método não permitido.',
  desabilitado:'Criação de pedidos ainda não habilitada.'
};
/** Dependências opcionais são usadas somente em testes LOCALMENTE; NÃO vêm do HTTP. */
export function criarManipuladorPedidos({autenticar=validarFirebase,googleToken=tokenGoogle,abrirTransacao=abrirTransacaoPedidos,hash=sha256,permitirPixDemo=false}={}){
  return async (request,env)=>{
    const origin=request.headers.get('Origin')||'';
    const rota=new URL(request.url).pathname;
    const reconciliar=rota===ROTA_RECONCILIAR_CONTINGENCIA;
    const recuperar3B=rota===ROTA_RECUPERACAO_3B;
    const transicao3CD=rota===ROTA_TRANSICAO_3CD;
    const caixa3H1=rota===ROTA_CAIXA_3H1;
    const expediente=rota===ROTA_CAIXA_FECHAMENTO;
    const financeiro=rota===ROTA_RECEBIMENTOS;
    const cf=rota===ROTA_CONCILIACAO_FINANCEIRA;
    const vg=rota===ROTA_VISAO_GERAL;
    const diario=rota===ROTA_CONTINGENCIA_FINANCEIRA,coreFinanceiro=rota===ROTA_CORE_FINANCEIRO;
    const car=rota==='/v2/financeiro/car';
    const delivery=rota===ROTA_DELIVERY;
    const configuracoes=rota===ROTA_CONFIGURACOES;
    const comandos=rota===ROTA_COMANDOS;
    const impressao=rota===ROTA_IMPRESSAO_PEDIDO;
    const cadastros=rota===ROTA_CADASTROS;
    const cem=rota===ROTA_CEM;
    const pagar=rota===ROTA_PAGAR;
    const pixDemo=permitirPixDemo===true&&env.FIREBASE_PROJECT_ID==='demo-mobbi-visual';
    const cicloSolicitado=env.PEDIDOS_CICLO_3H2_ATIVO==='1';
    const integracao3H2=cicloSolicitado&&env.CRIACAO_PEDIDOS_ATIVA==='1'&&env.NUMERACAO_CAIXA_ATIVA==='1'&&env.PEDIDOS_TRANSICOES_3CD_ATIVAS==='1'&&env.CAIXA_3H1_ATIVA==='0'&&env.PEDIDOS_PROJECAO_3B_ATIVA==='0'&&env.PEDIDOS_CONTINGENCIA_3G_ATIVA==='0'&&env.PEDIDOS_CONTADORES_3F_ATIVOS==='1';
    const permitido=Boolean(origin)&&(((reconciliar||coreFinanceiro)?env.CORE_ORIGINS:env.WEB_ORIGINS)||'').split(',').map(v=>v.trim()).includes(origin);
    const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin',
      ...(permitido?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS'}:{})};
    const responder=(status,obj)=>new Response(JSON.stringify(obj),{status,headers});
    if(!permitido)return responder(403,{erro:respostas.proibido});
    if(!impressao&&!delivery&&!configuracoes&&!comandos&&!coreFinanceiro&&!diario&&!vg&&!cf&&!cem&&!pagar&&!cadastros&&!car&&!financeiro&&!expediente&&!caixa3H1&&!reconciliar&&!recuperar3B&&!transicao3CD&&rota!==ROTA_CRIACAO_V2&&rota!==ROTA_CONCILIACAO&&rota!=='/pedidos/criar')return responder(404,{erro:'Rota inexistente.'});
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
    if(request.method!=='POST')return responder(405,{erro:respostas.metodo});
    if(comandos){
      if(env.CONFIGURACOES_ATIVAS!=='1'||!env.FIREBASE_PROJECT_ID||!env.FIREBASE_API_KEY||!env.GOOGLE_CLIENT_EMAIL||!env.GOOGLE_PRIVATE_KEY)return responder(503,{erro:'Operação temporariamente indisponível.',codigo:'comandos_off'});
      let txC;
      try{
        const tamanho=Number(request.headers.get('Content-Length')||0);
        if(tamanho>400000||request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw new FalhaPedido(400,'Pedido inválido.','pedido_invalido');
        const bruto=await lerCorpoLimitado(request,400000);
        let corpoC;try{corpoC=JSON.parse(bruto);}catch{throw new FalhaPedido(400,'Pedido inválido.','pedido_invalido');}
        const identidadeC=await autenticar(request,env);
        const tokenC=await googleToken(env);
        const cemPilotoC=env.FIREBASE_PROJECT_ID==='gestao-mobbi-v2'&&env.PILOTO_PEDIDOS_TENANT==='0MDFf7OZb2iDZSBPABP5'&&env.PILOTO_PEDIDOS_UID==='dXdk0aTQopP3mq1HSq9L8D5Q8R23';
        const cemIndexadoC=env.FIREBASE_PROJECT_ID==='demo-mobbi-contas-pagar'?env.FINANCEIRO_CEM_ATIVO==='1':cemPilotoC&&env.FINANCEIRO_CEM_INDICE_ATIVO==='1';
        const carAtivoC=env.FINANCEIRO_CAR_INTEGRADO_ATIVO==='1'&&cemPilotoC&&cemIndexadoC&&integracao3H2&&env.FINANCEIRO_CEM_ATIVO==='1'&&env.FINANCEIRO_CADASTROS_ATIVO==='1'&&env.FINANCEIRO_PAGAR_ATIVO==='1'&&env.FINANCEIRO_RECEBIMENTOS_ATIVO==='1'&&env.CAIXA_FECHAMENTO_ATIVO==='1'&&env.FINANCEIRO_CEM_MANUTENCAO==='0';
        txC=await abrirTransacao(env.FIREBASE_PROJECT_ID,tokenC,{avisosIndividuais:integracao3H2&&env.PEDIDOS_AVISOS_INDIVIDUAIS_ATIVOS==='1',...(carAtivoC?{cemIndexado:true,carPilotoTenant:env.PILOTO_PEDIDOS_TENANT}:{})});
        const opcoesC={uidResponsavel:env.PILOTO_PEDIDOS_UID,configuracoesAtivas:env.CONFIGURACOES_ATIVAS==='1',numeracaoAtiva:env.NUMERACAO_CAIXA_ATIVA==='1',integracao3H2,financeiroAtivo:env.FINANCEIRO_RECEBIMENTOS_ATIVO==='1'&&env.CAIXA_FECHAMENTO_ATIVO==='1',fretePedidoAtivo:integracao3H2&&env.DELIVERY_ATIVO==='1'&&env.CONFIGURACOES_ATIVAS==='1'&&env.DELIVERY_FRETE_PEDIDO_ATIVO==='1',contingenciaIntegrada:integracao3H2&&env.PEDIDOS_CONTINGENCIA_INTEGRADA_RECONCILIACAO_ATIVA==='1'&&env.PEDIDOS_AVISOS_INDIVIDUAIS_ATIVOS==='1',deliveryAtivo:env.DELIVERY_ATIVO==='1'};
        return responder(200,await executarComandoPedidos(txC,identidadeC,corpoC,opcoesC));
      }catch(e){
        return responder(e instanceof FalhaPedido?e.status:503,{erro:e instanceof FalhaPedido?e.message:'Operação não confirmada. Atualize a página e tente novamente.',codigo:e instanceof FalhaPedido?e.codigo:'erro_interno'});
      }finally{try{await txC?.fechar();}catch{/* sem rollback duplicado */}}
    }
    // CEM: indexador de CAP independente da exposição da interface CEM.
    const cemPiloto=env.FIREBASE_PROJECT_ID==='gestao-mobbi-v2'&&env.PILOTO_PEDIDOS_TENANT==='0MDFf7OZb2iDZSBPABP5'&&env.PILOTO_PEDIDOS_UID==='dXdk0aTQopP3mq1HSq9L8D5Q8R23';
    const cemIndexado=env.FIREBASE_PROJECT_ID==='demo-mobbi-contas-pagar'?env.FINANCEIRO_CEM_ATIVO==='1':cemPiloto&&env.FINANCEIRO_CEM_INDICE_ATIVO==='1';
    const carSolicitado=env.FINANCEIRO_CAR_INTEGRADO_ATIVO==='1';
    const carAtivo=carSolicitado&&cemPiloto&&cemIndexado&&integracao3H2&&env.FINANCEIRO_CEM_ATIVO==='1'&&env.FINANCEIRO_CADASTROS_ATIVO==='1'&&env.FINANCEIRO_PAGAR_ATIVO==='1'&&env.FINANCEIRO_RECEBIMENTOS_ATIVO==='1'&&env.CAIXA_FECHAMENTO_ATIVO==='1'&&env.FINANCEIRO_CEM_MANUTENCAO==='0';
    if((diario||coreFinanceiro)&&(env.FINANCEIRO_CONTINGENCIA_ATIVA!=='1'||!carAtivo||env.FINANCEIRO_CONCILIACAO_ATIVO!=='1'||env.FINANCEIRO_VISAO_GERAL_ATIVO!=='1'))return responder(503,{erro:'Recuperação financeira indisponível.',codigo:'contingencia_financeira_off'});
    if(vg&&(env.FINANCEIRO_VISAO_GERAL_ATIVO!=='1'||env.FINANCEIRO_CONCILIACAO_ATIVO!=='1'||!carAtivo))return responder(503,{erro:'Visão geral indisponível.',codigo:'visao_geral_off'});
    if(cf&&(env.FINANCEIRO_CONCILIACAO_ATIVO!=='1'||!carAtivo))return responder(503,{erro:'Conciliação financeira indisponível.',codigo:'conciliacao_off'});
    if(impressao&&(env.PEDIDOS_IMPRESSAO_DETALHES_ATIVA!=='1'||!integracao3H2||env.CAIXA_FECHAMENTO_ATIVO!=='1'))return responder(503,{erro:'Consulta de expedição ainda não habilitada.',codigo:'impressao_off'});
    if(configuracoes&&env.CONFIGURACOES_ATIVAS!=='1')return responder(503,{erro:'Configurações ainda não habilitadas.',codigo:'configuracoes_off'});
    if(delivery&&(env.DELIVERY_ATIVO!=='1'||!integracao3H2))return responder(503,{erro:'Delivery ainda não habilitado.',codigo:'delivery_off'});
    if(env.DELIVERY_FRETE_PEDIDO_ATIVO==='1'&&(delivery||rota===ROTA_CRIACAO_V2)&&(!integracao3H2||env.DELIVERY_ATIVO!=='1'||env.CONFIGURACOES_ATIVAS!=='1'))return responder(503,{erro:'Configuração de fretes incompleta.',codigo:'delivery_off'});
    const carOperacao=car||financeiro||rota===ROTA_CRIACAO_V2;
    if(car&&!carAtivo||carOperacao&&carSolicitado&&!carAtivo||env.FIREBASE_PROJECT_ID==='gestao-mobbi-v2'&&carOperacao&&env.FINANCEIRO_RECEBIMENTOS_ATIVO==='1'&&!carAtivo)return responder(503,{erro:'CAR integrado indisponível.',codigo:'car_off'});
    if((cem||pagar||cadastros)&&env.FINANCEIRO_CEM_MANUTENCAO==='1')return responder(503,{erro:'Financeiro temporariamente em manutenção.',codigo:'cem_manutencao'});
    if(cem&&(env.FINANCEIRO_CEM_ATIVO!=='1'||!cemIndexado||env.FINANCEIRO_CADASTROS_ATIVO!=='1'||env.FINANCEIRO_PAGAR_ATIVO!=='1'))return responder(503,{erro:'Contas e movimentações indisponível.',codigo:'cem_off'});
    if(pagar&&env.FINANCEIRO_CEM_INDICE_ATIVO==='1'&&!cemIndexado)return responder(503,{erro:'Configuração financeira inválida.',codigo:'cem_off'});
    if(pagar&&(env.FINANCEIRO_PAGAR_ATIVO!=='1'||!(env.FIREBASE_PROJECT_ID==='demo-mobbi-contas-pagar'||(env.FIREBASE_PROJECT_ID==='gestao-mobbi-v2'&&env.PILOTO_PEDIDOS_TENANT==='0MDFf7OZb2iDZSBPABP5'&&env.FINANCEIRO_CADASTROS_ATIVO==='1'))))return responder(503,{erro:'Contas a pagar ainda não habilitado.',codigo:'pagar_off'});
    if(cadastros&&env.FINANCEIRO_CADASTROS_ATIVO!=='1')return responder(503,{erro:'Cadastros ainda não habilitados.',codigo:'cadastros_off'});
    if(financeiro&&(!integracao3H2||env.FINANCEIRO_RECEBIMENTOS_ATIVO!=='1'||env.CAIXA_FECHAMENTO_ATIVO!=='1'))return responder(503,{erro:'Financeiro ainda não habilitado.',codigo:'financeiro_off'});
    if(expediente&&(!integracao3H2||env.CAIXA_FECHAMENTO_ATIVO!=='1'))return responder(503,{erro:'Fechamento ainda não habilitado.',codigo:'caixa_off'});
    if(cicloSolicitado&&!integracao3H2&&!reconciliar&&!pagar&&!cem)return responder(503,{erro:'Configuração de ciclo incompleta.',codigo:'ciclo_3h2_off'});
    if((caixa3H1?(env.CAIXA_3H1_ATIVA!=='1'||env.CRIACAO_PEDIDOS_ATIVA!=='0'||env.NUMERACAO_CAIXA_ATIVA==='1'||env.PEDIDOS_PROJECAO_3B_ATIVA!=='0'||env.PEDIDOS_TRANSICOES_3CD_ATIVAS!=='0'||env.PEDIDOS_CONTINGENCIA_3G_ATIVA!=='0'):transicao3CD?(!integracao3H2&&(env.PEDIDOS_TRANSICOES_3CD_ATIVAS!=='1'||env.CRIACAO_PEDIDOS_ATIVA!=='0'||env.NUMERACAO_CAIXA_ATIVA==='1'||env.PEDIDOS_PROJECAO_3B_ATIVA!=='0')):recuperar3B?(env.PEDIDOS_PROJECAO_3B_ATIVA!=='1'||env.CRIACAO_PEDIDOS_ATIVA!=='0'||env.NUMERACAO_CAIXA_ATIVA==='1'):reconciliar?env.RECONCILIACAO_CONTINGENCIA_ATIVA!=='1':!pagar&&!cem&&!configuracoes&&env.CRIACAO_PEDIDOS_ATIVA!=='1')||!env.FIREBASE_PROJECT_ID||!env.FIREBASE_API_KEY||!env.GOOGLE_CLIENT_EMAIL||!env.GOOGLE_PRIVATE_KEY)
      return responder(503,{erro:transicao3CD?'Operação de preparo ainda não habilitada.':respostas.desabilitado});
    if(env.PEDIDOS_CICLO_3H2_ATIVO!==undefined&&!integracao3H2&&!reconciliar&&!pagar&&!cem&&!configuracoes&&(env.CRIACAO_PEDIDOS_ATIVA==='1'||!['0','1'].includes(env.PEDIDOS_CICLO_3H2_ATIVO)))return responder(503,{erro:'Criação integrada ainda não habilitada.',codigo:'ciclo_3h2_off'});
    if(!integracao3H2&&!reconciliar&&!pagar&&!cem&&!configuracoes&&env.CRIACAO_PEDIDOS_ATIVA==='1'&&env.NUMERACAO_CAIXA_ATIVA==='1')return responder(503,{erro:'Numeração exige ciclo integrado.',codigo:'ciclo_3h2_off'});
    // V1 nunca pode contornar a conferência de preço/atendimento/pagamento da V2.
    if(rota==='/pedidos/criar')return responder(410,{erro:'Atualize o Mobbi para registrar pedidos.',codigo:'contrato_descontinuado'});
    let tx;
    try{
      const tamanho=Number(request.headers.get('Content-Length')||0);
      if(tamanho>32768 || request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')
        throw new FalhaPedido(400,'Pedido inválido.','pedido_invalido');
      const bruto=await lerCorpoLimitado(request);
      let recebido;try{recebido=JSON.parse(bruto);}catch{throw new FalhaPedido(400,'Pedido inválido.','pedido_invalido');}
      const caixaCF=reconciliar&&Object.hasOwn(recebido??{},'caixaSessaoId');
      const entrada=caixaCF?validarReconciliacaoCaixaCF(recebido):configuracoes?validarConfiguracoes(recebido):impressao?validarImpressaoPedido(recebido):delivery?validarDelivery(recebido):coreFinanceiro?validarCoreFinanceiro(recebido):diario?validarRecuperacaoFinanceira(recebido):vg?validarVisaoGeral(recebido):cf?validarConferenciaFinanceira(recebido,null):car?validarCarManual(recebido):cem?validarCem(recebido):pagar?validarContasPagar(recebido):cadastros?validarCadastros(recebido):financeiro?validarRecebimentos(recebido,{pixDemo}):expediente?validarExpediente(recebido):caixa3H1?validarAbertura3H1(recebido):transicao3CD?validarTransicao3CD(recebido,integracao3H2):recuperar3B?validarRecuperacao3B(recebido):reconciliar?validarReconciliacaoContingencia(recebido):rota===ROTA_CONCILIACAO?validarConciliacao(recebido):validarSolicitacaoCriacaoV2(recebido);
      // V134: escopo global opcional apenas na reconciliação, sempre com UID e papel Core admin.
      // Registro normal e conferência Web continuam restritos ao piloto.
      const globalReconciliacao=reconciliar&&env.RECONCILIACAO_GLOBAL_ATIVA==='1';
      if(coreFinanceiro?(!env.PILOTO_CONTINGENCIA_ADMIN_UID||entrada.estabelecimentoId&&entrada.estabelecimentoId!==env.PILOTO_PEDIDOS_TENANT):(!(reconciliar?env.PILOTO_CONTINGENCIA_ADMIN_UID:env.PILOTO_PEDIDOS_UID)||(!globalReconciliacao&&(!env.PILOTO_PEDIDOS_TENANT||entrada.estabelecimentoId!==env.PILOTO_PEDIDOS_TENANT))))throw new FalhaPedido(403,'Piloto não autorizado.','piloto_negado');
      const identidade=await autenticar(request,env);
      if(!impressao&&!delivery&&!configuracoes&&!vg&&!cf&&!cem&&!pagar&&!cadastros&&!car&&!financeiro&&!transicao3CD&&identidade.uid!==((reconciliar||coreFinanceiro)?env.PILOTO_CONTINGENCIA_ADMIN_UID:env.PILOTO_PEDIDOS_UID))throw new FalhaPedido(403,'Piloto não autorizado.','piloto_negado');
      // A promoção integrada nunca recai na rota legada. Flag própria OFF por padrão.
      const pilotoIntegrado=cicloSolicitado&&reconciliar&&entrada.estabelecimentoId===env.PILOTO_PEDIDOS_TENANT;
      if(pilotoIntegrado&&(!integracao3H2||env.PEDIDOS_CONTINGENCIA_INTEGRADA_RECONCILIACAO_ATIVA!=='1'||env.PEDIDOS_AVISOS_INDIVIDUAIS_ATIVOS!=='1'||!env.PILOTO_PEDIDOS_UID))throw new FalhaPedido(503,'Conciliação integrada ainda não liberada.','contingencia_3h2_off');
      const token=await googleToken(env);
      const abrir=()=>abrirTransacao(env.FIREBASE_PROJECT_ID,token,{...(env.FINANCEIRO_CONTINGENCIA_ATIVA==='1'&&entrada.estabelecimentoId===env.PILOTO_PEDIDOS_TENANT?{apoioFinanceiroEscopos:true}:{}),avisosIndividuais:integracao3H2&&env.PEDIDOS_AVISOS_INDIVIDUAIS_ATIVOS==='1',...((cem||pagar)&&cemIndexado?{cemIndexado:true}:{}),...(carAtivo&&carOperacao?{cemIndexado:true,carPilotoTenant:env.PILOTO_PEDIDOS_TENANT}:{}),...((cf||vg||diario||coreFinanceiro)?{cemIndexado:true,carPilotoTenant:env.PILOTO_PEDIDOS_TENANT,conciliacaoPilotoTenant:env.PILOTO_PEDIDOS_TENANT}:{}),...(vg?{visaoGeralPilotoTenant:env.PILOTO_PEDIDOS_TENANT}:{})});
      if(env.CAIXA_3H1_ATIVA==='1'&&entrada.estabelecimentoId===env.PILOTO_PEDIDOS_TENANT&&!caixa3H1&&!pagar&&!cem&&!configuracoes)throw new FalhaPedido(503,'Piloto em regularização de caixa.','caixa_3h1_em_andamento');
      if(transicao3CD){
        const retorno=await executarTransicao3CDComRetry(abrir,identidade,entrada,{uidResponsavel:env.PILOTO_PEDIDOS_UID,integracao3H2,pixDemo,deliveryAtivo:env.DELIVERY_ATIVO==='1',contingenciaIntegrada:integracao3H2&&env.PEDIDOS_CONTINGENCIA_INTEGRADA_RECONCILIACAO_ATIVA==='1'&&env.PEDIDOS_AVISOS_INDIVIDUAIS_ATIVOS==='1'});
        return responder(200,retorno);
      }
      if(coreFinanceiro)return responder(200,await operarCoreFinanceiro(abrir,identidade,entrada,{tenant:env.PILOTO_PEDIDOS_TENANT,dono:env.PILOTO_PEDIDOS_UID}));
      const opcoesDelivery={uidResponsavel:env.PILOTO_PEDIDOS_UID,configuracoesAtivas:env.CONFIGURACOES_ATIVAS==='1',fretePedidoAtivo:env.DELIVERY_FRETE_PEDIDO_ATIVO==='1'};
      if(delivery&&entrada.acao==='aceitar')return responder(200,await executarAceiteDeliveryComRetry(abrir,identidade,entrada,opcoesDelivery));
      tx=await abrir();
      if(env.FINANCEIRO_CONTINGENCIA_ATIVA==='1'&&entrada.estabelecimentoId===env.PILOTO_PEDIDOS_TENANT&&!diario&&!caixaCF&&!pilotoIntegrado&&!reconciliar&&!recuperar3B&&!configuracoes&&!delivery&&!impressao&&(vg||cf||car||cem||pagar||cadastros||financeiro||expediente||caixa3H1||rota===ROTA_CRIACAO_V2))await exigirRazaoRecuperado(tx,entrada.estabelecimentoId);
      if(configuracoes)return responder(200,await operarConfiguracoes(tx,identidade,entrada,{uidResponsavel:env.PILOTO_PEDIDOS_UID}));
      if(impressao)return responder(200,await consultarImpressaoPedido(tx,identidade,entrada,{uidResponsavel:env.PILOTO_PEDIDOS_UID,configuracoesAtivas:env.CONFIGURACOES_ATIVAS==='1'}));
      if(delivery)return responder(200,await operarDelivery(tx,identidade,entrada,opcoesDelivery));
      if(diario)return responder(200,await recuperarIntencaoFinanceira(tx,identidade,entrada,{uidResponsavel:env.PILOTO_PEDIDOS_UID}));
      if(vg){const retorno=await operarVisaoGeral(tx,identidade,entrada,{uidResponsavel:env.PILOTO_PEDIDOS_UID});const m=tx.metricasVisao();headers['X-Mobbi-Firestore-Docs']=String(m.documentos);headers['X-Mobbi-Firestore-Queries']=String(m.consultas);headers['X-Mobbi-Firestore-BatchGet']=String(m.batchGet);headers['Access-Control-Expose-Headers']='X-Mobbi-Firestore-Docs, X-Mobbi-Firestore-Queries, X-Mobbi-Firestore-BatchGet';return responder(200,retorno);}
      if(cf)return responder(200,await operarConciliacao(tx,identidade,entrada,{uidResponsavel:env.PILOTO_PEDIDOS_UID}));
      if(car)return responder(200,await operarCarManual(tx,identidade,entrada,{uidResponsavel:env.PILOTO_PEDIDOS_UID}));
      if(cem)return responder(200,await operarCem(tx,identidade,entrada,{uidResponsavel:env.PILOTO_PEDIDOS_UID}));
      if(pagar)return responder(200,await operarContasPagar(tx,identidade,entrada,{uidResponsavel:env.PILOTO_PEDIDOS_UID}));
      if(cadastros)return responder(200,await operarCadastros(tx,identidade,entrada,{uidResponsavel:env.PILOTO_PEDIDOS_UID}));
      if(financeiro)return responder(200,await operarRecebimentos(tx,identidade,entrada,{uidResponsavel:env.PILOTO_PEDIDOS_UID,pixDemo}));
      if(caixaCF){if(!pilotoIntegrado||env.CAIXA_FECHAMENTO_ATIVO!=='1')throw new FalhaPedido(403,'Recuperação do caixa fora do piloto.','piloto_negado');return responder(200,await reconciliarCaixaCF(tx,identidade,entrada,{piloto:env.PILOTO_PEDIDOS_TENANT}));}
      if(pilotoIntegrado)return responder(200,await reconciliarContingenciaIntegrada(tx,identidade,entrada,{piloto:env.PILOTO_PEDIDOS_TENANT,uidResponsavel:env.PILOTO_PEDIDOS_UID,registrarDivergencia:true}));
      if(expediente)return responder(200,await operarExpediente(tx,identidade,entrada,{uidResponsavel:env.PILOTO_PEDIDOS_UID}));
      if(caixa3H1)return responder(200,await abrirCaixa3H1(tx,identidade,entrada,{uidResponsavel:env.PILOTO_PEDIDOS_UID}));
      const opcoes={agora:new Date(),hash,uidResponsavel:env.PILOTO_PEDIDOS_UID,fretePedidoAtivo:integracao3H2&&env.DELIVERY_ATIVO==='1'&&env.CONFIGURACOES_ATIVAS==='1'&&env.DELIVERY_FRETE_PEDIDO_ATIVO==='1',financeiroAtivo:env.FINANCEIRO_RECEBIMENTOS_ATIVO==='1'&&env.CAIXA_FECHAMENTO_ATIVO==='1',pixDemo,numeracaoAtiva:env.NUMERACAO_CAIXA_ATIVA==='1',integracao3H2,contingenciaIntegrada:integracao3H2&&env.PEDIDOS_CONTINGENCIA_INTEGRADA_RECONCILIACAO_ATIVA==='1'&&env.PEDIDOS_AVISOS_INDIVIDUAIS_ATIVOS==='1',gerarId:async chave=>`p_${(await hash(chave)).slice(0,48)}`};
      // 3G: somente o piloto recebe o novo contrato de promoção. Os demais
      // estabelecimentos preservam a reconciliação V134. OFF não promove
      // novas pendências do piloto para uma fila que ainda não as opera.
      const piloto3G=reconciliar&&entrada.estabelecimentoId===env.PILOTO_PEDIDOS_TENANT;
      const opcoes3G={...opcoes,integracao3G:piloto3G&&env.PEDIDOS_CONTINGENCIA_3G_ATIVA==='1',bloquearPromocaoPiloto:piloto3G&&env.PEDIDOS_CONTINGENCIA_3G_ATIVA==='0',contadoresAtivos:piloto3G&&env.PEDIDOS_CONTADORES_3F_ATIVOS==='1'};
      const retorno=recuperar3B?await recuperarProjecoes3B(tx,identidade,entrada,opcoes):reconciliar?await reconciliarContingencia(tx,identidade,entrada,opcoes3G):rota===ROTA_CONCILIACAO?await conciliarPedidoV2(tx,identidade,entrada,opcoes):await criarPedidoAutorizadoV2(tx,identidade,entrada,opcoes);
      return responder(200,retorno);
    }catch(erro){
      return responder(erro instanceof FalhaPedido?erro.status:503,{erro:erro instanceof FalhaPedido?erro.message:'Operação não confirmada. Confira antes de tentar novamente.',
        codigo:erro instanceof FalhaPedido?erro.codigo:'erro_interno'});
    }finally{try{await tx?.fechar();}catch{/* resposta não depende de rollback, sem repetir gravação */}}
  };
}
const handler=criarManipuladorPedidos();
export default {fetch:handler};
