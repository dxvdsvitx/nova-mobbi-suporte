// Dados da expedição lidos sob demanda; nenhuma baixa financeira ou cálculo de preço.
import {validarAtendimentoCriacaoV2} from '../../../../../../infra/cloudflare/pedidos/src/contrato-criacao-v2.mjs';
import {lerProjecaoIntegrada} from '../contingencia-operacional.model.mjs';
import {normalizarResumoPedido} from '../pedidosFila.model.mjs';
import {dadosLojaValidos} from '../../../../../../infra/cloudflare/pedidos/src/configuracoes.mjs';
const conflito=()=>Error('Dados do pedido indisponíveis. Atualize a fila e tente novamente.');
export function projetarExpedicaoLocal({tenant,pedido,registro,projecao,caixa,loja,nomeEstabelecimento=''}){
 const p=pedido;
 if(caixa?.situacao!=='aberto'||caixa.sessaoId!==p.caixaSessaoId||!p.id||!registro||registro.estabelecimentoId!==tenant||registro.caixaSessaoId!==p.caixaSessaoId||registro.numeroPedido!==p.numeroPedido)throw conflito();
 const provis=projecao?.estadoConciliacao==='pendente';
 const r=provis?lerProjecaoIntegrada(p.id,projecao,tenant,'financeira'):normalizarResumoPedido(p.id,registro);
 if(!r||r.id!==p.id||r.situacao!==p.situacao||r.versao!==p.versao||r.caixaSessaoId!==p.caixaSessaoId||r.numeroPedido!==p.numeroPedido||(r.revisaoFinanceira??0)!==(p.revisaoFinanceira??0))throw conflito();
 if(provis&&(registro.estadoConciliacao!=='pendente'||registro.solicitacao?.estabelecimentoId!==tenant||registro.solicitacao.conferencia?.totalEsperadoCentavos!==r.estimativa?.totalPrevistoCentavos))throw conflito();
 const origem=provis?registro.solicitacao:registro;
 const a=validarAtendimentoCriacaoV2(origem.atendimento);
 if(a.tipo!==p.atendimento?.tipo)throw conflito();
 const atendimento=a.tipo==='entrega'?{tipo:a.tipo,nomeCliente:a.nomeCliente,telefone:a.telefone,cep:a.cep,endereco:a.endereco,numero:a.numero,bairro:a.bairro,cidade:a.cidade,uf:a.uf,complementoEndereco:a.complementoEndereco,observacoesEntrega:a.observacoesEntrega}:a.tipo==='retirada'?{tipo:a.tipo,nomeCliente:a.nomeCliente,previsao:a.previsao}:{tipo:a.tipo,referencia:a.referencia};
 const parcelas=Array.isArray(origem.pagamento?.parcelas)?origem.pagamento.parcelas.slice(0,2).map(x=>Number.isSafeInteger(x?.trocoPrevistoCentavos)&&x.trocoPrevistoCentavos>=0?{trocoPrevistoCentavos:x.trocoPrevistoCentavos}:{}):[];
 return {pedidoId:p.id,situacao:r.situacao,caixaSessaoId:r.caixaSessaoId,numeroPedido:r.numeroPedido,versao:r.versao,revisaoFinanceira:r.revisaoFinanceira??0,nomeEstabelecimento:dadosLojaValidos(loja,tenant)?loja.nome:nomeEstabelecimento,atendimento,pagamento:{parcelas}};
}

// Colaborador recebe apenas a projeção de expedição, nunca o pedido bruto.
export function lerExpedicaoApoio({tenant,pedido,expedicao:d,projecao,caixa,loja,nomeEstabelecimento=''}){
 const p=pedido,r=lerProjecaoIntegrada(p.id,projecao,tenant,'financeira');
 if(!d||d.esquema!==1||d.estabelecimentoId!==tenant||d.pedidoId!==p.id||d.caixaSessaoId!==p.caixaSessaoId||d.numeroPedido!==p.numeroPedido||d.provisorio!==(projecao?.esquemaProjecao===2)||d.revisaoFinanceira!==(p.revisaoFinanceira??0)
  ||caixa?.situacao!=='aberto'||caixa.sessaoId!==p.caixaSessaoId||!r||r.situacao!=='finalizado'||p.situacao!==r.situacao||r.versao!==p.versao||r.numeroPedido!==p.numeroPedido||r.caixaSessaoId!==p.caixaSessaoId||(r.revisaoFinanceira??0)!==d.revisaoFinanceira||d.atendimento?.tipo!==p.atendimento?.tipo)throw conflito();
 const a=validarAtendimentoCriacaoV2(d.atendimento);
 const parcelas=d.pagamento?.parcelas;if(!Array.isArray(parcelas)||parcelas.length>2||parcelas.some(x=>!x||Object.keys(x).some(k=>k!=='trocoPrevistoCentavos')||('trocoPrevistoCentavos' in x&&(!Number.isSafeInteger(x.trocoPrevistoCentavos)||x.trocoPrevistoCentavos<0))))throw conflito();
 return {pedidoId:p.id,situacao:r.situacao,caixaSessaoId:r.caixaSessaoId,numeroPedido:r.numeroPedido,versao:r.versao,revisaoFinanceira:d.revisaoFinanceira,nomeEstabelecimento:dadosLojaValidos(loja,tenant)?loja.nome:nomeEstabelecimento,atendimento:a,pagamento:{parcelas}};
}
