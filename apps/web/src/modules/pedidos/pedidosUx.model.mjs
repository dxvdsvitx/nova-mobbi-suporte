/** Prévia isolada: nenhum acesso a serviços, armazenamento ou áudio. */
export const MOTIVOS_CANCELAMENTO=Object.freeze(['Cliente cancelou o pedido','Falta de insumos ou item indisponível','Pedido fora do horário da loja','Pedido duplicado ou aberto por engano','Problema ou não confirmação do pagamento','Endereço fora da área atendida','Imprevisto operacional da loja','Outro motivo']);
export function motivosCancelamento(perfil){return perfil==='cozinha'?MOTIVOS_CANCELAMENTO.filter((_,i)=>[1,6,7].includes(i)):perfil==='atendimento'?MOTIVOS_CANCELAMENTO:[];}
export function cancelamentoValido(d){return !!d&&motivosCancelamento(d.perfil).includes(d.motivo)&&typeof d.comentario==='string'&&d.comentario.length<=300&&(d.motivo!=='Outro motivo'||d.comentario.trim().length>=3);}
export function simularAcaoPedido(lista,id,acao,cancelamento,agora=Date.now()){
  return lista.map(p=>{
    if(p.id!==id)return p;
    const alvo=acao==='aceitar'&&p.situacao==='novo'?'confirmado':acao==='finalizar'&&p.situacao==='confirmado'?'finalizado':acao==='cancelar'&&['novo','confirmado'].includes(p.situacao)&&cancelamentoValido(cancelamento)?'cancelado':null;
    return alvo?{...p,situacao:alvo,versao:p.versao+1,atualizadoEmMs:agora,...(alvo==='cancelado'?{motivoCancelamento:cancelamento.motivo,comentarioCancelamento:cancelamento.comentario.trim(),canceladoPorPrevia:cancelamento.perfil}:{})}:p;
  });
}
export function criarPreviaPedidos(agora=Date.now()){
  const item=(nome,quantidade,subtotalCentavos,variacao=null,escolhas=[])=>({nome,quantidade,subtotalCentavos,variacao,escolhas});
  const dados=[
    {n:1,s:'novo',tipo:'local',referencia:'Mesa 03',itens:[item('Marmita grande',2,5500,'Grande',[{nome:'Frango frito',quantidade:1},{nome:'Arroz',quantidade:1}]),item('Coca-Cola 350 ml',1,1000)],obs:'Uma marmita sem salada.',momento:'depois'},
    {n:2,s:'novo',tipo:'retirada',cliente:'Carlos',previsao:'19:00',itens:[item('Pizza tradicional',1,8990,'Grande',[{nome:'Calabresa',quantidade:1},{nome:'Frango com catupiry',quantidade:1}])],momento:'antes',obs:'Retirar a cebola da opção calabresa.'},
    {n:3,s:'novo',tipo:'entrega',cliente:'Mariana',bairro:'Centro',itens:[item('Estrogonofe de carne',3,8700)],momento:'depois'},
    {n:4,s:'confirmado',tipo:'local',referencia:'Mesa 05',itens:[item('Frango frito',1,6990,'6 pedaços')],momento:'depois'},
    {n:5,s:'finalizado',tipo:'retirada',cliente:'Ana',itens:[item('Marmita pequena',1,2500)],momento:'antes'},
    {n:6,s:'cancelado',tipo:'local',referencia:'Mesa 02',itens:[item('Suco de laranja',1,800)],momento:'depois',motivo:'Cliente cancelou o pedido',comentario:'',ator:'atendimento'},
    {n:7,s:'confirmado',tipo:'retirada',cliente:'Rafael',previsao:'19:20',itens:[item('Marmita média',2,5600),item('Suco de acerola',2,1400)],momento:'depois',obs:'Uma marmita sem feijão.'},
    {n:8,s:'confirmado',tipo:'entrega',cliente:'Beatriz',bairro:'Bosque',itens:[item('Pizza especial',1,9200,'Grande',[{nome:'Frango',quantidade:1},{nome:'Calabresa',quantidade:1}])],momento:'antes'},
    {n:9,s:'finalizado',tipo:'local',referencia:'Mesa 08',itens:[item('Estrogonofe de frango',2,5400)],momento:'depois'},
    {n:10,s:'finalizado',tipo:'entrega',cliente:'Lucas',bairro:'Centro',itens:[item('Frango frito',1,6990,'6 pedaços'),item('Refrigerante 1 L',1,1000)],momento:'antes'},
    {n:11,s:'cancelado',tipo:'retirada',cliente:'Juliana',itens:[item('Pizza de frango',1,7000)],momento:'depois',motivo:'Falta de insumos ou item indisponível',comentario:'Acabou o frango para o recheio.',ator:'cozinha'},
    {n:12,s:'cancelado',tipo:'local',referencia:'Mesa 07',itens:[item('Marmita pequena',1,2500)],momento:'depois',motivo:'Pedido duplicado ou aberto por engano',comentario:'Atendimento registrou duas vezes.',ator:'atendimento'}
  ];
  return dados.map(d=>{const totalCentavos=d.itens.reduce((n,i)=>n+i.subtotalCentavos,0);return {id:`preview_${d.n}`,nomeClientePrevia:d.cliente||'',numeroPedido:d.n,caixaSessaoId:'preview',situacao:d.s,itens:d.itens,totalCentavos,criadoEmMs:agora-d.n*60000,atualizadoEmMs:agora-d.n*30000,versao:1,pagamento:'a_confirmar',momentoPagamento:d.momento,parcelas:d.momento==='antes'?[{metodo:'debito_presencial',valorCentavos:totalCentavos}]:[],atendimento:{tipo:d.tipo,referencia:d.referencia||'',previsao:d.previsao||'',bairro:d.bairro||'',observacoesCozinha:d.obs||''},...(d.s==='cancelado'?{motivoCancelamento:d.motivo,comentarioCancelamento:d.comentario,canceladoPorPrevia:d.ator}:{})};});
}
