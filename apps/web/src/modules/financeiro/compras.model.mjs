import {dataValida,somarDias} from './periodo.model.mjs';
// Modelo puro para a prévia local. Nenhuma dependência de rede ou storage.
export const PERMISSOES_COMPRAS=Object.freeze(['financeiro.compras.consultar','financeiro.compras.registrar','financeiro.compras.pagar','financeiro.compras.cancelar','financeiro.fornecedores.gerenciar']);
export const CATEGORIAS_DESPESA=['Aluguel','Energia','Água','Internet','Serviços','Manutenção','Taxas','Outras'];
export const METODOS_SAIDA=['Dinheiro','Pix','Débito','Crédito','Boleto','Transferência'];
const texto=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max;
const normalizar=v=>v.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
const dinheiro=v=>Number.isSafeInteger(v)&&v>0&&v<=999999999;
export function centavosCompra(v){if(typeof v!=='string'||!/^\d{1,7}([,.]\d{1,2})?$/.test(v.trim()))return null;const [a,b='']=v.trim().replace(',','.').split('.');const n=Number(a)*100+Number(b.padEnd(2,'0'));return dinheiro(n)?n:null;}
export function estadoCompras(){return {fornecedores:[],lancamentos:[]};}
export function fornecedorNovo(e,d,id){if(!texto(d.nome,2,100)||!texto(d.contato??'',0,100))throw Error('Informe nome e contato válidos.');if(e.fornecedores.some(f=>f.id===id||normalizar(f.nome)===normalizar(d.nome)))throw Error('Fornecedor já cadastrado.');return {...e,fornecedores:[...e.fornecedores,{id,nome:d.nome.trim(),contato:(d.contato??'').trim()}]};}
export function totalItens(itens){if(!Array.isArray(itens)||itens.length<1||itens.length>50)throw Error('Informe de 1 a 50 itens.');let total=0;for(const i of itens){if(!texto(i.nome,2,100)||!Number.isSafeInteger(i.quantidade)||i.quantidade<1||i.quantidade>9999||!dinheiro(i.unitarioCentavos))throw Error('Confira nome, quantidade e valor de cada item.');total+=i.quantidade*i.unitarioCentavos;if(!dinheiro(total))throw Error('Total da compra inválido.');}return total;}
export function lancarCompraDespesa(e,d,id,hoje){if(!dataValida(hoje)||!dataValida(d.data)||d.data>hoje||!dataValida(d.vencimento)||d.vencimento<d.data||!['compra','despesa'].includes(d.tipo)||!texto(d.descricao,2,120)||!texto(d.documento??'',0,80)||e.lancamentos.some(x=>x.id===id))throw Error('Confira descrição, data, vencimento e documento.');if((d.tipo==='compra'||d.fornecedorId)&&!e.fornecedores.some(f=>f.id===d.fornecedorId))throw Error('Selecione um fornecedor cadastrado.');if(d.tipo==='despesa'&&!CATEGORIAS_DESPESA.includes(d.categoria))throw Error('Selecione a categoria da despesa.');const total=d.tipo==='compra'?totalItens(d.itens):d.totalCentavos;if(!dinheiro(total))throw Error('Informe um valor válido.');const x={id,tipo:d.tipo,descricao:d.descricao.trim(),documento:(d.documento??'').trim(),fornecedorId:d.fornecedorId||'',categoria:d.tipo==='compra'?'Mercadorias e insumos':d.categoria,data:d.data,vencimento:d.vencimento,totalCentavos:total,itens:d.tipo==='compra'?d.itens.map(i=>({...i,nome:i.nome.trim()})):[],situacao:'pendente',pagamento:null,cancelamento:null};return {...e,lancamentos:[x,...e.lancamentos]};}
export function resolverSaida(e,id,acao,d,hoje){const x=e.lancamentos.find(x=>x.id===id);if(!x||x.situacao!=='pendente')throw Error('Lançamento não está mais pendente.');if(!dataValida(hoje)||!dataValida(d.data)||d.data<x.data||d.data>hoje)throw Error('Data inválida.');let z;if(acao==='pagar'){if(!METODOS_SAIDA.includes(d.metodo)||d.confirmado!==true)throw Error('Confirme o pagamento já realizado.');z={...x,situacao:'pago',pagamento:{data:d.data,metodo:d.metodo,valorCentavos:x.totalCentavos}};}else if(acao==='cancelar'){if(!texto(d.motivo,3,300))throw Error('Informe o motivo do cancelamento.');z={...x,situacao:'cancelado',cancelamento:{data:d.data,motivo:d.motivo.trim()}};}else throw Error('Ação inválida.');return {...e,lancamentos:e.lancamentos.map(a=>a.id===id?z:a)};}
export function situacaoSaida(x,hoje){return x.situacao==='pendente'&&x.vencimento<hoje?'vencido':x.situacao;}
export function resumoCompras(e,hoje){const minimo=somarDias(hoje,-29);const r={pendente:0,vencido:0,pago:0,cancelado:0};for(const x of e.lancamentos){const s=situacaoSaida(x,hoje);if(s==='pendente'||s==='vencido')r[s]+=x.totalCentavos;else{const d=s==='pago'?x.pagamento.data:x.cancelamento.data;if(d>=minimo&&d<=hoje)r[s]+=x.totalCentavos;}}return r;}

// Agenda operacional: janelas não sobrepostas (hoje fora dos próximos 7 dias).
export function agendaCompras(e,hoje){
 const r=Object.fromEntries(['aberto','vencido','hoje','semana'].map(k=>[k,{valor:0,quantidade:0}]));
 for(const x of e.lancamentos){if(x.situacao!=='pendente')continue;const ks=['aberto'];if(x.vencimento<hoje)ks.push('vencido');else if(x.vencimento===hoje)ks.push('hoje');else if(x.vencimento<=somarDias(hoje,7))ks.push('semana');for(const k of ks){r[k].valor+=x.totalCentavos;r[k].quantidade++;}}
 return r;
}
export function filtrarCompras(e,hoje,{filtro='todos',busca='',tipo='',categoria='',fornecedor='',ordenar='data'}={}){
 const q=normalizar(busca),nomes=new Map(e.fornecedores.map(f=>[f.id,f.nome]));
 return e.lancamentos.filter(x=>{
  const s=situacaoSaida(x,hoje),aberto=x.situacao==='pendente';
  const ok=filtro==='todos'||(filtro==='aberto'?aberto:filtro==='hoje'?aberto&&x.vencimento===hoje:filtro==='semana'?aberto&&x.vencimento>hoje&&x.vencimento<=somarDias(hoje,7):s===filtro);
  return ok&&(!tipo||x.tipo===tipo)&&(!categoria||x.categoria===categoria)&&(!fornecedor||x.fornecedorId===fornecedor)&&(!q||normalizar(`${x.descricao} ${x.documento} ${nomes.get(x.fornecedorId)||''} ${x.categoria}`).includes(q));
 }).sort((a,b)=>ordenar==='vencimento'?a.vencimento.localeCompare(b.vencimento)||a.id.localeCompare(b.id):b.data.localeCompare(a.data)||a.id.localeCompare(b.id));
}
