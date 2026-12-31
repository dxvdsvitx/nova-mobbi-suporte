import {canonFinanceiro} from './recebimento-direto-contrato.mjs';
import {leituraContingenciaLocal} from './contingencia-financeira-leitura.mjs';
/** Conciliação financeira — Conciliação manual — laboratório e piloto restrito.
 * O razão CEM e os planos CAR são somente leitura. A conferência não baixa
 * recebíveis, não cria movimentos, não confirma crédito bancário. */
import {FalhaPedido} from './operacao.mjs';
import {lerIndiceCem,baseIndice,lerMovimentosConciliacao} from './cem-indice.mjs';
import {avaliarPermissaoPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {permissoesDoVinculo,permissaoConcedida} from '../../../../apps/web/src/modules/usuarios/permissoes.model.mjs';
import {dataValida,janelaFinanceira} from '../../../../apps/web/src/modules/financeiro/periodo.model.mjs';
import {consultarConciliacao,resumirConciliacao} from '../../../../apps/web/src/modules/financeiro/conciliacao-financeira.model.mjs';
export const ROTA_CONCILIACAO_FINANCEIRA='/v2/financeiro/conciliacao';
export const ROTA_CONCILIACAO_LOCAL='/v2/financeiro/conciliacao-local';
const TENANT='tenant-cap-ficticio',id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x),obj=x=>x&&typeof x==='object'&&!Array.isArray(x),keys=(x,k)=>obj(x)&&Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a)),doc=(x,t)=>x?.esquema===1&&x.estabelecimentoId===t;
const exigir=(ok,m='Dados de conciliação inconsistentes.',status=409)=>{if(!ok)throw new FalhaPedido(status,m,'conciliacao');};
const int=(n,min=0,max=99999999999)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const hash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x)))),v=>v.toString(16).padStart(2,'0')).join('');
const tipos=['movimentacoes','repasses','historico'],estados=['','pendentes','recebidos','estornos'];
export function validarConciliacao(p,tenantPermitido=TENANT){
 const filtro=p?.filtros;
 const consulta=p?.acao==='listar'&&keys(p,['estabelecimentoId','acao','filtros','pagina'])&&keys(filtro,['aba','conta','inicio','fim','busca','estado'])&&tipos.includes(filtro.aba)&&estados.includes(filtro.estado)&&(!filtro.conta||id(filtro.conta))&&typeof filtro.conta==='string'&&[filtro.inicio,filtro.fim].every(d=>d===''||dataValida(d))&&(!filtro.inicio||!filtro.fim||filtro.inicio<=filtro.fim)&&typeof filtro.busca==='string'&&filtro.busca.length<=120&&int(p.pagina,0,10000);
 const escrita=p?.acao==='conferir'&&keys(p,['estabelecimentoId','acao','operacaoId','id','tipo','data','fonte','revisao','valor','motivo'])&&id(p.operacaoId)&&p.operacaoId.length<=80&&/^c_[a-f0-9]{64}$/.test(p.id)&&tipos.slice(0,2).includes(p.tipo)&&dataValida(p.data)&&/^[a-f0-9]{64}$/.test(p.fonte)&&int(p.revisao,0,1000000)&&int(p.valor)&&typeof p.motivo==='string'&&p.motivo.length<=500;
 exigir(id(p?.estabelecimentoId)&&(tenantPermitido===null||p.estabelecimentoId===tenantPermitido),'Estabelecimento fora do escopo autorizado.',403);exigir(consulta||escrita,'Solicitação inválida.',400);return p;
}
function projetarContas(d,t){exigir(!d||doc(d,t)&&d.secao==='contas'&&Array.isArray(d.registros)&&d.registros.length<=200);return (d?.registros??[]).map(c=>{exigir(id(c.id)&&typeof c.nome==='string'&&typeof c.tipoConta==='string'&&dataValida(c.dataReferencia)&&Number.isSafeInteger(c.saldoInicialCentavos));return {id:c.id,nome:c.nome,tipo:c.tipoConta,dataReferencia:c.dataReferencia,saldoInicialCentavos:c.saldoInicialCentavos,ativo:c.ativo};});}
async function registro(tipo,chave,fonte,r){return {id:'c_'+await hash([tipo,...chave]),tipo,...r,fonte:await hash(fonte),conferido:null,estado:'pendentes',revisao:0};}
const origens={manual:'Movimentação manual',pagar:'Contas a pagar',receber:'Contas a receber',transferencia:'Transferência',ajuste:'Ajuste',estorno:'Estorno'};
export async function projetarMovimentos(movimentos,contas){
 const rs=[];for(const m of movimentos)for(const e of m.entradas){const c=contas.find(x=>x.id===e.contaId);exigir(c&&int(Math.abs(e.centavos),1));const direcao=e.centavos>0?'entrada':'saida';rs.push(await registro('movimentacoes',[m.id,e.contaId],[m.id,e.contaId,e.centavos,m.data],{titulo:m.descricao,data:m.data,conta:c.nome,contaId:c.id,descricao:`${direcao==='entrada'?'Entrada':'Saída'} · ${origens[m.origem]??m.origem}`,previsto:Math.abs(e.centavos),direcao,bruto:null,taxaBp:null}));}return rs;
}
export async function projetarRepasses(docs,contas,t){
 const rs=[];for(const {id:pid,dados:d} of docs){exigir(doc(d,t)&&d.pedidoId===pid&&/^p_[a-f0-9]{48}$/.test(pid)&&Array.isArray(d.plano?.parcelas)&&d.plano.parcelas.length<=2);for(const [i,q] of d.plano.parcelas.entries()){
  if(q.metodo==='dinheiro'||!['aguardando','liquidada'].includes(q.estado))continue;
  exigir(['debito_presencial','credito_presencial','pix_online','pix_presencial'].includes(q.metodo)&&int(q.brutoCentavos,1)&&int(q.liquidoCentavos,1)&&q.liquidoCentavos<=q.brutoCentavos&&int(q.taxaCentavos)&&q.taxaCentavos===q.brutoCentavos-q.liquidoCentavos&&dataValida(q.previstaEm)&&(q.estado!=='liquidada'||int(q.valorLiquidadoCentavos,1,q.brutoCentavos)&&id(q.movimentoId)));const c=contas.find(x=>x.id===q.contaId);exigir(c,'Conta de repasse ausente.');
  // Taxa prevista total inclui eventual tarifa fixa; percentual efetivo do bruto, não inventar taxa contratual.
  const titulo=q.metodo==='debito_presencial'?'Débito presencial':q.metodo==='credito_presencial'?'Crédito presencial':q.metodo==='pix_presencial'?'Pix':'Pix online';
  rs.push(await registro('repasses',[pid,i],[pid,i,q.contaId,q.brutoCentavos,q.liquidoCentavos,q.previstaEm,q.estado,q.valorLiquidadoCentavos??null,q.movimentoId??null],{titulo,data:q.previstaEm,conta:c.nome,contaId:c.id,descricao:'Repasse de '+(q.metodo==='pix_online'?'Pix':'cartão')+' · Ref. '+pid.slice(-8).toUpperCase()+' / '+(i+1),previsto:q.liquidoCentavos,direcao:'entrada',bruto:q.brutoCentavos,taxaBp:null,referencia:pid,liquidacao:q.estado,valorLiquidado:q.valorLiquidadoCentavos??null}));
 }}return rs;
}
export function sobreporConferencia(r,d,t){if(!d)return r;exigir(doc(d,t)&&d.registro?.id===r.id&&int(d.revisao,1)&&d.registro.revisao===d.revisao);if(d.registro.fonte!==r.fonte)return {...r,revisao:d.revisao};return {...r,...d.registro,conta:r.conta,contaId:r.contaId};}
async function fontes(tx,t,aba,contas,hoje,cad,cap,cem,inicio='',fim=''){
 if(aba==='repasses'){const ds=await tx.listarConciliacaoLocal(t,'financeiroCarPedidos',1001);exigir(ds.length<=1000,'Limite de 1.000 planos de repasse do piloto atingido.',503);return projetarRepasses(ds,contas,t);}
 const indice=await lerIndiceCem(tx,t,cap,cem),base=baseIndice(contas,hoje,indice,cad?.revisao??0),de=inicio||indice.meses[0]&&indice.meses.slice().sort()[0]+'-01'||hoje,ate=fim&&fim<hoje?fim:hoje;if(de>ate)return [];return projetarMovimentos(await lerMovimentosConciliacao(tx,t,indice,base,de,ate),contas);
}
export async function operarConciliacao(tx,ident,p,{uidResponsavel,agora=new Date()}={}){
 const piloto=tx.conciliacaoPilotoTenant; p=validarConciliacao(p,piloto??TENANT);const t=p.estabelecimentoId,b=`estabelecimentos/${t}`;exigir(tx.cemIndexado===true&&(tx.carLaboratorio===true&&t===TENANT||piloto==='0MDFf7OZb2iDZSBPABP5'&&t===piloto),'Conciliação restrita ao laboratório ou piloto autorizado.',503);exigir(id(ident?.uid)&&typeof ident.email==='string'&&/^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(ident.email)&&ident.email===ident.email.toLowerCase(),'Acesso negado.',403);
 const cp=`${b}/financeiroConciliacaoControle/atual`;
 const [v,e,plano,c,infra,cad,cap,cem,controle]=await tx.ler([`acessosWeb/${ident.uid}`,b,`planosWeb/${t}`,`convitesWeb/${ident.email}`,'infraestrutura/pedidosContingencia',`${b}/financeiroCadastros/contas`,`${b}/financeiroPagarControle/atual`,`${b}/financeiroCemControle/atual`,cp]);
 const dono=ident.uid===uidResponsavel&&v?.gestaoWeb!==true&&v?.revogado!==true&&avaliarPermissaoPedido({autenticacao:ident,vinculo:v,estabelecimento:e,plano},t,'consultar').permitido;
 const col=v?.uid===ident.uid&&v?.email===ident.email&&v?.estabelecimentoId===t&&v?.revogado!==true&&e?.situacao==='ativo'&&['essencial','plus','pro'].includes(e.plano)&&plano?.estabelecimentoId===t&&plano?.plano===e.plano;
 const perms=permissoesDoVinculo(v,c),tem=a=>dono||col&&permissaoConcedida(perms,'financeiro.conciliacao.'+a);
 exigir(tem('consultar'),'Acesso negado.',403);const leituraContingencia=leituraContingenciaLocal(tx,infra,'conciliacao',p.acao);exigir(infra?.ativa===false||leituraContingencia,'Conciliação indisponível em contingência.',409);exigir(!controle||doc(controle,t)&&int(controle.revisao,1));
 const hoje=janelaFinanceira(plano.fusoHorario,agora).hoje,contas=projetarContas(cad,t);
 if(p.acao==='listar'){
  const f=p.filtros;let registros=[],historico=[];
  if(f.aba==='historico'){const ds=await tx.listarConciliacaoLocal(t,'financeiroConciliacaoAuditoria',2001);exigir(ds.length<=2000,'Histórico excede o limite de 2.000 conferências do piloto.',503);historico=ds.map(({id,dados:d})=>{exigir(d.operacaoId===id&&d.registro?.eventoId===id);return d.registro;});}
  else{const orig=await fontes(tx,t,f.aba,contas,hoje,cad,cap,cem,f.inicio,f.fim),ds=await tx.listarConciliacaoLocal(t,'financeiroConciliacaoRegistros',2001);exigir(ds.length<=2000,'Limite de conferências do piloto atingido.',503);const mapa=new Map(ds.map(d=>[d.id,d.dados]));registros=orig.map(r=>sobreporConferencia(r,mapa.get(r.id),t));}
  const escopo=consultarConciliacao({registros,historico},{...f,conta:'',estado:'',inicio:f.aba==='historico'?f.inicio:'',fim:f.aba==='historico'?f.fim:''}).filter(r=>(!f.conta||r.contaId===f.conta)&&(f.aba==='historico'||(!f.inicio||r.data>=f.inicio)&&(!f.fim||r.data<=f.fim))),resumo=resumirConciliacao(escopo),filtrados=escopo.filter(r=>!f.estado||r.estado===f.estado).sort((a,b)=>(f.aba==='historico'?b.dataConferencia:b.data).localeCompare(f.aba==='historico'?a.dataConferencia:a.data)||(b.eventoId??b.id).localeCompare(a.eventoId??a.id));const total=filtrados.length,pagina=Math.min(p.pagina,Math.max(0,Math.ceil(total/10)-1));
  return {linhas:filtrados.slice(pagina*10,pagina*10+10),total,pagina,resumo,contas:contas.map(({id,nome})=>({id,nome})),permissoes:{conferir:!leituraContingencia&&tem('conferir'),revisar:!leituraContingencia&&tem('revisar')},revisao:controle?.revisao??0};
 }
 const rp=`${b}/financeiroConciliacaoRegistros/${p.id}`,ap=`${b}/financeiroConciliacaoAuditoria/${p.operacaoId}`;
 const [anterior,aud]=await tx.ler([rp,ap]),intencao=JSON.stringify([p.id,p.tipo,p.data,p.fonte,p.revisao,p.valor,p.motivo]);
 if(aud){exigir(doc(aud,t)&&aud.atorUid===ident.uid&&(aud.intencao===intencao||aud.intencaoDireta&&canonFinanceiro(aud.intencaoDireta)===canonFinanceiro(p))&&tem(aud.acao),'Intenção em uso ou acesso revogado.',403);return {id:p.id,repetida:true,revisao:aud.registro.revisao};}
 const rs=await fontes(tx,t,p.tipo,contas,hoje,cad,cap,cem,p.data,p.data),r0=rs.find(x=>x.id===p.id);exigir(r0&&r0.fonte===p.fonte,'Origem alterada. Atualize a consulta.');const r=sobreporConferencia(r0,anterior,t),acao=r.estado==='estornos'?'revisar':'conferir';
 exigir(tem(acao),'Acesso negado.',403);exigir(r.revisao===p.revisao&&r.estado!=='recebidos','Conferência alterada ou já concluída. Atualize.');exigir(p.valor===r.previsto||p.motivo.trim(),'Informe uma observação para a divergência.',400);
 const registro={...r0,estado:p.valor===r.previsto?'recebidos':'estornos',conferido:p.valor,revisao:r.revisao+1,autor:typeof v.nome==='string'&&v.nome?v.nome:ident.email,motivo:p.motivo.trim(),dataConferencia:hoje,eventoId:p.operacaoId};
 const base={esquema:1,estabelecimentoId:t};await tx.gravarConciliacaoLocal(t,[{path:rp,dados:{...base,revisao:registro.revisao,operacaoId:p.operacaoId,registro}},{path:ap,dados:{...base,operacaoId:p.operacaoId,atorUid:ident.uid,acao,intencao,registro,anterior:anterior?.registro??null}},{path:cp,dados:{...base,revisao:(controle?.revisao??0)+1,ultimaOperacao:p.operacaoId}}]);return {id:p.id,repetida:false,revisao:registro.revisao};
}
