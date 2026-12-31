/** Recebimento na sequência financeira, validado na data original.
 * Nunca assume que a confirmação de cartão é crédito bancário. */
import {FalhaPedido,calcularLinhaAutorizada} from './operacao.mjs';
import {validarRecebimentos,autorizarRecebimentos} from './recebimentos.mjs';
import {planejarRecebimento,acumularMovimentoCaixa} from '../../../../apps/web/src/modules/financeiro/recebimentos.model.mjs';
import {validarEstruturaPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {dataPedidoMs} from '../../../../apps/web/src/modules/pedidos/pedidosFila.model.mjs';
import {projetarPedido3B} from '../../../../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
import {validarSolicitacaoCriacaoV2,intencaoCanonicaV2,conferirPrecosCriacaoV2,projetarIntencaoPagamentoV2} from './contrato-criacao-v2.mjs';
import {hashRegistro} from '../../../../apps/web/src/modules/comanda/registroPedido.model.mjs';
import {reservaPromovidaValida} from './reserva-promovida.mjs';
import {itemNaData} from './cardapio-historico.mjs';
import {cotarFretePedido} from './delivery.mjs';
import {conferirConteudoProvisorio} from './promocao-integrada.mjs';
const canon=x=>Array.isArray(x)?'['+x.map(canon).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const exigir=(x,m='Não foi possível confirmar o pagamento. Consulte o pedido novamente.')=>{if(!x)throw new FalhaPedido(409,m,'financeiro_conflito');};
export function validarRecebimentoContingencia(p){
 const {operacaoId,caixaContextoId,caixaMovimentoId,...entrada}=p;
 validarRecebimentos(entrada);
 exigir(operacaoId===p.pedidoId+'_'+(p.revisaoFinanceira+1)&&id(caixaContextoId)&&(caixaMovimentoId===null||caixaMovimentoId===caixaContextoId));
 return p;
}
export async function projetarPedidoProvisorioFinanceiro(tx,t,idPedido,d,reserva){
 const b=`estabelecimentos/${t}/`,ms=dataPedidoMs(d?.criadoEm);
 exigir(d?.tipoRegistro==='contingencia_provisoria'&&d.estadoConciliacao==='pendente'&&d.estabelecimentoId===t&&reserva?.rota==='contingencia'&&reserva.atorUid===d.criadoPorUid&&Number.isFinite(ms));
 const p=validarSolicitacaoCriacaoV2(d.solicitacao),ids=[...new Set(p.itens.map(i=>i.itemId))],atuais=await tx.ler(ids.map(x=>b+'cardapioItens/'+x)),catalogo=new Map();
 for(const [i,x] of ids.entries())catalogo.set(x,await itemNaData(tx,t,x,atuais[i],d.criadoEm));
 const itens=p.itens.map(i=>calcularLinhaAutorizada(catalogo.get(i.itemId),i,new Date(ms)));
 let frete;
 if(p.atendimento.tipo==='entrega'){
  const f=p.conferencia.frete;exigir(f&&Number.isSafeInteger(f.revisao));
  const [hist]=await tx.ler([b+'deliveryFretesHistorico/'+f.revisao]);
  if(hist)exigir(dataPedidoMs(hist.encerradoEm)>=ms&&(hist.tabela?.revisao??0)===f.revisao);
  frete=await cotarFretePedido(tx,t,p.atendimento,itens.reduce((s,x)=>s+x.subtotalCentavos,0),{fonte:hist??undefined,avulso:f.tipo==='avulso'?{valorCentavos:f.valorCentavos,tempoMin:f.tempoMin,tempoMax:f.tempoMax}:undefined,autorUid:d.criadoPorUid});
 }
 const [o,f]=await tx.ler([b+'pedidosOperacionais/'+idPedido,b+'pedidosOperacionaisValores/'+idPedido]);exigir(o&&f&&o.situacao===f.situacao&&o.versao===f.versao&&o.caixaSessaoId===d.caixaSessaoId&&o.numeroPedido===d.numeroPedido);
 const inicial=x=>({...x,situacao:'novo',versao:1,atualizadoEm:d.criadoEm});
 const certo=await conferirConteudoProvisorio({tenant:t,pedidoId:idPedido,provisorio:d,operacional:inicial(o),financeira:inicial(f),catalogo,freteAutorizado:frete});exigir(certo.situacao==='conteudo_conferido','Valor do pedido indisponível para confirmação.');
 const totalCentavos=conferirPrecosCriacaoV2(p,itens,frete),pagamento=projetarIntencaoPagamentoV2(p,totalCentavos);
 const base={esquema:1,versaoContrato:2,estabelecimentoId:t,situacao:o.situacao,versao:o.versao,origem:'atendimento',moeda:'BRL',criadoPorUid:d.criadoPorUid,chaveIdempotencia:p.chaveIdempotencia,hashIntencao:await hashRegistro(intencaoCanonicaV2(p)),totalCentavos,atendimento:p.atendimento,pagamento,itens,...(frete?{frete}:{}),origemRegistro:'contingencia',numeroPedido:d.numeroPedido,caixaSessaoId:d.caixaSessaoId,criadoEm:d.criadoEm,atualizadoEm:o.atualizadoEm};
 if(o.situacao==='cancelado'){const [cancel]=await tx.ler([b+'pedidosContingencia/'+idPedido+'/eventos/operacao-'+o.versao]);exigir(cancel?.acao==='cancelar');base.motivoCancelamento=cancel.motivo;base.comentarioCancelamento=cancel.comentario;}
 exigir(validarEstruturaPedido(base).length===0);
 return base;
}
export async function operarRecebimentoContingencia(tx,ident,p,{uidResponsavel,agora,admissaoDireta=false}){
 validarRecebimentoContingencia(p);const t=p.estabelecimentoId,b=`estabelecimentos/${t}/`,pid=p.pedidoId,path=b+'pedidos/'+pid;
 const [e,plano,infra,original,reserva,prov]=await tx.ler([b.slice(0,-1),`planosWeb/${t}`,'infraestrutura/pedidosContingencia',path,b+'reservasPedidos/'+pid,b+'pedidosContingencia/'+pid]);
 // O esquema tipado 3 só chega a este caminho depois da conferência
 // do registro imutável admitido pelas Rules. Revogar a sessão impede
 // novos pagamentos; não cancela o que já foi legitimamente recebido.
 if(!admissaoDireta){const [v,c]=await tx.ler([`acessosWeb/${ident.uid}`,`convitesWeb/${ident.email}`]);autorizarRecebimentos(ident,p,{v,e,plano,c,uidResponsavel});}
 exigir(infra?.ativa===false&&e?.situacao==='ativo'&&plano?.estabelecimentoId===t&&plano.plano===e.plano);
 let d=original;
 if(!d){exigir(typeof tx.simularPedidoFinanceiro==='function','Pedido ainda não conferido.');d=await projetarPedidoProvisorioFinanceiro(tx,t,pid,prov,reserva);tx.simularPedidoFinanceiro(t,pid,d);[d]=await tx.ler([path]);}
 const virtual=tx.pedidoFinanceiroVirtual?.(pid)===true;
 exigir(d?.estabelecimentoId===t&&validarEstruturaPedido(d).length===0&&reserva?.atorUid===d.criadoPorUid&&Number.isFinite(+agora));
 if(d.origemRegistro==='contingencia'){if(!virtual)exigir(await reservaPromovidaValida(t,pid,d,reserva,prov));}else exigir(reserva.rota==='normal'&&prov===null);
 exigir(d.versao>=p.versao&&Number.isFinite(dataPedidoMs(d.criadoEm))&&dataPedidoMs(d.criadoEm)<=+agora);
 const raizEventos=virtual?b+'pedidosContingencia/'+pid+'/eventos/':path+'/eventos/';
 let situacao='novo';
 if(p.versao>1){const [ev]=await tx.ler([raizEventos+'operacao-'+p.versao]);exigir(ev?.versao===p.versao&&Number.isFinite(dataPedidoMs(ev.criadoEm))&&dataPedidoMs(ev.criadoEm)<=+agora);situacao=ev.proxima;}
 if(d.versao>p.versao){const [prox]=await tx.ler([raizEventos+'operacao-'+(p.versao+1)]);exigir(prox?.versao===p.versao+1&&Number.isFinite(dataPedidoMs(prox.criadoEm))&&dataPedidoMs(prox.criadoEm)>=+agora);}else exigir(situacao===d.situacao);
 const [fin,eventoExistente,origem]=await tx.ler([b+'pedidosOperacionaisValores/'+pid,path+'/eventos/financeiro-'+(p.revisaoFinanceira+1),b+'caixas/'+d.caixaSessaoId]);const contexto=p.caixaContextoId===d.caixaSessaoId?origem:(await tx.ler([b+'caixas/'+p.caixaContextoId]))[0];
 exigir(fin&&eventoExistente===null&&origem?.estabelecimentoId===t&&origem.sessaoId===d.caixaSessaoId&&origem.ultimoNumeroPedido>=d.numeroPedido&&contexto?.estabelecimentoId===t&&contexto.sessaoId===p.caixaContextoId&&Number.isFinite(dataPedidoMs(contexto.abertoEm))&&dataPedidoMs(contexto.abertoEm)<=+agora);
 exigir(canon(fin.pagamento)===canon(projetarPedido3B(t,pid,d).valores.pagamento));
 const fechadoNaData=s=>s?.situacao==='fechado'&&Number.isFinite(dataPedidoMs(s.fechadoEm))&&dataPedidoMs(s.fechadoEm)<=+agora;
 exigir(p.caixaMovimentoId===null?fechadoNaData(contexto):!fechadoNaData(contexto));
 if(p.acao==='receber')exigir(p.origem==='pedidos'?p.caixaMovimentoId===d.caixaSessaoId&&!fechadoNaData(origem):fechadoNaData(origem),'Recebimento fora do caixa original.');
 let pagamento;try{pagamento=planejarRecebimento({...d,situacao,versao:p.versao},p);}catch(e){exigir(false,e.message);}
 const intencao=p.acao==='receber'?{parcelas:p.parcelas}:{motivo:p.motivo.trim()};
 const evento={tipo:'financeiro',acao:p.acao,...(pagamento.origemConfirmacao?{origemConfirmacao:pagamento.origemConfirmacao}:{}),atorUid:ident.uid,versaoPedido:p.versao,revisaoFinanceira:pagamento.revisaoFinanceira,intencao,estabelecimentoId:t,pedidoId:pid,numeroPedido:d.numeroPedido,caixaOrigemId:d.caixaSessaoId,caixaMovimentoId:p.caixaMovimentoId,totalCentavos:d.totalCentavos,parcelas:pagamento.parcelas,anterior:d.pagamento.situacao,proxima:pagamento.situacao,pagamentoAnterior:d.pagamento};
 let movimento=null;
 if(p.caixaMovimentoId){const [m,h]=await tx.ler([b+'financeiroCaixas/'+p.caixaMovimentoId,b+'caixaFechamentos/'+p.caixaMovimentoId]);exigir(!h||h.estadoConciliacao==='pendente','Caixa financeiro já encerrado.');movimento={dados:acumularMovimentoCaixa(t,p.caixaMovimentoId,m,evento),existe:m!==null};}
 await tx.gravarRecebimentoHistorico(t,pid,pagamento,projetarPedido3B(t,pid,{...d,pagamento}).valores.pagamento,evento,movimento);
 return {id:pid,repetida:false,revisaoFinanceira:pagamento.revisaoFinanceira};
}
