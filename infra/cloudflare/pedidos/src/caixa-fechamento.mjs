import {normalizarMovimentoCaixa} from '../../../../apps/web/src/modules/financeiro/recebimentos.model.mjs';
import {FalhaPedido} from './operacao.mjs';
import {avaliarPermissaoPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {normalizarContadores3F} from '../../../../apps/web/src/modules/pedidos/contadoresFila.model.mjs';
import {validarTentativaCaixa,validarControleCaixa,validarSessaoCaixa,planejarAberturaCaixa} from '../../../../apps/web/src/modules/caixa/caixa.model.mjs';
export const ROTA_CAIXA_FECHAMENTO='/v2/caixa/expediente';
export const LIMITE_CONFERENCIA_CAIXA=2000;
const falha=(mensagem,codigo='caixa_inconsistente')=>new FalhaPedido(409,mensagem,codigo);
export function validarExpediente(d){
 if(!d||Object.keys(d).some(k=>!['acao','estabelecimentoId','sessaoId','versaoEsperada','revisaoEsperada'].includes(k))||Object.keys(d).length!==(d.acao==='fechar'?5:4)||(d.acao==='fechar'&&(!Number.isSafeInteger(d.revisaoEsperada)||d.revisaoEsperada<0))||!['consultar','fechar','abrir'].includes(d.acao)||typeof d.estabelecimentoId!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(d.estabelecimentoId))throw new FalhaPedido(400,'Solicitação de caixa inválida.','entrada_caixa');
 try{validarTentativaCaixa(d);}catch{throw new FalhaPedido(400,'Tentativa inválida.','entrada_caixa');}return d;
}
const carimbo=v=>({toMillis:()=>Date.parse(v)});
const sdk=(d,campos)=>d&&Object.fromEntries(Object.entries(d).map(([k,v])=>[k,campos.includes(k)&&v!==null?carimbo(v):v]));
export function resumirExpediente(t,sid,n,contadores,pedidos){
 if(!Number.isSafeInteger(n)||n<0||n>LIMITE_CONFERENCIA_CAIXA||pedidos.length!==n||!contadores||Object.values(contadores.totais).reduce((a,b)=>a+b,0)!==n)throw falha('Pedidos ou contadores não conferem. Concilie pendências no Core antes de fechar.','caixa_pendencias');
 const totais={novo:0,confirmado:0,finalizado:0,cancelado:0},numeros=new Set(),ids=new Set();let vendasCentavos=0,canceladosCentavos=0,pendentesCentavos=0,pendentes=0,confirmadosCentavos=0,outrosCentavos=0;
 for(const {id,dados:p} of pedidos){
  if(!/^p_[a-f0-9]{48}$/.test(id)||ids.has(id)||p.estabelecimentoId!==t||p.caixaSessaoId!==sid||!Number.isSafeInteger(p.numeroPedido)||p.numeroPedido<1||p.numeroPedido>n||numeros.has(p.numeroPedido)||!Object.hasOwn(totais,p.situacao)||!Number.isSafeInteger(p.totalCentavos)||p.totalCentavos<0||p.totalCentavos>99999999||!['a_confirmar','confirmado','pago','nao_pago','estorno_pendente','estornado'].includes(p.pagamento?.situacao))throw falha('Pedido inconsistente. Confira no Core.');
  numeros.add(p.numeroPedido);ids.add(id);totais[p.situacao]++;
  if(p.situacao==='cancelado'){canceladosCentavos+=p.totalCentavos;continue;}
  if(p.situacao==='finalizado'){vendasCentavos+=p.totalCentavos;if(p.pagamento.situacao==='a_confirmar'||p.pagamento.situacao==='nao_pago'){pendentes++;pendentesCentavos+=p.totalCentavos;}else if(['confirmado','pago'].includes(p.pagamento.situacao))confirmadosCentavos+=p.totalCentavos;else outrosCentavos+=p.totalCentavos;}
 }
 if(Object.keys(totais).some(k=>totais[k]!==contadores.totais[k]))throw falha('Situações dos pedidos não conferem.');
 return {totais,totalPedidos:n,vendasCentavos,canceladosCentavos,pendentes,pendentesCentavos,confirmadosCentavos,outrosCentavos};
}
export async function operarExpediente(tx,identidade,entrada,{uidResponsavel}){
 const {estabelecimentoId:t,sessaoId:sid,versaoEsperada,acao}=validarExpediente(entrada),b=`estabelecimentos/${t}`,cp=`${b}/caixaControle/atual`,sp=`${b}/caixas/${sid}`,rp=`${b}/pedidosResumo/contadores`,hp=`${b}/caixaFechamentos/${sid}`;
 const [v,e,p,infra,c,s,r,h]=await tx.ler([`acessosWeb/${identidade.uid}`,b,`planosWeb/${t}`,'infraestrutura/pedidosContingencia',cp,sp,rp,hp]);
 if(identidade.uid!==uidResponsavel||v?.revogado===true||v?.gestaoWeb===true||!avaliarPermissaoPedido({autenticacao:identidade,vinculo:v,estabelecimento:e,plano:p},t,'consultar').permitido)throw new FalhaPedido(403,'Operação não autorizada.','nao_autorizado');
 if(infra?.ativa!==false)throw falha('Caixa temporariamente indisponível para atualização. Tente novamente mais tarde.','caixa_contingencia');
 try{validarControleCaixa(sdk(c,['atualizadoEm']));if(s)validarSessaoCaixa(sdk(s,['abertoEm','fechadoEm']),t,sid);}catch{throw falha('Controle de caixa inconsistente.');}
 const resumo=normalizarContadores3F(t,r);if(!resumo||resumo.revisao>=Number.MAX_SAFE_INTEGER)throw falha('Resumo de caixa inconsistente.');
 const retorno=(situacao,repetido,extra={})=>({sessaoId:sid,situacao,versao:versaoEsperada+1,repetido,...extra});
 const zerado={...resumo,revisao:resumo.revisao+1,totais:{novo:0,confirmado:0,finalizado:0,cancelado:0}};
 if(acao==='abrir'){
  if(s){if(s.versaoAbertura===versaoEsperada+1&&s.abertoPorUid===identidade.uid&&c?.sessaoId===sid&&c.situacao==='aberto'&&s.situacao==='aberto')return retorno('aberto',true);throw falha('Tentativa de abertura incompatível.','versao_alterada');}
  if(!c||c.situacao!=='fechado'||c.versao!==versaoEsperada||Object.values(resumo.totais).some(Boolean))throw falha('Caixa anterior não encerrado ou versão alterada.','versao_alterada');
  const [anterior,fechamento]=await tx.ler([`${b}/caixas/${c.sessaoId}`,`${b}/caixaFechamentos/${c.sessaoId}`]);
  if(anterior?.situacao!=='fechado'||anterior.versaoAbertura+1!==c.versao||fechamento?.sessaoId!==c.sessaoId||fechamento.totalPedidos!==anterior.ultimoNumeroPedido)throw falha('Histórico anterior não confere.');
  const plano=planejarAberturaCaixa({tenant:t,uid:identidade.uid,tentativa:entrada,controle:sdk(c,['atualizadoEm']),sessao:null,agora:null});
  await tx.gravarExpediente(t,sid,{acao,controle:plano.controle,sessao:plano.sessao,resumo:zerado});return retorno('aberto',false);
 }
 if(acao==='fechar'&&s?.situacao==='fechado'&&s.versaoAbertura===versaoEsperada&&s.fechadoPorUid===identidade.uid&&h?.sessaoId===sid&&h.revisao===entrada.revisaoEsperada&&c?.versao>=versaoEsperada+1)return retorno('fechado',true,{resumo:h});
 if(!s||!c||c.sessaoId!==sid||c.versao!==versaoEsperada||s.versaoAbertura!==versaoEsperada||c.situacao!=='aberto'||s.situacao!=='aberto'||h!==null||versaoEsperada>=2147483647)throw falha('Caixa mudou. Consulte novamente.','versao_alterada');
 if(s.ultimoNumeroPedido>LIMITE_CONFERENCIA_CAIXA)throw falha('Expediente excede o limite seguro desta versão. Não foi fechado.','caixa_limite');
 const dados=resumirExpediente(t,sid,s.ultimoNumeroPedido,resumo,await tx.listarPedidosExpediente(t,sid,LIMITE_CONFERENCIA_CAIXA+1));
 const [movimento]=await tx.ler([`${b}/financeiroCaixas/${sid}`]);
 if(movimento!==null){try{dados.movimentoFinanceiro=normalizarMovimentoCaixa(t,sid,movimento);}catch{throw falha('Movimento financeiro inconsistente.');}}
 if(acao==='consultar')return {sessaoId:sid,versao:versaoEsperada,situacao:'aberto',resumo:{...dados,revisao:resumo.revisao},podeFechar:dados.totais.novo===0&&dados.totais.confirmado===0};
 if(entrada.revisaoEsperada!==resumo.revisao)throw falha('O movimento mudou após a consulta. Confira novamente.','versao_alterada');
 if(dados.totais.novo||dados.totais.confirmado)throw falha('Existem pedidos novos ou em execução. Finalize ou cancele antes de fechar.','caixa_pedidos_ativos');
 await tx.gravarExpediente(t,sid,{acao,controle:{sessaoId:sid,situacao:'fechado',versao:versaoEsperada+1},sessao:{situacao:'fechado',fechadoPorUid:identidade.uid},resumo:zerado,fechamento:{estabelecimentoId:t,sessaoId:sid,versaoAbertura:versaoEsperada,fechadoPorUid:identidade.uid,revisao:resumo.revisao,...dados}});
 return retorno('fechado',false,{resumo:dados});
}
