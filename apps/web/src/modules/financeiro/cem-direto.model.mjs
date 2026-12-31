import {montarCemDireto} from '../../../../../infra/cloudflare/pedidos/src/cem-direto-contrato.mjs';
import {canonFinanceiro} from '../../../../../infra/cloudflare/pedidos/src/recebimento-direto-contrato.mjs';
import {registrarMovimentacao,estornarMovimentacao} from './contas-movimentacoes.model.mjs';
import {dataValida} from './periodo.model.mjs';
const erro=()=>Error('Dados financeiros temporariamente indisponíveis. Atualize a consulta.');
const exigir=x=>{if(!x)throw erro();};
const mov=(id,tipo,origem,descricao,data,contaId,centavos,registradoPor,estornoDe=null)=>({id,tipo,origem,descricao,data,entradas:[{contaId,centavos}],registradoPor,estornoDe});
export function efeitoFinanceiroDireto(z,{hoje,condicoes=null,canonPedido=null,fontePedido=null,parcelaRepasse=null,config=null}={}){
 const {intent:d,shadow:s}=z,p=d.entrada;let m=null;
 if(d.modulo==='cap'&&['gerar','previsao','encerrar'].includes(p.acao)){/* sem efeito monetário */
 }else if(d.modulo==='cap'){
  const r=s.obrigacao.registro,rev=p.acao==='reverter',q=rev?r.pagamentos[s.indiceReversao]:['baixar','criar'].includes(p.acao)&&p.baixa?r.pagamentos.at(-1):null;
  if(q?.saida)m=mov('cap_'+p.operacaoId,rev?'estorno':'saida','pagar',(rev?'Reversão de pagamento · ':'Pagamento · ')+r.id,rev?hoje:q.data,q.conta,(rev?1:-1)*q.saida,'Contas a pagar',rev?'cap_'+q.id:null);
 }else if(d.modulo==='car'&&p.receitaId){
  const r=s.registro,rev=p.acao==='estornar';
  if(rev||p.acao==='receber'||p.acao==='criar'&&p.baixa)m=mov('cem_car_'+p.operacaoId,rev?'estorno':'entrada','receber',(rev?'Devolução · ':'Recebimento · ')+r.descricao,rev?r.estorno.data:r.baixa.data,r.baixa.contaId,(rev?-1:1)*r.totalCentavos,d.atorUid,rev?r.baixa.movimentoId:null);
 }else if(d.modulo==='car'){
  const rev=p.acao==='devolver-parcela';
  if(p.valorCentavos){exigir(parcelaRepasse?.contaId&&fontePedido?.numeroPedido);m=mov('cem_repasse_'+p.operacaoId,rev?'estorno':'entrada','receber',(rev?'Devolução bancária':'Repasse')+' · Pedido #'+fontePedido.numeroPedido,hoje,parcelaRepasse.contaId,(rev?-1:1)*p.valorCentavos,d.atorUid,rev?parcelaRepasse.movimentoId:null);}
 }else if(d.modulo==='pedido'){
  const rev=p.acao==='estornar',ps=s.pagamento.parcelas,q=ps.find(r=>r.metodo==='dinheiro');
  if(q){const conta=rev&&canonPedido?canonPedido.plano.parcelas.find(r=>r.metodo==='dinheiro')?.contaId:config?.contaDinheiroId;exigir(conta&&fontePedido?.numeroPedido);m=mov('cem_pedido_'+p.operacaoId,rev?'estorno':'entrada','receber',(rev?'Devolução':'Recebimento')+' · Pedido #'+fontePedido.numeroPedido,hoje,conta,(rev?-1:1)*q.valorCentavos,d.atorUid,rev?'cem_pedido_'+p.pedidoId+'_1':null);}
 }else if(d.modulo==='cem')m=z.movimento;
 else if(d.modulo==='cadastros'){/* alteração de apoio, não é movimento */}
 else throw erro();
 return {esquema:1,estabelecimentoId:d.estabelecimentoId,intencaoId:z.id,ordem:d.ordem,movimento:m,...(config?.historico===true?{anteriorId:d.anteriorId}:{})};
}
export function prepararCemDireto({tenant,uid,email,modo,head,entrada,contas,saldos,saldoHistorico,original,estornado,hoje,criadoEm}){
 exigir(modo.ativa===true&&dataValida(hoje));
 const p=structuredClone({...entrada,estabelecimentoId:tenant});
 if(p.acao==='registrar'){p.dados.descricao=p.dados.descricao.trim();p.dados.valor=p.dados.valor.trim();if(p.dados.tipo==='transferencia'&&p.dados.data!==hoje)exigir(Number.isSafeInteger(saldoHistorico));}
 else p.motivo=p.motivo.trim();
 const base={contas,hoje,sequencia:1,saldosAtuais:saldos,...(p.acao==='registrar'&&p.dados.tipo==='transferencia'&&p.dados.data!==hoje?{saldosNaData:{data:p.dados.data,valores:{[p.dados.contaId]:saldoHistorico}}}:{}),movimentos:original?[{...original,estornado:Boolean(estornado)}]:[]};
 const nova=p.acao==='registrar'?registrarMovimentacao(base,p.dados):estornarMovimentacao(base,p.movimentoId,p.motivo);
 const movimento={...nova.movimentos.at(-1),id:'cem_'+p.operacaoId,registradoPor:uid};
 const ordem=(head?.ordem??0)+1,anteriorId=head?.ultimoId??'',id='cem_'+p.operacaoId;
 exigir(!head||head.esquema===2&&Number.isSafeInteger(head.ordem)&&head.ordem>0);
 const intent=montarCemDireto(p,{uid,email,versao:modo.versao,ordem,anteriorId,criadoEm});
 return {id,intent,head:{esquema:2,ordem,ultimoId:id},movimento,resultado:{id:movimento.id,repetida:false}};
}
export function repetirCemDireto(d,entrada,uid,email,t){
 const p=structuredClone({...entrada,estabelecimentoId:t});if(p.acao==='registrar'){p.dados.descricao=p.dados.descricao.trim();p.dados.valor=p.dados.valor.trim();}else p.motivo=p.motivo.trim();
 exigir(d?.esquema===3&&d.modulo==='cem'&&d.atorUid===uid&&d.atorEmail===email&&d.estabelecimentoId===t&&canonFinanceiro(d.entrada)===canonFinanceiro(p));return {id:'cem_'+p.operacaoId,repetida:true};
}

export function deltaHistoricoCem(e,contaId,dia){
 const m=e?.movimento;if(!m||m.data>dia)return 0;
 const q=m.entradas.filter(x=>x.contaId===contaId);exigir(q.length<=1&&q.every(x=>Number.isSafeInteger(x.centavos)));return q[0]?.centavos??0;
}
