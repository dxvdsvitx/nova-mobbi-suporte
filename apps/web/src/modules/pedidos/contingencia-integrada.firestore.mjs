/** SDK injetável: os mesmos métodos utilizados pela Web e pelo Emulator.
 * Sem polling, fallback de transporte, fila offline ou leitura privada pela cozinha. */
import {materializarApoioPedido} from './projecoes-apoio.model.mjs';
import {executarLoteContingenciaSDK} from './contingencia-lote-sdk.mjs';
import {prepararCriacaoIntegrada,prepararTransicaoIntegrada,lerProjecaoIntegrada} from './contingencia-operacional.model.mjs';
import {CAMINHO_PROJECAO,validarProjecao,identidadePedido,hashSolicitacao,comprovanteProvisorio,comprovanteOficial} from './contingencia-web.model.mjs';
import {CAMINHO_CONTADORES_3F} from './contadoresFila.model.mjs';
import {FalhaRegistro} from '../comanda/registroPedido.model.mjs';
export function criarContingenciaIntegradaSDK({db,doc,runTransaction,serverTimestamp,getDocFromServer,identidade,piloto,uidResponsavel,conferirSessao=()=>{},relogio=()=>new Date()}){
 const uid=identidade.uid,tenant=piloto,b=`estabelecimentos/${tenant}`,path=(c,id)=>`${b}/${c}/${id}`;
 const ref=p=>doc(db,p),ler=async p=>{const s=await getDocFromServer(ref(p));return s.exists()?s.data():null;};
 const txLer=tx=>{const cache=new Map();return p=>{if(!cache.has(p))cache.set(p,tx.get(ref(p)).then(s=>s.exists()?s.data():null));return cache.get(p);};};
 const politica=async()=>{conferirSessao();const p=validarProjecao(await ler(CAMINHO_PROJECAO));conferirSessao();return p;};
 const executar=planejar=>executarLoteContingenciaSDK({db,tenant,doc,runTransaction,serverTimestamp,conferirSessao,planejar});
 async function conferir(lerDoc,chave,hash){
  const id=await identidadePedido(tenant,uid,chave),d=await lerDoc(path('pedidosContingencia',id));
  if(!d)return null;
  if(d.estadoConciliacao==='conciliado'){
   const oficial=await lerDoc(path('pedidos',id));
   const c=await comprovanteProvisorio(d,tenant,uid,chave,id,hash),o=comprovanteOficial(oficial,tenant,uid,chave,id);
   if(o.resultado!=='registrada'||o.caixaSessaoId!==c.caixaSessaoId||o.numeroPedido!==c.numeroPedido||o.totalCentavos!==c.totalCentavos)throw new FalhaRegistro('Conciliação inconsistente. Preserve a tentativa.');
   return o;
  }
  if(!['pendente','divergente'].includes(d.estadoConciliacao))throw new FalhaRegistro('Registro inconsistente.');
  const c=await comprovanteProvisorio(d,tenant,uid,chave,id,hash);
  const [op,fin,aviso]=await Promise.all([path('pedidosOperacionais',id),path('pedidosOperacionaisValores',id),path('notificacoesNovosPedidos',`${id}-1`)].map(lerDoc));
  const o=lerProjecaoIntegrada(id,op,tenant,'operacional'),f=lerProjecaoIntegrada(id,fin,tenant,'financeira');
  if(!o||!f||o.estadoConciliacao!=='pendente'||f.estadoConciliacao!=='pendente'||o.situacao!==f.situacao||o.versao!==f.versao||o.numeroPedido!==c.numeroPedido||f.numeroPedido!==c.numeroPedido||o.caixaSessaoId!==c.caixaSessaoId||f.caixaSessaoId!==c.caixaSessaoId||f.estimativa?.totalPrevistoCentavos!==c.totalCentavos||aviso?.pedidoId!==id||aviso?.versao!==1||aviso?.cicloVida?.caixaSessaoId!==c.caixaSessaoId)throw new FalhaRegistro('Registro provisório inconsistente. Preserve a tentativa.');
  return {resultado:'registrada',...c,situacao:o.situacao};
 }
 return {politica,async registrar(corpo,esperada){
  if(uid!==uidResponsavel||corpo.estabelecimentoId!==tenant)throw new FalhaRegistro('Registro não autorizado.',true);
  const hash=await hashSolicitacao(corpo),chave=corpo.chaveIdempotencia;
  const l=await executar(async tx=>{
   const lerDoc=txLer(tx),p=validarProjecao(await lerDoc(CAMINHO_PROJECAO));
   if(!p.ativa||p.versao!==esperada.versao)throw new FalhaRegistro('Política alterada. Preserve a tentativa.');
   const anterior=await conferir(lerDoc,chave,hash);
   if(anterior)return {tipo:'conferir_existente',escritas:[],comprovante:anterior};
   // A Rules exige vínculo ativo e plano consistente; nunca ler cadastro administrativo.
   const plano=await lerDoc(`planosWeb/${tenant}`);
   if(plano?.estabelecimentoId!==tenant)throw new FalhaRegistro('Plano indisponível.');
   const leitor={ler:ps=>Promise.all(ps.map(p=>p===b?{situacao:'ativo',plano:plano.plano}:lerDoc(p)))};
   return prepararCriacaoIntegrada(leitor,{corpo,identidade,piloto,politicaEsperada:esperada,agora:relogio()});
  });
  conferirSessao();
  if(l.comprovante){const {resultado,...c}=l.comprovante;await materializarApoioPedido({db,doc,runTransaction,tenant,id:c.pedidoId,esperada,identidade,conferirSessao}).catch(()=>undefined);return {...c,repetido:true};}
  if(l.tipo!=='lote_simulado')throw new FalhaRegistro('Registro não confirmado.');
  // Pedido já confirmado: falha do espelho não autoriza repetir o registro.
  await materializarApoioPedido({db,doc,runTransaction,tenant,id:l.pedidoId,esperada,identidade,conferirSessao}).catch(()=>undefined);
  return {pedidoId:l.pedidoId,situacao:'novo',totalCentavos:corpo.conferencia.totalEsperadoCentavos,numeroPedido:l.numeroPedido,caixaSessaoId:l.caixaSessaoId,provisorio:true,repetido:false};
 },async consultar(chave,hash){conferirSessao();const r=await conferir(ler,chave,hash);conferirSessao();return r;},async operar(entrada,esperada){
  if(entrada.estabelecimentoId!==tenant)throw Error('Estabelecimento não autorizado.');
  const l=await executar(async tx=>{
   const lerDoc=txLer(tx),[p,v,resumo,operacional]=await Promise.all([CAMINHO_PROJECAO,`acessosWeb/${uid}`,`${b}/${CAMINHO_CONTADORES_3F}`,path('pedidosOperacionais',entrada.pedidoId)].map(lerDoc));
   const pol=validarProjecao(p);if(!pol.ativa||pol.versao!==esperada.versao)throw Error('Política alterada. Confira a fila.');
   const convite=v?.papel==='colaborador'?await lerDoc(`convitesWeb/${identidade.email}`):null;
   const preparo=operacional?.esquemaProjecao===1&&operacional.atendimento?.tipo==='entrega'&&['finalizar','cancelar'].includes(entrada.acao)?await lerDoc(path('deliveryPreparos',entrada.pedidoId)):null;
   return prepararTransicaoIntegrada({entrada,identidade,vinculo:v,convite,piloto,uidResponsavel,politica:pol,resumo,operacional,preparo,agora:relogio()});
  });conferirSessao();return l;
 }};
}
