/** 3H.1: abertura pontual do piloto e regularização dos quatro legados.
 * Não cria pedidos, não liquida pagamentos, não fecha caixa. */
import {FalhaPedido} from './operacao.mjs';
import {avaliarPermissaoPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {REFERENCIAS_3B,projetarPedido3B} from '../../../../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
import {planejarAberturaCaixa,validarSessaoCaixa} from '../../../../apps/web/src/modules/caixa/caixa.model.mjs';
import {materializarAviso,COLECAO_AVISOS} from '../../../../apps/web/src/modules/notificacoes/persistencia.model.mjs';
import {CAMINHO_CONTADORES_3F,normalizarContadores3F} from '../../../../apps/web/src/modules/pedidos/contadoresFila.model.mjs';
export const ROTA_CAIXA_3H1='/v2/caixa/abrir-3h1';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const PID=/^p_[a-f0-9]{48}$/;
const falha=()=>new FalhaPedido(409,'A regularização não foi concluída. Confira caixa, pedidos e conciliação.','caixa_3h1_divergente');
const canon=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?`[${v.map(canon).join(',')}]`:`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
const igual=(a,b)=>canon(a)===canon(b);
const carimbo=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const sdk=(d,campos)=>d&&({...d,...Object.fromEntries(campos.map(k=>[k,d[k]===null?null:carimbo(d[k])?{toMillis:()=>Date.parse(d[k])}:undefined]))});
const sem=(d,ks)=>Object.fromEntries(Object.entries(d).filter(([k])=>!ks.includes(k)));
export function validarAbertura3H1(d){
 if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).length!==3||typeof d.estabelecimentoId!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(d.estabelecimentoId)||!UUID.test(d.sessaoId??'')||!Number.isInteger(d.versaoEsperada)||d.versaoEsperada<0||d.versaoEsperada>=2147483646)throw new FalhaPedido(400,'Tentativa de caixa inválida.','entrada_caixa_3h1');
 return d;
}
export async function abrirCaixa3H1(tx,identidade,entrada,{uidResponsavel}){
 const {estabelecimentoId:t,sessaoId:sid,versaoEsperada}=validarAbertura3H1(entrada),b=`estabelecimentos/${t}`,cp=`${b}/caixaControle/atual`,sp=`${b}/caixas/${sid}`,rp=`${b}/${CAMINHO_CONTADORES_3F}`;
 const [v,e,plano,infra,c,s,resumo]=await tx.ler([`acessosWeb/${identidade.uid}`,b,`planosWeb/${t}`,'infraestrutura/pedidosContingencia',cp,sp,rp]);
 if(identidade.uid!==uidResponsavel||v?.gestaoWeb===true||v?.revogado===true||!avaliarPermissaoPedido({autenticacao:identidade,vinculo:v,estabelecimento:e,plano},t,'consultar').permitido)throw new FalhaPedido(403,'Abertura não autorizada.','nao_autorizado');
 if(infra?.ativa!==false)throw falha();
 let abertura;
 try{abertura=planejarAberturaCaixa({tenant:t,uid:identidade.uid,tentativa:{sessaoId:sid,versaoEsperada},controle:sdk(c,['atualizadoEm']),sessao:sdk(s,['abertoEm','fechadoEm']),agora:null});}catch{throw falha();}
 if(abertura.repetido){if(c?.sessaoId!==sid||c.situacao!=='aberto'||s?.ultimoNumeroPedido!==4)throw falha();}
 else if(c){const [anterior]=await tx.ler([`${b}/caixas/${c.sessaoId}`]);try{validarSessaoCaixa(sdk(anterior,['abertoEm','fechadoEm']),t,c.sessaoId);}catch{throw falha();}if(anterior.situacao!=='fechado'||anterior.versaoAbertura+1!==c.versao||anterior.ultimoNumeroPedido!==0)throw falha();}
 const ids=await tx.listarIdsRegularizacao3H1(t,'pedidos');
 if(ids.length!==4||ids.some(id=>!PID.test(id)||!Object.hasOwn(REFERENCIAS_3B,id.slice(-8).toUpperCase()))||new Set(ids.map(id=>id.slice(-8))).size!==4)throw falha();
 for(const col of ['pedidosOperacionais','pedidosOperacionaisValores'])if(!igual([...ids].sort(),(await tx.listarIdsRegularizacao3H1(t,col)).sort()))throw falha();
 const provis=await tx.listarIdsRegularizacao3H1(t,'pedidosContingencia');if(provis.some(id=>!ids.includes(id)))throw falha();
 const registros=[];
 for(const id of ids){const p=`${b}/pedidos/${id}`,ref=id.slice(-8).toUpperCase();
  const [d,reserva,provisorio,op,fin,audit,event,notice]=await tx.ler([p,`${b}/reservasPedidos/${id}`,`${b}/pedidosContingencia/${id}`,`${b}/pedidosOperacionais/${id}`,`${b}/pedidosOperacionaisValores/${id}`,`${p}/eventos/regularizacao-caixa-3h1`,`${p}/eventos/operacao-3`,`${b}/${COLECAO_AVISOS}/${id}-3`]);
  const situacao=ref==='8FB51512'?'cancelado':'finalizado';
  if(!d||d.situacao!==situacao||d.versao!==3||d.totalCentavos!==REFERENCIAS_3B[ref]||d.pagamento?.situacao!=='a_confirmar'||!carimbo(d.criadoEm)||!carimbo(d.atualizadoEm)||!reserva||reserva.atorUid!==d.criadoPorUid||(d.origemRegistro==='contingencia'?(reserva.rota!=='contingencia'||provisorio?.conciliacao?.situacao!=='conciliado'||provisorio.estabelecimentoId!==t||provisorio.criadoPorUid!==d.criadoPorUid||provisorio.conciliacao.hashIntencao!==d.hashIntencao):(reserva.rota!=='normal'||provisorio!==null))||event?.tipo!=='operacao'||event.versao!==3||event.proxima!==situacao||event.anterior!=='confirmado'||event.acao!==(situacao==='finalizado'?'finalizar':'cancelar')||event.criadoEm!==d.atualizadoEm)throw falha();
  let proj;try{proj=projetarPedido3B(t,id,d);}catch{throw falha();}
  if(!igual(op,proj.operacional)||!igual(fin,proj.valores))throw falha();
  if(!abertura.repetido&&(Object.hasOwn(d,'caixaSessaoId')||Object.hasOwn(d,'numeroPedido')||audit!==null))throw falha();
  if(notice){let esperado;try{esperado=materializarAviso(id,proj.valores,event).dados;}catch{throw falha();}if(!igual(sem(notice,['criadoEm']),esperado)||notice.criadoEm!==event.criadoEm)throw falha();}
  registros.push({id,ref,d,audit,notice});
 }
 // Ordem original de criação (milissegundo, desempate pelo ID). Nenhum horário é modificado.
 registros.sort((a,b)=>Date.parse(a.d.criadoEm)-Date.parse(b.d.criadoEm)||a.id.localeCompare(b.id));
 const pedidos=registros.map((r,i)=>({id:r.id,referencia:r.ref,numeroPedido:i+1,situacao:r.d.situacao}));
 const totais={novo:0,confirmado:0,finalizado:3,cancelado:1};
 const normal=normalizarContadores3F(t,resumo);if(resumo!==null&&(!normal||!igual(normal.totais,totais)))throw falha();
 const novoResumo=normal??{estabelecimentoId:t,esquema:1,escopo:'piloto-3cd',revisao:0,totais};
 const patches=registros.map((r,i)=>{const vinculo={caixaSessaoId:sid,numeroPedido:i+1},auditoria={tipo:'regularizacao-caixa',atorUid:identidade.uid,...vinculo,versaoPedido:r.d.versao};
  if(abertura.repetido&&(r.d.caixaSessaoId!==sid||r.d.numeroPedido!==i+1||!r.audit||!igual(sem(r.audit,['criadoEm']),auditoria)||!carimbo(r.audit.criadoEm)))throw falha();
  return {id:r.id,vinculo,auditoria,aviso:r.notice!==null,versao:r.d.versao};});
 if(abertura.repetido){if(!normal||s.ultimoPedidoId!==registros.at(-1).id)throw falha();}
 else await tx.abrirCaixa3H1Atomico(t,{controle:abertura.controle,sessao:{...abertura.sessao,ultimoNumeroPedido:4,ultimoPedidoId:registros.at(-1).id},controleExiste:c!==null,patches,resumo:novoResumo,resumoExiste:resumo!==null});
 return {sessaoId:sid,situacao:'aberto',versao:versaoEsperada+1,repetido:abertura.repetido,pedidos};
}
