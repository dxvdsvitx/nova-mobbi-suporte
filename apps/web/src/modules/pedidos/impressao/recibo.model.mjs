const dinheiro=n=>Number.isSafeInteger(n)&&n>=0?new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n/100):'Não informado';
const metodos={dinheiro:'Dinheiro',debito_presencial:'Débito presencial',credito_presencial:'Crédito presencial',credito_online:'Crédito online',pix_online:'Pix online',pix_presencial:'Pix'};
export const CONFIG_IMPRESSAO=Object.freeze({largura:80,tamanho:1,automatico:false,referencia:true,observacoes:true,atendimento:true});
export function normalizarImpressao(v){return {largura:v?.largura===58?58:80,tamanho:[1,1.15,1.3].includes(v?.tamanho)?v.tamanho:1,automatico:v?.automatico===true,referencia:v?.referencia!==false,observacoes:v?.observacoes!==false,atendimento:v?.atendimento!==false};}
export function podeImprimir(p,via,{imprimir=false,valores=false}={}){return imprimir&&!!p&&!p.inconsistente&&Number.isInteger(p.numeroPedido)&&p.numeroPedido>0&&(via==='cozinha'?['novo','confirmado'].includes(p.situacao):via==='cliente'&&valores&&p.situacao==='finalizado'&&Number.isSafeInteger(p.estimativa?.totalPrevistoCentavos??p.totalCentavos));}
// A via depende do perfil operacional, não somente da situação do pedido.
// Atendimento/gestão nunca imprime a via de produção; cozinha nunca imprime valores.
export function viaImpressaoPermitida(p,perfil,permissoes){
 const via=perfil==='cozinha'?'cozinha':perfil==='atendimento'?'cliente':null;
 return via&&podeImprimir(p,via,permissoes)?via:null;
}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const texto=(v,max=400)=>typeof v==='string'?v.slice(0,max):'';
export function montarRecibo(p,via,config,detalhes=null,nomeEstabelecimento=''){
 if(!podeImprimir(p,via,{imprimir:true,valores:true}))throw Error('Pedido não permite esta via.');
 const c=normalizarImpressao(config),financeiro=via==='cliente',a=p.atendimento??{},d=financeiro&&detalhes?.situacao==='finalizado'&&detalhes.numeroPedido===p.numeroPedido&&detalhes.caixaSessaoId===p.caixaSessaoId&&detalhes.versao===p.versao?detalhes:null;
 const nome=financeiro&&c.referencia?texto(d?.atendimento?.nomeCliente??p.nomeClientePrevia,100):'';
 const tel=financeiro&&c.referencia&&d?.atendimento?.tipo==='entrega'?texto(d.atendimento.telefone,20):'';
 const telefone=tel.replace(/^(\d{2})(\d{4,5})(\d{4})$/,'($1) $2-$3');
 const observacoesEntrega=financeiro&&c.observacoes&&d?.atendimento?.tipo==='entrega'?texto(d.atendimento.observacoesEntrega,300):'';
 const entrega=financeiro&&c.atendimento&&d?.atendimento?.tipo==='entrega'?d.atendimento:null;
 const enderecoPrincipal=entrega?[texto(entrega.endereco,200),texto(entrega.numero,15)].filter(Boolean).join(', '):'';
 const enderecoComplemento=entrega?[texto(entrega.complementoEndereco||entrega.complemento,120),texto(entrega.bairro,100)].filter(Boolean).join(' · '):'';
 const enderecoCidade=entrega?[[texto(entrega.cidade,100),texto(entrega.uf,2)].filter(Boolean).join(' – '),texto(entrega.cep,12).replace(/^(\d{5})(\d{3})$/,'CEP $1-$2')].filter(Boolean).join(' · '):'';
 const endereco=[enderecoPrincipal,enderecoComplemento,enderecoCidade].filter(Boolean).join('\n');
 const totalCentavos=p.estimativa?.totalPrevistoCentavos??p.totalCentavos;
 const valoresItens=financeiro?p.itens.map((i,n)=>p.estimativa?.subtotaisPrevistosCentavos[n]??i.subtotalCentavos):[];
 const subtotal=valoresItens.length&&valoresItens.every(v=>Number.isSafeInteger(v)&&v>=0)?dinheiro(valoresItens.reduce((s,v)=>s+v,0)):'Não informado';
 const provisorio=p.estadoConciliacao==='pendente',momento=p.estimativa?.momentoPagamento??p.momentoPagamento;
 const parcelasBase=p.estimativa?.parcelasPrevistas??p.parcelas??[];
 const online=parcelasBase.some(v=>v.metodo==='pix_online'||v.metodo==='credito_online');
 const status=estadoPagamentoVia(p.pagamento,momento,provisorio,online,totalCentavos);
 const itens=p.itens.map((i,n)=>({nome:texto(i.nome,120),quantidade:i.quantidade,variacao:texto(i.variacao,120),escolhas:i.escolhas.map(e=>({nome:texto(e.nome,120),quantidade:e.quantidade})),...(financeiro?{valor:dinheiro(p.estimativa?.subtotaisPrevistosCentavos[n]??i.subtotalCentavos)}:{})}));
 return {via,numero:String(p.numeroPedido).padStart(3,'0'),data:Number.isFinite(p.criadoEmMs)?new Date(p.criadoEmMs).toLocaleString('pt-BR'):'Não informado',itens,atendimento:c.atendimento?({local:'Consumo local',retirada:'Retirada no estabelecimento',entrega:'Entrega / Delivery'}[a.tipo]??'Não informado'):'',referencia:c.referencia?texto((financeiro&&(d?.atendimento?.referencia||d?.atendimento?.previsao))||a.referencia||a.previsao||'',120):'',observacoes:c.observacoes?texto(a.observacoesCozinha):'',...(financeiro?{nome,telefone,endereco,enderecoPrincipal,enderecoComplemento,enderecoCidade,observacoesEntrega,nomeEstabelecimento:texto(d?.nomeEstabelecimento??nomeEstabelecimento,120).trim(),tipoAtendimento:c.atendimento?a.tipo:'',dataExpedicao:Number.isFinite(p.criadoEmMs)?new Date(p.criadoEmMs).toLocaleDateString('pt-BR')+' · '+new Date(p.criadoEmMs).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'Não informado',subtotal,...(p.frete?{frete:dinheiro(p.frete.valorCentavos)}:{}),total:dinheiro(totalCentavos),provisorio,pagamento:status.rotulo,orientacaoPagamento:status.orientacao,momento:momento==='depois'?'Posterior':momento==='antes'?'Antecipado':'Não informado',parcelas:parcelasBase.map((v,n)=>({metodo:metodos[v.metodo]??'Não informado',valor:dinheiro(v.valorCentavos),...(v.metodo==='dinheiro'&&Number.isSafeInteger(d?.pagamento?.parcelas?.[n]?.trocoPrevistoCentavos)?{troco:dinheiro(d.pagamento.parcelas[n].trocoPrevistoCentavos)}:{})}))}:{})};
}
// Sinalização operacional, nunca uma baixa ou confirmação de recebimento.
function estadoPagamentoVia(situacao,momento,provisorio,online,totalCentavos){
 if(provisorio)return {rotulo:'A confirmar',orientacao:'CONFERIR ANTES DE COBRAR'};
 if(situacao==='confirmado'||situacao==='pago')return {rotulo:'Confirmado',orientacao:'PAGO · NÃO COBRAR'};
 if(situacao==='estornado')return {rotulo:'Estornado',orientacao:'PAGAMENTO ESTORNADO · CONFERIR'};
 if(situacao==='estorno_pendente')return {rotulo:'Estorno pendente',orientacao:'CONFERIR PAGAMENTO'};
 if(situacao==='a_confirmar')return {rotulo:'A confirmar',orientacao:momento==='depois'&&!online&&Number.isSafeInteger(totalCentavos)&&totalCentavos>0?'COBRAR DO CLIENTE':'CONFERIR PAGAMENTO'};
 return {rotulo:situacao==='nao_pago'?'Não pago':'Não informado',orientacao:'CONFERIR PAGAMENTO'};
}

export function htmlRecibo(r,config,logoData='',teste=false){
 if(r.via==='cliente')return htmlReciboCliente(r,config,logoData,teste);
 const c=normalizarImpressao(config),financeiro=r.via==='cliente';
 const linha=(a,b,classe='')=>`<div class="linha${classe?' '+classe:''}"><span>${esc(a)}</span><strong>${esc(b)}</strong></div>`;
 const sec=(titulo,conteudo)=>conteudo?`<section><h2>${esc(titulo)}</h2><div class="conteudo">${esc(conteudo)}</div></section>`:'';
 const itens=r.itens.map(i=>`<article>${financeiro?linha(`${i.quantidade}× ${i.nome}`,i.valor??'','item'):`<div class="item">${esc(`${i.quantidade}× ${i.nome}`)}</div>`}${i.variacao?`<div class="escolha">${esc(i.variacao)}</div>`:''}${i.escolhas.map(e=>`<div class="escolha">· ${esc(e.quantidade)}× ${esc(e.nome)}</div>`).join('')}</article>`).join('');
 const valores=financeiro?`<section class="resumo">${linha('Valor dos produtos',r.total,'subtotal')}${linha('Total',r.total,'total')}</section>`:'';
 const pagamento=financeiro?`<section><h2>Forma de pagamento</h2><div class="conteudo">${esc(r.momento)}</div><div class="situacao-pagamento">${esc(r.pagamento)}</div>${r.parcelas.map(p=>linha(p.metodo,p.valor)+(p.troco?linha('Troco previsto',p.troco):'')).join('')}</section>`:'';
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mobbi — ${teste?'Teste':'Pedido '+esc(r.numero)}</title><style>
 @page{margin:2mm}
 *{box-sizing:border-box}
 html,body{margin:0;padding:0;color:#151515;background:white;font-family:Arial,Helvetica,sans-serif;font-size:${12*c.tamanho}px;line-height:1.36}
 main{width:${c.largura-6}mm;max-width:100%;margin:0 auto;padding:3mm 1mm;overflow-wrap:anywhere}
 header{border-bottom:1px solid #222;padding-bottom:8px}
 .via{font-size:.78em;letter-spacing:.035em;margin:0 0 4px}
 h1{font-size:1.36em;line-height:1.2;font-weight:700;margin:0 0 5px}
 h2{font-size:1em;line-height:1.25;font-weight:700;margin:0 0 3px}
 .data{font-size:.88em}
 article{padding:8px 0}
 article+article{border-top:1px dashed #555}
 section{border-top:1px solid #333;padding:8px 0}
 .linha{display:flex;justify-content:space-between;gap:8px;align-items:baseline}
 .linha span{min-width:0}
 .linha strong{flex:none;white-space:nowrap;font-weight:600;font-variant-numeric:tabular-nums}
 .item{font-weight:700}
 .item strong{font-weight:700}
 .escolha{font-size:.94em;font-weight:400;margin-top:2px;padding-left:9px}
 .subtotal strong{font-weight:400}
 .total{font-size:1.05em;font-weight:700;margin-top:4px;padding-top:3px}
 .total strong{font-weight:700}
 .conteudo{white-space:pre-wrap}
 .situacao-pagamento{font-size:.92em;margin:1px 0 4px}
 footer{text-align:center;border-top:1px solid #333;padding-top:10px;margin-top:4px}
 footer img{width:20mm;max-width:20mm;max-height:10mm;height:auto;filter:grayscale(1) brightness(0);display:block;margin:0 auto 5px}
 .marca small{font-size:.85em;display:block;line-height:1.35}
 .nota-fiscal{margin:13px 0 0;font-size:.75em;font-style:italic;font-weight:400;line-height:1.4;color:#444}
 article,section,footer{break-inside:avoid}
 p{margin:4px 0;white-space:pre-wrap}
 .teste{border:1px dashed;padding:4px;margin-bottom:6px;text-align:center;font-weight:bold}
 @media print{main{margin:0}}
 </style></head><body><main>${teste?'<div class="teste">IMPRESSÃO DE TESTE</div>':''}<header><div class="via">${financeiro?'VIA CLIENTE / EXPEDIÇÃO':'VIA COZINHA · PRODUÇÃO'}</div><h1>Pedido nº ${esc(r.numero)}</h1><div class="data">Realizado em: ${esc(r.data)}</div></header>${itens}${valores}${sec('Observações',r.observacoes)}${sec('Atendimento',r.atendimento)}${sec('Referência',r.referencia)}${sec('Cliente',[r.nome,r.telefone?'Tel.: '+r.telefone:''].filter(Boolean).join('\n'))}${sec('Entrega',r.endereco)}${sec('Orientações de entrega',r.observacoesEntrega)}${pagamento}<footer><div class="marca">${logoData.startsWith('data:image/svg+xml,')?`<img alt="Mobbi" src="${esc(logoData)}">`:'<strong>Mobbi</strong>'}<small>Gestão e Cardápios Web</small><small>www.cardapiosmobbi.com.br</small></div>${financeiro?'<p class="nota-fiscal">Resumo do pedido · não é documento fiscal</p>':''}</footer></main></body></html>`;
}

// Via do cliente / expedição: hierarquia aprovada, mesma fonte de dados da
// impressão e da prévia. O renderizador da via de produção permanece intacto.
function htmlReciboCliente(r,config,logoData,teste){
 const c=normalizarImpressao(config);
 const linha=(a,b,classe='')=>`<div class="linha${classe?' '+classe:''}"><span>${esc(a)}</span><strong>${esc(b)}</strong></div>`;
 const tipo={entrega:'PARA ENTREGA',retirada:'PARA RETIRADA',local:'CONSUMO LOCAL'}[r.tipoAtendimento]||'VIA CLIENTE / EXPEDIÇÃO';
 const itens=r.itens.map(i=>`<article>${linha(`${i.quantidade}× ${i.nome}`,i.valor,'item')}${i.variacao?`<div class="escolha">${esc(i.variacao)}</div>`:''}${i.escolhas.map(e=>`<div class="escolha">· ${esc(e.quantidade)}× ${esc(e.nome)}</div>`).join('')}</article>`).join('');
 const dadosCliente=r.nome||r.telefone||r.endereco||r.referencia||r.observacoesEntrega;
 const dadosEntrega=r.endereco||r.observacoesEntrega;
 const cliente=dadosCliente?`<section><h2>${dadosEntrega?'Cliente e entrega':'Cliente / referência'}</h2>${r.nome?`<div class="nome">${esc(r.nome)}</div>`:''}${r.telefone?`<p class="tel">Tel.: ${esc(r.telefone)}</p>`:''}${r.endereco?`<div class="endereco">${[r.enderecoPrincipal,r.enderecoComplemento,r.enderecoCidade].filter(Boolean).map((v,i)=>i===0&&r.enderecoPrincipal?`<strong>${esc(v)}</strong>`:esc(v)).join('<br>')}</div>`:''}${r.referencia?`<p>${r.tipoAtendimento==='retirada'?'Previsão: ':'Referência: '}${esc(r.referencia)}</p>`:''}${r.observacoesEntrega?`<div class="obs"><strong>Orientações de entrega:</strong> ${esc(r.observacoesEntrega)}</div>`:''}</section>`:'';
 const pagamento=`<section><h2>Pagamento</h2>${r.parcelas.length?r.parcelas.map(p=>linha(p.metodo,p.valor)+(p.troco?linha('Troco previsto',p.troco):'')).join(''):'<p>Forma de pagamento: a definir</p>'}<p class="situacao-pagamento">${esc(r.momento)} · ${esc(r.pagamento)}</p><div class="orientacao-pagamento">${esc(r.orientacaoPagamento)}</div></section>`;
 // Delivery E2 ainda não persiste a taxa cobrada no pedido. Não recalcular
 // pelo bairro atual nem substituir o valor não registrado por frete grátis.
 const resumo=`<section class="resumo">${linha('Subtotal',r.subtotal,'subtotal')}${(r.frete!==undefined||r.tipoAtendimento==='entrega')?linha('Taxa de entrega',r.frete??'Não registrada','subtotal'):''}${linha('Total',r.total,'total')}</section>`;
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mobbi — ${teste?'Teste':'Pedido '+esc(r.numero)}</title><style>
 @page{margin:2mm}
 *{box-sizing:border-box}
 html,body{margin:0;padding:0;color:#151515;background:white;font-family:Arial,Helvetica,sans-serif;font-size:${12*c.tamanho}px;line-height:1.32}
 main{width:${c.largura-6}mm;max-width:100%;margin:0 auto;padding:3mm 1mm;overflow-wrap:anywhere}
 header{text-align:center;padding-bottom:8px}
 .via{font-size:.92em;font-weight:700;letter-spacing:.06em}
 .loja{font-weight:600;font-size:1.17em;margin:5px 0 2px}
 .data{font-size:.875em}
 h1{font-size:1.92em;font-weight:700;line-height:1.18;margin:7px 0 0}
 h2{font-size:1em;font-weight:700;margin:0 0 5px}
 section{border-top:1px solid #333;padding:9px 0}
 article{margin:4px 0;break-inside:avoid}
 .linha{display:flex;justify-content:space-between;gap:6px;align-items:baseline}
 .linha span{min-width:0}
 .linha strong{flex:none;white-space:nowrap;font-weight:600;font-variant-numeric:tabular-nums}
 .item{font-weight:600}
 .escolha{font-size:.92em;padding-left:14px}
 .nota,.obs{font-size:.92em;margin-top:5px;white-space:pre-wrap}
 .nome{font-size:1.17em;font-weight:700}
 .tel{margin-bottom:6px}
 .endereco{line-height:1.4;white-space:pre-wrap}
 .situacao-pagamento{font-size:.92em;margin:4px 0}
 .orientacao-pagamento{border:1px solid #222;padding:7px 5px;margin-top:7px;text-align:center;font-weight:700;font-size:1.08em;break-inside:avoid}
 .subtotal strong{font-weight:400}
 .resumo .linha{margin:2px 0}
 .total{font-size:1.25em;font-weight:700;margin-top:6px}
 .total strong{font-weight:700}
 .resumo .total{margin-top:6px}
 footer{text-align:center;border-top:1px solid #333;padding-top:10px;margin-top:0;break-inside:avoid}
 footer img{width:20mm;max-width:20mm;max-height:10mm;height:auto;filter:grayscale(1) brightness(0);display:block;margin:0 auto 5px}
 .marca small{font-size:.85em;display:block;line-height:1.35}
 .nota-fiscal{margin:13px 0 0;font-size:.75em;font-style:italic;font-weight:400;line-height:1.4;color:#444}
 p{margin:3px 0;white-space:pre-wrap}
 header,.resumo{break-inside:avoid}
 .teste{border:1px dashed;padding:4px;margin-bottom:6px;text-align:center;font-weight:bold}
 @media print{main{margin:0}}
 </style></head><body><main>${teste?'<div class="teste">IMPRESSÃO DE TESTE</div>':''}<header><div class="via">${esc(tipo)}</div>${r.nomeEstabelecimento?`<div class="loja">${esc(r.nomeEstabelecimento)}</div>`:''}<div class="data">${esc(r.dataExpedicao)}</div><h1>Pedido nº ${esc(r.numero)}</h1></header><section><h2>Itens do pedido</h2>${itens}${r.observacoes?`<div class="nota"><strong>Observações do pedido:</strong> ${esc(r.observacoes)}</div>`:''}</section>${cliente}${pagamento}${resumo}<footer><div class="marca">${logoData.startsWith('data:image/svg+xml,')?`<img alt="Mobbi" src="${esc(logoData)}">`:'<strong>Mobbi</strong>'}<small>Gestão e Cardápios Web</small><small>www.cardapiosmobbi.com.br</small></div><p class="nota-fiscal">Resumo do pedido · não é documento fiscal</p></footer></main></body></html>`;
}
