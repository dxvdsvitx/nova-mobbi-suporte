/** Via de expedição: consulta pontual, sem cache, sem escrita e sem documento bruto. */
import {dadosLojaValidos} from './configuracoes.mjs';
import {FalhaPedido} from './operacao.mjs';
import {avaliarPermissaoPedido,validarEstruturaPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {permissoesDoVinculo,permissaoConcedida} from '../../../../apps/web/src/modules/usuarios/permissoes.model.mjs';
import {validarAtendimentoCriacaoV2} from './contrato-criacao-v2.mjs';

export const ROTA_IMPRESSAO_PEDIDO='/v2/pedidos/impressao';
const ID=/^[A-Za-z0-9_-]{1,128}$/,PID=/^p_[a-f0-9]{48}$/;
const negar=()=>new FalhaPedido(403,'Impressão não autorizada.','impressao_negada');
const conflito=()=>new FalhaPedido(409,'Pedido ou caixa alterado. Atualize a fila antes de imprimir.','impressao_conflito');
export function validarImpressaoPedido(p){
 const chaves=['estabelecimentoId','pedidoId','caixaSessaoId','numeroPedido','versao','revisaoFinanceira'];
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==chaves.length||chaves.some(k=>!Object.hasOwn(p,k))||
    ![p.estabelecimentoId,p.caixaSessaoId].every(v=>typeof v==='string'&&ID.test(v))||typeof p.pedidoId!=='string'||!PID.test(p.pedidoId)||
    ![p.numeroPedido,p.versao].every(v=>Number.isSafeInteger(v)&&v>0)||!Number.isSafeInteger(p.revisaoFinanceira)||p.revisaoFinanceira<0)
  throw new FalhaPedido(400,'Solicitação de impressão inválida.','impressao_entrada');
 return p;
}
export async function consultarImpressaoPedido(tx,identidade,entrada,{uidResponsavel,configuracoesAtivas=false}){
 const p=validarImpressaoPedido(entrada),t=p.estabelecimentoId,b='estabelecimentos/'+t;
 if(typeof identidade?.uid!=='string'||!ID.test(identidade.uid)||typeof identidade.email!=='string'||identidade.email.length>254||! /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(identidade.email)||identidade.email!==identidade.email.toLowerCase())throw negar();
 const [v,e,plano,c,caixa]=await tx.ler(['acessosWeb/'+identidade.uid,b,'planosWeb/'+t,'convitesWeb/'+identidade.email,b+'/caixaControle/atual']);
 const dono=identidade.uid===uidResponsavel&&v?.revogado!==true&&v?.gestaoWeb!==true&&avaliarPermissaoPedido({autenticacao:identidade,vinculo:v,estabelecimento:e,plano},t,'consultar').permitido;
 const permissoes=permissoesDoVinculo(v,c);
 const colaborador=v?.uid===identidade.uid&&v?.email===identidade.email&&v?.estabelecimentoId===t&&v?.revogado!==true&&e?.situacao==='ativo'&&['essencial','plus','pro'].includes(e.plano)&&plano?.estabelecimentoId===t&&plano?.plano===e.plano&&
    ['pedidos.consultar','pedidos.imprimir','pedidos.valores'].every(a=>permissaoConcedida(permissoes,a));
 if(!dono&&!colaborador)throw negar();
 // Somente a fila do caixa ativo; não expor dados de arquivos históricos.
 if(caixa?.situacao!=='aberto'||caixa.sessaoId!==p.caixaSessaoId)throw conflito();
 const [d]=await tx.ler([b+'/pedidos/'+p.pedidoId]);
 if(!d||d.estabelecimentoId!==t||d.versaoContrato!==2||d.situacao!=='finalizado'||d.caixaSessaoId!==p.caixaSessaoId||d.numeroPedido!==p.numeroPedido||d.versao!==p.versao||(d.pagamento?.revisaoFinanceira??0)!==p.revisaoFinanceira||validarEstruturaPedido(d).length)throw conflito();
 let a;
 try{a=validarAtendimentoCriacaoV2(d.atendimento);}catch{throw conflito();}
 const atendimento=a.tipo==='entrega'?{tipo:a.tipo,nomeCliente:a.nomeCliente,telefone:a.telefone,cep:a.cep,endereco:a.endereco,numero:a.numero,bairro:a.bairro,cidade:a.cidade,uf:a.uf,complementoEndereco:a.complementoEndereco,observacoesEntrega:a.observacoesEntrega}:a.tipo==='retirada'?{tipo:a.tipo,nomeCliente:a.nomeCliente,previsao:a.previsao}:{tipo:a.tipo,referencia:a.referencia};
 // As parcelas são apenas uma projeção do troco já registrado, não uma baixa.
 const parcelas=Array.isArray(d.pagamento?.parcelas)?d.pagamento.parcelas.slice(0,2).map(x=>Number.isSafeInteger(x?.trocoPrevistoCentavos)&&x.trocoPrevistoCentavos>=0?{trocoPrevistoCentavos:x.trocoPrevistoCentavos}:{}):[];
 const [loja]=configuracoesAtivas?await tx.ler([b+'/configuracoes/loja']):[null];
 return {...(configuracoesAtivas?{nomeEstabelecimento:dadosLojaValidos(loja,t)?loja.nome:String(e?.nomeFantasia||v?.nomeEstabelecimento||'').slice(0,120)}:{}),pedidoId:p.pedidoId,situacao:d.situacao,caixaSessaoId:d.caixaSessaoId,numeroPedido:d.numeroPedido,versao:d.versao,revisaoFinanceira:p.revisaoFinanceira,atendimento,pagamento:{parcelas}};
}
