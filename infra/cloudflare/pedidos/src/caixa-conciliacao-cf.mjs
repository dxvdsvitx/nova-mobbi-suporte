import {dataPedidoMs} from '../../../../apps/web/src/modules/pedidos/pedidosFila.model.mjs';
import {FalhaPedido} from './operacao.mjs';
import {marcadorCaixaCF} from '../../../../apps/web/src/modules/caixa/caixa-fechamento-cf.model.mjs';
import {normalizarMovimentoCaixa} from '../../../../apps/web/src/modules/financeiro/recebimentos.model.mjs';
import {resumirExpediente,LIMITE_CONFERENCIA_CAIXA} from './caixa-fechamento.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export function validarReconciliacaoCaixaCF(v){
 if(!v||Object.keys(v).sort().join(',')!=='caixaSessaoId,estabelecimentoId'||typeof v.estabelecimentoId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(v.estabelecimentoId)||typeof v.caixaSessaoId!=='string'||!UUID.test(v.caixaSessaoId))throw new FalhaPedido(400,'Identificação do caixa inválida.','caixa_entrada');
 return v;
}
export async function reconciliarCaixaCF(tx,admin,entrada,{piloto}){
 const {estabelecimentoId:t,caixaSessaoId:sid}=validarReconciliacaoCaixaCF(entrada);
 if(t!==piloto)throw new FalhaPedido(403,'Caixa fora do piloto.','nao_autorizado');
 const b='estabelecimentos/'+t;
 const [a,politica,c,s,h,m]=await tx.ler(['coreAdmins/'+admin.uid,'infraestrutura/pedidosContingencia',b+'/caixaControle/atual',b+'/caixas/'+sid,b+'/caixaFechamentos/'+sid,b+'/financeiroCaixas/'+sid]);
 if(a?.role!=='admin'||a.ativo!==true)throw new FalhaPedido(403,'Administrador não autorizado.','nao_autorizado');
 if(politica?.ativa!==false||!Number.isSafeInteger(politica.versao))throw new FalhaPedido(409,'Retorne ao modo padrão.','contingencia_ativa');
 const retorno=(situacao,codigo,repetido=false)=>({sessaoId:sid,situacao,codigo,repetido});
 if(h?.estadoConciliacao==='conciliado'&&s?.situacao==='fechado'&&h.estabelecimentoId===t&&h.sessaoId===sid&&h.versaoAbertura===s.versaoAbertura&&h.totalPedidos===s.ultimoNumeroPedido&&h.fechadoEm===s.fechadoEm&&h.fechadoPorUid===s.fechadoPorUid)return retorno('conciliado','ok',true);
 const r=marcadorCaixaCF(t,s,h);
 if(!r||h.versaoPolitica>=politica.versao||!Number.isSafeInteger(c?.versao)||c.versao<s.versaoAbertura+1||c.versao===s.versaoAbertura+1&&(c.situacao!=='fechado'||c.sessaoId!==sid))return retorno('bloqueado','caixa_inconsistente');
 // Somente documentos oficiais; divergências ou pedidos não promovidos mantêm a marca pendente.
 const [head,cp]=await tx.ler([b+'/financeiroContingenciaControle/atual',b+'/financeiroContingenciaControle/aplicado']);
 if(head&&(cp?.esquema!==2||head.esquema!==2||cp.ordem!==head.ordem||cp.ultimoId!==head.ultimoId)||!head&&cp)return retorno('bloqueado','financeiro_pendente');
 const pedidos=await tx.listarPedidosExpediente(t,sid,LIMITE_CONFERENCIA_CAIXA+1);
 let dados;try{
  const fim=dataPedidoMs(h.fechadoEm),historicos=[];
  for(const {id,dados:p} of pedidos){
   let pagamento=p.pagamento,situacao=p.situacao;
   if(situacao==='cancelado'&&dataPedidoMs(p.atualizadoEm)>fim){
    const [ajuste,evento]=await tx.ler([b+'/cancelamentosEntrega/'+id,b+'/pedidos/'+id+'/eventos/operacao-'+p.versao]);
    const instante=dataPedidoMs(evento?.criadoEm);
    if(ajuste?.origemFechada!==true||ajuste.pedidoId!==id||ajuste.caixaSessaoId!==sid||ajuste.versao!==p.versao||
      evento?.anterior!=='finalizado'||evento.proxima!=='cancelado'||evento.versao!==ajuste.versao||evento.atorUid!==ajuste.atorUid||
      instante===null||instante<=fim||instante!==dataPedidoMs(ajuste.atualizadoEm))throw Error('Ajuste posterior ao fechamento inconsistente.');
    situacao='finalizado';
   }
   for(const [campo,rev] of [['financeiroEstornadoEm',2],['financeiroRecebidoEm',1]]){
    const ms=dataPedidoMs(p[campo]);if(ms!==null&&fim!==null&&ms>fim){
     const [evento]=await tx.ler([b+'/pedidos/'+id+'/eventos/financeiro-'+rev]);
     if(evento?.pedidoId!==id||evento.revisaoFinanceira!==rev||evento.estabelecimentoId!==t||!evento.pagamentoAnterior||dataPedidoMs(evento.criadoEm)!==ms)throw Error('Histórico financeiro inconsistente.');
     pagamento=evento.pagamentoAnterior;
    }
   }
   historicos.push({id,dados:{...p,situacao,pagamento}});
  }
  dados=resumirExpediente(t,sid,s.ultimoNumeroPedido,r,historicos);
  if(m!==null)dados.movimentoFinanceiro=normalizarMovimentoCaixa(t,sid,m);
 }catch{return retorno('bloqueado','caixa_pendencias');}
 await tx.gravarFechamentoCF(t,sid,dados,admin.uid);
 return retorno('conciliado','ok');
}
