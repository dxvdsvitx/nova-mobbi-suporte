import {dataValida,somarDias} from './periodo.model.mjs';
import {normalizar,novoRascunho,salvarCadastro} from './cadastros.model.mjs';
export const PERMISSOES_PAGAR=[['financeiro.pagar.consultar','Consultar contas a pagar'],['financeiro.pagar.compras','Registrar compras'],['financeiro.pagar.despesas','Registrar despesas'],['financeiro.pagar.editar','Editar lançamentos e confirmar valores'],['financeiro.pagar.baixar','Registrar pagamentos'],['financeiro.pagar.cancelar','Cancelar lançamentos e encerrar recorrências'],['financeiro.pagar.reverter','Reverter pagamentos']];
const exigir=(ok,msg)=>{if(!ok)throw Error(msg);};
const inteiro=(n,min=1)=>Number.isSafeInteger(n)&&n>=min&&n<=999999999;
const texto=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
export const vazioPagar=()=>[];
export const pessoaChave=(secao,id)=>`${secao}:${id}`;
export function beneficiarios(base){return ['fornecedores','pessoas'].flatMap(s=>base[s].map(r=>({...r,chave:pessoaChave(s,r.id),secao:s})));}
export function mesSomado(data,n){exigir(dataValida(data)&&Number.isInteger(n),'Data inválida.');const [a,m,d]=data.split('-').map(Number),t=new Date(Date.UTC(a,m-1+n,1));const ultimo=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,0)).getUTCDate();t.setUTCDate(Math.min(d,ultimo));return t.toISOString().slice(0,10);}
// Quantidade em milésimos e dinheiro em centavos; a origem digitada é preservada.
export function calcularPrecoItem(quantidade,valor,origem){
 const q=Math.round(quantidade*1000);
 exigir(Number.isFinite(quantidade)&&quantidade>0&&quantidade<=9999&&Math.abs(quantidade*1000-q)<1e-6&&q>0,'Informe uma quantidade positiva, com até três casas decimais.');
 exigir(inteiro(valor)&&['unitario','total'].includes(origem),'Informe um valor positivo válido.');
 const arredondar=(n,d)=>Number((n+d/2n)/d);
 const unitario=origem==='total'?arredondar(BigInt(valor)*1000n,BigInt(q)):valor;
 const total=origem==='unitario'?arredondar(BigInt(q)*BigInt(valor),1000n):valor;
 exigir(inteiro(unitario,0)&&inteiro(total),'Valor do item fora do limite ou inferior a um centavo.');
 return {unitario,total,aproximado:origem==='total'&&BigInt(unitario)*BigInt(q)!==BigInt(total)*1000n};
}
export function valorItens(itens){
 exigir(Array.isArray(itens)&&itens.length>=1&&itens.length<=50,'Informe de 1 a 50 itens.');let total=0;
 for(const i of itens){
  exigir((i.unidade===undefined||['un','kg','g','L','mL','cx','pct','dz','fardo','bandeja','outro'].includes(i.unidade))&&texto(i.nome,100),'Confira os itens.');
  const informado=i.totalInformado!==undefined;
  const preco=calcularPrecoItem(i.quantidade,informado?i.totalInformado:i.unitario,informado?'total':'unitario');
  exigir(preco.unitario===i.unitario,'Valor unitário incompatível com o total informado.');
  total+=preco.total;
 }
 exigir(inteiro(total),'Total inválido.');return total;
}
export function criarObrigacoes(registros,base,d,id,hoje){
 exigir(!registros.some(x=>x.origem===id||x.id===id)&&texto(id,100),'Lançamento duplicado.');
 exigir(['compra','despesa'].includes(d.tipo)&&texto(d.descricao,120)&&dataValida(d.data)&&d.data<=hoje&&dataValida(d.vencimento)&&d.vencimento>=d.data,'Confira descrição e datas.');
 const b=beneficiarios(base).find(r=>r.chave===d.beneficiario&&r.ativo);exigir(b&&(d.tipo!=='compra'||b.secao==='fornecedores'),'Selecione um beneficiário ativo.');
 const c=base.categorias.find(r=>r.id===d.categoria&&r.ativo&&r.natureza==='Despesa'&&!r.paiId);exigir(c,'Selecione uma categoria de despesa.');
 const sub=d.subcategoria?base.categorias.find(r=>r.id===d.subcategoria&&r.ativo&&r.paiId===c.id&&r.natureza==='Despesa'):null;exigir(!d.subcategoria||sub,'Subcategoria inválida.');
 // Metadados fiscais opcionais, sem importação ou validação fiscal externa nesta etapa.
 let documentoCompra;
 if(d.documentoCompra!==undefined){
  const f=d.documentoCompra;
  exigir(d.tipo==='compra'&&f&&['sem','nf','cupom','recibo','outro'].includes(f.tipo)&&f.origem==='manual','Documento de compra inválido.');
  exigir(typeof f.numero==='string'&&f.numero.length<=80&&typeof f.serie==='string'&&f.serie.length<=10&&typeof f.chave==='string'&&typeof f.emissao==='string','Referência fiscal inválida.');
  exigir(!f.emissao||dataValida(f.emissao)&&f.emissao<=hoje,'Data de emissão inválida.');
  exigir(!f.chave||f.tipo==='nf'&&/^\d{44}$/.test(f.chave),'A chave NF-e deve conter 44 dígitos.');
  exigir(f.tipo==='nf'||!f.serie&&!f.chave,'Série e chave somente para nota fiscal.');
  exigir(f.tipo!=='sem'||!f.numero&&!f.serie&&!f.chave&&!f.emissao,'Limpe os dados do documento.');
  exigir(!f.chave||!registros.some(x=>x.documentoCompra?.chave===f.chave),'Esta chave de NF-e já está registrada na simulação.');
  documentoCompra={tipo:f.tipo,numero:f.numero.trim(),serie:f.serie.trim(),chave:f.chave,emissao:f.emissao,origem:'manual'};
 }
 const bruto=d.tipo==='compra'?valorItens(d.itens):d.valor;const desconto=d.desconto??0;exigir(inteiro(bruto)&&inteiro(desconto,0)&&desconto<bruto,'Valor ou desconto inválido.');const total=bruto-desconto;
 exigir(['unica','parcelada','mensal'].includes(d.repeticao),'Condição inválida.');exigir(d.tipo!=='compra'||d.repeticao!=='mensal','Compra não é despesa mensal.');
 let n=d.repeticao==='parcelada'?Number(d.parcelas):d.repeticao==='mensal'?12:1;
 exigir(Number.isInteger(n)&&n>=1&&n<=60&&(d.repeticao!=='parcelada'||n>=2),'Informe de 2 a 60 parcelas.');
 if(d.repeticao==='mensal'&&d.fim){exigir(dataValida(d.fim)&&d.fim>=d.vencimento,'Término inválido.');while(n>1&&mesSomado(d.vencimento,n-1)>d.fim)n--;}
 exigir(d.repeticao!=='parcelada'||total>=n,'Valor insuficiente para as parcelas.');
 const novos=Array.from({length:n},(_,i)=>({id:`${id}-${i+1}`,origem:id,tipo:d.tipo,descricao:d.descricao.trim(),documento:documentoCompra?documentoCompra.numero:String(d.documento||'').slice(0,80),...(documentoCompra?{documentoCompra:{...documentoCompra}}:{}),observacoes:String(d.observacoes||'').slice(0,300),beneficiario:b.chave,nomeBeneficiario:b.nome,categoria:c.id,nomeCategoria:c.nome,subcategoria:sub?.id||'',nomeSubcategoria:sub?.nome||'',data:d.data,vencimento:mesSomado(d.vencimento,i),valor:d.repeticao==='parcelada'?Math.floor(total/n)+(i<total%n?1:0):total,totalOrigem:total,itens:d.tipo==='compra'?d.itens.map(x=>({...x})):[],desconto,repeticao:d.repeticao,numero:i+1,quantidade:n,variavel:d.repeticao==='mensal'&&d.variavel===true,previsto:d.repeticao==='mensal'&&d.variavel===true,...(d.repeticao==='mensal'&&d.variavel===true?{valorPrevisto:total}:{}),pagamentos:[],cancelamento:null}));
 return [...novos,...registros];
}
export const baixado=x=>x.resumoConsulta?x.resumoConsulta.principal:x.pagamentos.filter(p=>!p.reversao).reduce((s,p)=>s+p.principal,0);
export const pago=x=>x.resumoConsulta?x.resumoConsulta.pago:x.pagamentos.filter(p=>!p.reversao).reduce((s,p)=>s+p.saida,0);
export const temHistoricoPagar=x=>x.resumoConsulta?x.resumoConsulta.historico>0:x.pagamentos.length>0;
export const saldo=x=>x.cancelamento?0:x.valor-baixado(x);
export function situacaoPagar(x,hoje){return x.cancelamento?'cancelado':saldo(x)===0?'pago':x.vencimento<hoje?'vencido':baixado(x)>0?'parcial':'pendente';}
function alterar(registros,id,fn){exigir(registros.some(x=>x.id===id),'Registro não encontrado.');return registros.map(x=>{if(x.id!==id)return x;exigir(!x.resumoConsulta,'Ação exige a obrigação canônica.');return fn(x);});}
export function liquidar(registros,base,id,d,hoje){return alterar(registros,id,x=>{exigir(!x.cancelamento&&!x.previsto&&saldo(x)>0,'Obrigação indisponível para pagamento. Confirme o valor previsto primeiro.');exigir(texto(d.id,100)&&!registros.some(y=>y.pagamentos.some(p=>p.id===d.id))&&dataValida(d.data)&&d.data>=x.data&&d.data<=hoje&&d.confirmado===true,'Confirme o pagamento e a data.');exigir(inteiro(d.principal)&&d.principal<=saldo(x)&&inteiro(d.juros,0)&&inteiro(d.multa,0)&&inteiro(d.desconto,0),'Confira valores e saldo.');const saida=d.principal+d.juros+d.multa-d.desconto;exigir(inteiro(saida,0)&&d.desconto<=d.principal+d.juros+d.multa,'Desconto inválido.');const conta=base.contas.find(r=>r.id===d.conta&&r.ativo);exigir(conta&&['Dinheiro','Pix','Débito','Boleto','Transferência','Outro'].includes(d.metodo),'Selecione conta de origem e método de saída.');return {...x,pagamentos:[...x.pagamentos,{...d,contaNome:conta.nome,saida,saldoAnterior:saldo(x),reversao:null}]};});}
// O saldo no momento da baixa preserva o significado histórico mesmo após reversões.
export function rotuloHistoricoPagamento(x,p){
 if(p.reversao)return 'Pagamento revertido';
 const antecipado=x.repeticao==='parcelada'&&p.data<x.vencimento;
 if(p.saldoAnterior===undefined)return antecipado?'Pagamento antecipado':'Pagamento registrado';
 if(p.principal<p.saldoAnterior)return antecipado?'Pagamento parcial antecipado':'Pagamento parcial';
 if(p.saldoAnterior<x.valor)return antecipado?'Quitação antecipada do saldo':'Quitação do saldo';
 return antecipado?'Pagamento antecipado':'Pagamento integral';
}
export function editarObrigacao(registros,id,d,hoje){return alterar(registros,id,x=>{exigir(!x.cancelamento&&!x.pagamentos.length,'Somente obrigação sem histórico de baixa pode ser editada.');exigir(texto(d.descricao,120)&&dataValida(d.vencimento)&&d.vencimento>=x.data&&inteiro(d.valor),'Confira descrição, vencimento e valor.');exigir(x.variavel||(x.tipo==='despesa'&&x.repeticao==='unica')||d.valor===x.valor,'Valores de compras e parcelas fixas preservam o total original.');return {...x,descricao:d.descricao.trim(),vencimento:d.vencimento,valor:d.valor,totalOrigem:x.repeticao==='unica'?d.valor:x.totalOrigem,previsto:false,...(x.variavel&&x.previsto?{valorPrevisto:x.valorPrevisto??x.valor,...(dataValida(hoje)?{confirmadoEm:hoje}:{})}:{})};});}
// A previsão de cada ocorrência é independente do desembolso e do valor confirmado.
export function compararPrevisao(x){
 if(!x.variavel||x.previsto||x.cancelamento||!inteiro(x.valorPrevisto))return null;
 const diferenca=x.valor-x.valorPrevisto;
 return {previsto:x.valorPrevisto,confirmado:x.valor,diferenca,percentual:diferenca/x.valorPrevisto*100};
}
export function previsoesFuturas(registros,id,hoje){
 const alvo=registros.find(x=>x.id===id);
 if(!alvo||alvo.serieEncerrada||alvo.repeticao!=='mensal'||!alvo.variavel)return [];
 return registros.filter(x=>x.origem===alvo.origem&&x.variavel&&x.previsto&&!x.cancelamento&&!temHistoricoPagar(x)&&x.vencimento>hoje);
}
export function atualizarPrevisaoFutura(registros,id,valor,hoje){
 exigir(dataValida(hoje)&&inteiro(valor),'Informe um valor previsto positivo válido.');
 const ids=new Set(previsoesFuturas(registros,id,hoje).map(x=>x.id));
 exigir(ids.size>0,'Não há previsões futuras disponíveis para alteração.');
 return registros.map(x=>ids.has(x.id)?{...x,valor,valorPrevisto:valor}:x);
}
// Complemento apenas da cópia usada no F12; nunca altera a base real.
export function prepararBaseSimulacaoPagar(base){
 let b=base;
 const idLivre=(secao,prefixo)=>{let id=prefixo,n=0;while(b[secao].some(x=>x.id===id))id=prefixo+'-'+(++n);return id;};
 const nomeLivre=(secao,nome,paiId='')=>{let candidato=nome,n=0;while(b[secao].some(x=>normalizar(x.nome)===normalizar(candidato)&&(secao!=='categorias'||(x.paiId||'')===paiId)))candidato=nome+' '+(++n);return candidato;};
 if(!b.fornecedores.some(x=>x.ativo&&normalizar(x.nome).includes('energia'))){
  b=salvarCadastro(b,'fornecedores',{...novoRascunho('fornecedores'),nome:nomeLivre('fornecedores','Concessionária de energia (simulação)'),tipoPessoa:'PJ'},idLivre('fornecedores','sim-energia-fornecedor'));
 }
 let c=b.categorias.find(x=>x.ativo&&!x.paiId&&x.natureza==='Despesa'&&normalizar(x.nome).includes('operacionais'));
 if(!c){const id=idLivre('categorias','sim-energia-categoria');b=salvarCadastro(b,'categorias',{...novoRascunho('categorias'),nome:nomeLivre('categorias','Despesas operacionais (simulação)')},id);c=b.categorias.find(x=>x.id===id);}
 if(!b.categorias.some(x=>x.ativo&&x.paiId===c.id&&x.natureza==='Despesa'&&normalizar(x.nome).includes('energia'))){
  b=salvarCadastro(b,'categorias',{...novoRascunho('categorias'),nome:nomeLivre('categorias','Energia elétrica (simulação)',c.id),paiId:c.id},idLivre('categorias','sim-energia-subcategoria'));
 }
 return b;
}
export function cancelarObrigacao(registros,id,motivo,hoje){return alterar(registros,id,x=>{exigir(!x.cancelamento&&baixado(x)===0&&texto(motivo,300)&&motivo.trim().length>=3,'Reverta pagamentos ativos e informe o motivo.');return {...x,cancelamento:{motivo:motivo.trim(),data:hoje}};});}
export function reverterPagamento(registros,id,pid,motivo,hoje){return alterar(registros,id,x=>{exigir(!x.cancelamento&&texto(motivo,300)&&motivo.trim().length>=3&&x.pagamentos.some(p=>p.id===pid&&!p.reversao),'Pagamento indisponível ou motivo inválido.');return {...x,pagamentos:x.pagamentos.map(p=>p.id===pid?{...p,reversao:{motivo:motivo.trim(),data:hoje}}:p)};});}
export function agendaPagar(registros,hoje){const r=Object.fromEntries(['aberto','vencido','hoje','semana'].map(k=>[k,{valor:0,quantidade:0}]));for(const x of registros){const v=saldo(x);if(!v)continue;const k=x.vencimento<hoje?'vencido':x.vencimento===hoje?'hoje':x.vencimento<=somarDias(hoje,7)?'semana':null;for(const a of k?['aberto',k]:['aberto']){r[a].valor+=v;r[a].quantidade++;}}return r;}
export function filtrarPagar(registros,hoje,f={}){const q=normalizar(f.busca);return registros.filter(x=>{const s=situacaoPagar(x,hoje),aberto=saldo(x)>0;return (!f.situacao||f.situacao==='todos'||(f.situacao==='aberto'?aberto:f.situacao==='hoje'?aberto&&x.vencimento===hoje:f.situacao==='semana'?aberto&&x.vencimento>hoje&&x.vencimento<=somarDias(hoje,7):f.situacao==='parcial'?aberto&&baixado(x)>0:s===f.situacao))&&(!f.tipo||x.tipo===f.tipo)&&(!f.beneficiario||x.beneficiario===f.beneficiario)&&(!f.categoria||x.categoria===f.categoria)&&(!f.subcategoria||x.subcategoria===f.subcategoria)&&(!f.inicio||x.vencimento>=f.inicio)&&(!f.fim||x.vencimento<=f.fim)&&(!q||normalizar(`${x.descricao} ${x.documento} ${x.documentoCompra?.chave||''} ${x.nomeBeneficiario} ${x.nomeCategoria} ${x.nomeSubcategoria}`).includes(q));}).sort((a,b)=>a.vencimento.localeCompare(b.vencimento)||a.id.localeCompare(b.id));}
export function simularPagar(base,hoje){let r=[];const bs=beneficiarios(base).filter(b=>b.ativo),cs=base.categorias.filter(c=>c.ativo&&c.natureza==='Despesa'&&!c.paiId),fs=bs.filter(b=>b.secao==='fornecedores'),ps=bs.filter(b=>b.secao==='pessoas'),conta=base.contas.find(c=>c.ativo);if(!bs.length||!cs.length)return r;for(let i=0;i<28;i++){const energia=i===7;if(energia&&!fs.some(x=>normalizar(x.nome).includes('energia')))continue;const compra=i%3===0&&fs.length>0,b=energia?(fs.find(x=>normalizar(x.nome).includes('energia'))):(compra?fs:ps.length?ps:bs)[i%(compra?fs.length:ps.length||bs.length)],c=cs.find(x=>normalizar(x.nome).includes(energia?'operacionais':compra?'insumos':i%2?'funcion':'operacionais'))||cs[i%cs.length];const sub=base.categorias.find(x=>x.ativo&&x.paiId===c.id&&(!energia||normalizar(x.nome).includes('energia')));const valor=energia?85000:8000+i*2750;const id=`sim-${i}`;r=criarObrigacoes(r,base,{tipo:compra?'compra':'despesa',descricao:energia?'Energia elétrica':compra?'Compra de insumos':i%2?'Vale / adiantamento':'Despesa operacional',beneficiario:b.chave,categoria:c.id,subcategoria:sub?.id||'',data:somarDias(hoje,-20),vencimento:somarDias(hoje,i-8),valor,itens:[{nome:'Mercadoria',quantidade:2,unitario:valor/2}],repeticao:i===0?'parcelada':!compra&&(i===4||i===7)?'mensal':'unica',parcelas:3,variavel:i===7,fim:i===4||i===7?mesSomado(somarDias(hoje,i-8),2):''},id,hoje);const x=r.find(x=>x.id===`${id}-1`);if(energia)r=editarObrigacao(r,x.id,{descricao:x.descricao,vencimento:x.vencimento,valor:92740},hoje);if(conta&&i%5===0&&!x.previsto)r=liquidar(r,base,x.id,{id:`baixa-${i}`,data:hoje,principal:i%10===0?Math.floor(x.valor/2):x.valor,juros:0,multa:0,desconto:0,conta:conta.id,metodo:'Pix',confirmado:true},hoje);else if(i%11===0)r=cancelarObrigacao(r,x.id,'Simulação de cancelamento',hoje);}return r;}
