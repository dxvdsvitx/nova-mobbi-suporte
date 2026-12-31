/** Robô do piloto, somente dev:web. Nenhuma credencial é gravada ou logada.
 * 4 pedidos de teste, pagamento posterior, IDs persistidos ANTES de mutações.
 * Não fecha caixa, não cria usuário, não apaga nada. */
import {initializeApp,deleteApp} from 'firebase/app';
import {getAuth,initializeAuth,inMemoryPersistence,signInWithEmailAndPassword,signOut} from 'firebase/auth';
import {getFirestore,doc,collection,query,where,limit,getDocFromServer,getDocsFromServer,runTransaction,terminate} from 'firebase/firestore';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {contingenciaIntegradaSDK} from '../pedidos/contingencia-integrada.service';
import {deliveryContingenciaAtiva,deliveryContingenciaSDK} from './delivery-contingencia.service';
import {criarDeliveryContingenciaSDK} from './delivery-contingencia.firestore.mjs';
import {deliveryRequest} from './delivery.service';
import {identidadePedido} from '../pedidos/contingencia-web.model.mjs';
import {calcularLinhaAutorizada} from '../../../../../infra/cloudflare/pedidos/src/operacao.mjs';
const PROJETO='gestao-mobbi-v2',TENANT='0MDFf7OZb2iDZSBPABP5',DONO='dXdk0aTQopP3mq1HSq9L8D5Q8R23';
const KEY='mobbi:delivery-cf:teste-20261219',b='estabelecimentos/'+TENANT;
const exigir=(x,msg)=>{if(!x)throw Error(msg);};
let executando=false;
function gestor(){
 const app=getWebFirebaseApp(),u=getAuth(app).currentUser;
 exigir(import.meta.env.DEV&&['http://127.0.0.1:5173','http://localhost:5173'].includes(location.origin)&&app.options.projectId===PROJETO&&u?.uid===DONO&&deliveryContingenciaAtiva(TENANT),'Somente gestor do piloto no dev:web com flag coordenada.');
 return {app,u,db:getFirestore(app),sdk:contingenciaIntegradaSDK(TENANT,DONO),delivery:deliveryContingenciaSDK(TENANT,DONO)};
}
const salvar=p=>localStorage.setItem(KEY,JSON.stringify(p));
const plano=()=>{gestor();const p=JSON.parse(localStorage.getItem(KEY)||'null');exigir(p?.tenant===TENANT&&p?.gestor===DONO,'Nenhum manifesto deste teste. Não gere novos IDs.');return p;};
function baixar(p){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(p,null,2)],{type:'application/json'}));a.href=url;a.download=p.tag+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const ler=async(db,p)=>{const r=await getDocFromServer(doc(db,p));return r.exists()?r.data():null;};
async function motorista(app,n,abertos){
 const email=prompt('E-mail do entregador fictício ROBO CF '+n+' (já ativado em Usuários):')?.trim();
 exigir(email,'Teste cancelado.');
 let senha=prompt('Senha local do entregador fictício '+n+' (não será armazenada):');exigir(senha,'Teste cancelado.');
 const outro=initializeApp(app.options,'delivery-cf-'+crypto.randomUUID()),auth=initializeAuth(outro,{persistence:inMemoryPersistence}),db=getFirestore(outro);
 abertos.push({outro,auth,db});let u;
 try{u=(await signInWithEmailAndPassword(auth,email,senha)).user;}finally{senha=null;}
 exigir(u.uid!==DONO&&u.email,'Use colaborador fictício.');
 const identidade={uid:u.uid,email:u.email.toLowerCase()};
 const v=await ler(db,'acessosWeb/'+u.uid);exigir(v?.estabelecimentoId===TENANT&&v.papel==='colaborador'&&v.ativo===true&&String(v.nome||'').trim().toUpperCase()==='ROBO CF '+n,'Use o colaborador fictício ROBO CF '+n+'.');
 const sdk=criarDeliveryContingenciaSDK({db,doc,collection,query,where,limit,getDocFromServer,getDocsFromServer,runTransaction,identidade,tenant:TENANT,uidResponsavel:DONO,conferirSessao:()=>exigir(auth.currentUser?.uid===u.uid,'Sessão do entregador alterada.')});
 return {uid:u.uid,identidade,sdk};
}
async function rodar(){
 exigir(!executando&&!localStorage.getItem(KEY),'Já existe teste nesta origem. Use status() e preserve os IDs.');
 executando=true;const abertos=[];let p;
 try{
  const g=gestor(),pol=await g.sdk.politica();exigir(pol.ativa,'Ative Firebase only pelo Core antes do robô.');
  const caixa=await ler(g.db,b+'/caixaControle/atual');exigir(caixa?.situacao==='aberto','Abra um caixa autorizado antes de ativar a contingência.');
  const [sessao,resumo]=await Promise.all([ler(g.db,b+'/caixas/'+caixa.sessaoId),ler(g.db,b+'/pedidosResumo/contadores')]);
  exigir(sessao?.situacao==='aberto'&&Number.isSafeInteger(sessao.ultimoNumeroPedido)&&resumo?.totais&&resumo.totais.novo===0&&resumo.totais.confirmado===0&&Object.values(resumo.totais).every(x=>Number.isSafeInteger(x)&&x>=0)&&Object.values(resumo.totais).reduce((a,b)=>a+b,0)===sessao.ultimoNumeroPedido,'Há pedidos em operação ou o caixa está inconsistente. Nenhuma gravação feita.');
  const antes={ultimoNumeroPedido:sessao.ultimoNumeroPedido,ultimoPedidoId:sessao.ultimoPedidoId??null,revisaoResumo:resumo.revisao,totais:resumo.totais};

  const pend=await getDocsFromServer(query(collection(g.db,b,'pedidosContingencia'),where('estadoConciliacao','in',['pendente','divergente']),limit(16)));
  exigir(pend.empty,'Há pendências anteriores; não misture testes. Nenhuma gravação feita.');
  const ds=await g.delivery.executar({acao:'listar',visao:'entregas'},pol);exigir(ds.base.entregas.length===0,'Há corridas provisórias anteriores.');
  const fr=await g.delivery.executar({acao:'fretes'},pol);exigir(fr.enderecoOperacao,'Dados da loja indisponíveis.');
  const menu=await getDocsFromServer(query(collection(g.db,b,'cardapioItens'),limit(200)));
  let escolha;
  for(const d of menu.docs){
   const item=d.data();if(item.variacoes?.length)continue;
   const linha={itemId:d.id,quantidade:1,variacaoId:'',sabores:[],selecao:{}};
   let c;try{c=calcularLinhaAutorizada(item,linha,new Date());}catch{continue;}
   if(c.unitarioCentavos<1||c.unitarioCentavos>10000)continue;
   for(const bairro of fr.bairros.filter(x=>x.ativo)){
    const qtd=Math.max(1,Math.ceil(bairro.minimo/c.unitarioCentavos)),subtotal=qtd*c.unitarioCentavos;if(qtd>10||subtotal>10000)continue;
    const a={bairro:bairro.nome,cidade:fr.enderecoOperacao.cidade,uf:fr.enderecoOperacao.uf};
    let frete;try{frete=await g.delivery.executar({acao:'cotar',atendimento:a,subtotalCentavos:subtotal},pol);}catch{continue;}
    if(subtotal+frete.valorCentavos>15000)continue;
    escolha={linha:{...linha,quantidade:qtd},unitario:c.unitarioCentavos,subtotal,frete,a,cep:fr.enderecoOperacao.cep.replace(/\D/g,'')};break;
   }if(escolha)break;
  }
  exigir(escolha,'Nenhum item simples + bairro ativo elegível com total até R$150. Nenhuma gravação feita.');
  const m1=await motorista(g.app,1,abertos),m2=await motorista(g.app,2,abertos);exigir(m1.uid!==m2.uid,'Use dois entregadores distintos.');
  for(const m of [m1,m2]){
   const r=await m.sdk.executar({acao:'listar',visao:'corridas'},pol);
   exigir(['delivery.corridas.consultar','delivery.corridas.aceitar','delivery.corridas.agrupar','delivery.corridas.finalizar','delivery.corridas.ocorrencias'].every(a=>r.permissoes.includes(a))&&!r.permissoes.includes('delivery.entregas.cancelar'),'Permissões incorretas de Corridas.');
  }
  const tag='ROBO-CF-'+crypto.randomUUID().slice(0,8).toUpperCase(),pedidos=[];
  for(let i=1;i<=4;i++){
   const chave=crypto.randomUUID(),pid=await identidadePedido(TENANT,DONO,chave);
   const corpo={versaoContrato:2,estabelecimentoId:TENANT,chaveIdempotencia:chave,itens:[escolha.linha],conferencia:{totalEsperadoCentavos:escolha.subtotal+escolha.frete.valorCentavos,unitariosEsperadosCentavos:[escolha.unitario],frete:escolha.frete},atendimento:{tipo:'entrega',nomeCliente:tag+'-'+i,telefone:'00000000000',cep:escolha.cep,endereco:'TESTE FICTICIO NAO ENTREGAR',numero:String(i),bairro:escolha.a.bairro,cidade:escolha.a.cidade,uf:escolha.a.uf,complementoEndereco:'',observacoesCozinha:'TESTE NAO PRODUZIR '+tag,observacoesEntrega:'TESTE NAO ENTREGAR '+tag},pagamento:{momento:'depois'}};
   pedidos.push({pid,chave,total:corpo.conferencia.totalEsperadoCentavos,corpo,esperado:i===4?'cancelado':'entregue'});
  }
  exigir(confirm('Criar 4 pedidos FICTÍCIOS no caixa aberto, todos pagamento posterior, total previsto R$ '+(pedidos.reduce((s,x)=>s+x.total,0)/100).toFixed(2)+'? Nenhum pedido real deve estar em operação. Não produza nem entregue estes pedidos.'),'Operação cancelada.');
  p={tag,tenant:TENANT,gestor:DONO,caixa:caixa.sessaoId,versaoAtiva:pol.versao,antes,motoristas:[m1.uid,m2.uid],pedidos,passos:[],fase:'registrando'};salvar(p);baixar(p);
  const passo=(nome)=>{p.passos.push(nome);salvar(p);console.log('OK '+nome);};
  for(const x of pedidos){const r=await g.sdk.registrar(x.corpo,pol);exigir(r.pedidoId===x.pid&&r.provisorio===true&&r.caixaSessaoId===p.caixa,'Reserva não confirmada.');x.numero=r.numeroPedido;salvar(p);await g.sdk.operar({estabelecimentoId:TENANT,pedidoId:x.pid,acao:'aceitar',versao:1},pol);await g.sdk.operar({estabelecimentoId:TENANT,pedidoId:x.pid,acao:'finalizar',versao:2},pol);passo('Pedido '+x.numero+' criado e finalizado');}
  const [a,c,d,e]=pedidos.map(x=>x.pid),op=(m,acao,pedidoId,extra={})=>m.sdk.executar({acao,pedidoId,...extra},pol);
  const race=await Promise.allSettled([op(m1,'aceitar',a),op(m2,'aceitar',a)]);
  exigir(race.filter(x=>x.status==='fulfilled').length===1,'Aceite concorrente não confirmado (pare, não repita).');passo('Aceite concorrente: vencedor único');
  const vencedor=race[0].status==='fulfilled'?m1:m2;await op(vencedor,'ocorrencia',a,{motivo:'Outro',observacao:tag,retornar:true});passo('Devolução aos disponíveis');
  await op(m1,'aceitar',a);await op(m1,'aceitar',c);await m1.sdk.executar({acao:'agrupar',ids:[a,c]},pol);
  const minas=await m1.sdk.executar({acao:'listar',visao:'corridas'},pol),grupo=minas.base.entregas.find(x=>x.id===a)?.saida;
  exigir(grupo&&minas.base.entregas.find(x=>x.id===c)?.saida===grupo,'Agrupamento não confirmado.');passo('Agrupamento');
  await m1.sdk.executar({acao:'desagrupar',saida:grupo},pol);passo('Desagrupamento');
  await op(m2,'aceitar',d);
  const invis=await m1.sdk.executar({acao:'listar',visao:'corridas'},pol);exigir(!invis.base.entregas.some(x=>x.id===d),'Corrida de outro motorista vazou.');
  let negada=false;try{await op(m1,'entregar',d);}catch{negada=true;}exigir(negada,'Finalização de corrida alheia aceita.');passo('Isolamento entre motoristas');
  await op(m1,'entregar',a);await op(m1,'entregar',c);await op(m2,'entregar',d);await g.delivery.executar({acao:'cancelar',pedidoId:e,motivo:tag},pol);
  const fim=await g.delivery.executar({acao:'listar',visao:'entregas'},pol);
  for(const x of pedidos)exigir(fim.base.entregas.find(y=>y.id===x.pid)?.status===x.esperado,'Estado final provisório divergente.');
  passo('3 entregues, 1 cancelada; quatro pedidos aguardam conciliação');p.fase='registrada';salvar(p);baixar(p);
  console.log('ROBO DELIVERY FIREBASE ONLY OK. Retorne Cloudflare pelo Core, concilie os quatro pedidos e rode await mobbiDeliveryCF.conferir().',p.tag);
  return p.tag;
 }catch(e){if(p){p.fase='interrompida';p.erro=String(e?.message||e);salvar(p);baixar(p);}throw e;}
 finally{for(const x of abertos){await signOut(x.auth).catch(()=>{});await terminate(x.db).catch(()=>{});await deleteApp(x.outro).catch(()=>{});}executando=false;}
}
async function conferir(){
 const p=plano(),g=gestor(),pol=await g.sdk.politica();exigir(p.fase==='registrada'||p.fase==='conferida','Teste não concluiu. Envie manifesto, não repita.');
 exigir(!pol.ativa&&pol.versao===p.versaoAtiva+1,'Retorne ao modo padrão exatamente uma vez.');
 const d=await deliveryRequest(TENANT,DONO,{acao:'listar',visao:'entregas'}),resultado=[];
 for(const x of p.pedidos){
  const [of,prov]=await Promise.all([ler(g.db,b+'/pedidos/'+x.pid),ler(g.db,b+'/pedidosContingencia/'+x.pid)]),entregas=d.base.entregas.filter(y=>y.id===x.pid);
  exigir(of?.totalCentavos===x.total&&of.situacao==='finalizado'&&of.caixaSessaoId===p.caixa&&of.numeroPedido===x.numero&&of.pagamento?.situacao==='a_confirmar'&&prov?.estadoConciliacao==='conciliado'&&entregas.length===1&&entregas[0].status===x.esperado&&entregas[0].caixaId===p.caixa,'Conciliação divergente '+x.pid);
  resultado.push({pid:x.pid,numero:x.numero,status:entregas[0].status,totalCentavos:x.total});
 }
 p.fase='conferida';p.resultado=resultado;salvar(p);baixar(p);console.table(resultado);console.log('DELIVERY CONCILIADO 4/4 — envie o manifesto para limpeza por IDs.');return resultado;
}
export const robo=Object.freeze({rodar,conferir,status:()=>plano(),baixar:()=>baixar(plano())});
