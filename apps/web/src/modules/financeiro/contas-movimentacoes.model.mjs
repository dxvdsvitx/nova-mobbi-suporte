import {criarSimulacaoCadastros,centavos,normalizar} from './cadastros.model.mjs';
// Etapa 1: razão exclusivamente fictício, sem persistência ou acesso ao backend.
export const PERMISSOES_MOVIMENTACOES_PREVISTAS=Object.freeze([
 ['financeiro.movimentacoes.consultar','Consultar contas e movimentações'],
 ['financeiro.movimentacoes.lancar','Registrar entradas e saídas avulsas'],
 ['financeiro.movimentacoes.transferir','Registrar transferências entre contas'],
 ['financeiro.movimentacoes.ajustar','Registrar ajustes de saldo'],
 ['financeiro.movimentacoes.estornar','Estornar movimentações manuais']
]);
export const TIPOS={entrada:'Entrada',saida:'Saída',transferencia:'Transferência',ajuste:'Ajuste de saldo',estorno:'Estorno'};
// Seleção inicial da ação de cadastro: nunca redireciona para um tipo de outra operação.
export function tipoInicialOperacao(operacao,podeTipo){
 const tipos=operacao==='transferencia'?['transferencia']:operacao==='movimentacao'?['entrada','saida','ajuste']:[];
 return tipos.find(podeTipo)??null;
}
export const ORIGENS={manual:'Lançamento manual',pagar:'Contas a pagar',receber:'Contas a receber',transferencia:'Transferência interna',ajuste:'Ajuste de saldo',estorno:'Estorno'};
export function diaLocal(){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Rio_Branco',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
export function deslocarDia(d,n){const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);}
function diaValido(d){return typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;}
export function criarSimulacaoMovimentacoes(hoje=diaLocal()){
 const contas=criarSimulacaoCadastros().contas.map(c=>({id:c.id,nome:c.nome,tipo:c.tipoConta,instituicao:c.instituicao,ativo:c.ativo,saldoInicialCentavos:c.saldoInicialCentavos,dataReferencia:deslocarDia(hoje,-60)}));
 const movimentos=[];
 const add=(tipo,origem,descricao,dias,entradas)=>movimentos.push({id:'sim-'+(movimentos.length+1),tipo,origem,descricao,data:deslocarDia(hoje,-dias),entradas,registradoPor:'Responsável (simulação)',estornoDe:null});
 for(let i=0;i<7;i++){
  add('entrada','receber',`Recebimentos de pedidos · lote ${i+1}`,18-i*2,[{contaId:'a2',centavos:18500+i*2300}]);
  add('saida','pagar',['Compra de insumos','Embalagens','Energia elétrica','Distribuidora de bebidas','Manutenção','Fornecedor de carnes','Material de limpeza'][i],17-i*2,[{contaId:'a1',centavos:-(7200+i*1300)}]);
 }
 add('transferencia','transferencia','Reforço de conta para pagamentos',3,[{contaId:'a2',centavos:-50000},{contaId:'a1',centavos:50000}]);
 add('entrada','manual','Reforço de caixa',2,[{contaId:'a3',centavos:10000}]);
 add('saida','manual','Retirada de numerário',1,[{contaId:'a3',centavos:-4500}]);
 add('ajuste','ajuste','Conferência de numerário',0,[{contaId:'a4',centavos:1500}]);
 return {contas,movimentos,hoje,sequencia:movimentos.length+1};
}
export function saldoConta(base,id,ate=base.hoje){const c=base.contas.find(x=>x.id===id);if(!c)throw Error('Conta não encontrada.');if(ate<c.dataReferencia)return 0;if(ate===base.hoje&&base.saldosAtuais&&Object.hasOwn(base.saldosAtuais,id))return base.saldosAtuais[id];if(base.saldosNaData?.data===ate&&Object.hasOwn(base.saldosNaData.valores,id))return base.saldosNaData.valores[id];if(base.saldosAtuais&&!Object.hasOwn(base.abertura?.valores??{},id))throw Error('Saldo fora do intervalo carregado.');const abertura=base.abertura&&Object.hasOwn(base.abertura.valores,id)?base.abertura.valores[id]:c.saldoInicialCentavos;if(base.abertura&&(ate<deslocarDia(base.abertura.inicio,-1)||ate>base.abertura.fim))throw Error('Saldo fora do intervalo carregado.');return abertura+base.movimentos.filter(m=>m.data>=c.dataReferencia&&m.data<=ate).flatMap(m=>m.entradas).filter(e=>e.contaId===id).reduce((s,e)=>s+e.centavos,0);}
export function estornado(base,id){return base.movimentos.some(m=>m.estornoDe===id||m.id===id&&m.estornado===true);}
export function podeEstornar(base,m){return Boolean(m&&['manual','transferencia','ajuste'].includes(m.origem)&&!m.estornado&&!estornado(base,m.id));}
export function registrarMovimentacao(base,d){
 const {tipo,data,contaId,destinoId}=d,descricao=String(d.descricao??'').trim();
 if(!['entrada','saida','transferencia','ajuste'].includes(tipo))throw Error('Tipo inválido.');
 if(descricao.length<3||descricao.length>160)throw Error('Informe uma descrição ou justificativa de 3 a 160 caracteres.');
 if(!diaValido(data)||data>base.hoje)throw Error('Informe uma data válida, até hoje.');
 const conta=base.contas.find(c=>c.id===contaId&&c.ativo);if(!conta||data<conta.dataReferencia)throw Error('Selecione uma conta ativa e uma data a partir da referência.');
 const valor=centavos(d.valor);if(!Number.isSafeInteger(valor)||valor<=0)throw Error('Informe um valor maior que zero.');
 if(tipo==='ajuste'&&!['entrada','saida'].includes(d.direcao))throw Error('Selecione a direção do ajuste.');
 const saida=tipo==='saida'||tipo==='transferencia'||tipo==='ajuste'&&d.direcao==='saida';
 const entradas=[{contaId,centavos:saida?-valor:valor}];
 if(tipo==='transferencia'){
  const destino=base.contas.find(c=>c.id===destinoId&&c.ativo);if(!destino||destinoId===contaId||data<destino.dataReferencia)throw Error('Selecione outra conta ativa com data de referência válida.');
  if(Math.min(saldoConta(base,contaId,data),saldoConta(base,contaId))<valor)throw Error('Saldo insuficiente na conta de origem para esta transferência.');
  entradas.push({contaId:destinoId,centavos:valor});
 }
 const m={id:'sim-'+base.sequencia,tipo,origem:tipo==='transferencia'||tipo==='ajuste'?tipo:'manual',descricao,data,entradas,registradoPor:'Responsável (simulação)',estornoDe:null};
 return {...base,sequencia:base.sequencia+1,movimentos:[...base.movimentos,m]};
}
export function estornarMovimentacao(base,id,motivo){const m=base.movimentos.find(x=>x.id===id);if(!podeEstornar(base,m))throw Error('Movimentação não pode ser estornada aqui.');const descricao=String(motivo??'').trim();if(descricao.length<3||descricao.length>160)throw Error('Informe uma justificativa de 3 a 160 caracteres.');return {...base,sequencia:base.sequencia+1,movimentos:[...base.movimentos,{id:'sim-'+base.sequencia,tipo:'estorno',origem:'estorno',descricao,data:base.hoje,entradas:m.entradas.map(e=>({...e,centavos:-e.centavos})),registradoPor:'Responsável (simulação)',estornoDe:id}]};}
export function filtrarMovimentacoes(base,f={}){return base.movimentos.filter(m=>(!f.contaId||m.entradas.some(e=>e.contaId===f.contaId))&&(!f.tipo||m.tipo===f.tipo)&&(!f.origem||m.origem===f.origem)&&(!f.inicio||m.data>=f.inicio)&&(!f.fim||m.data<=f.fim)&&(!f.transferencias||m.tipo==='transferencia'||m.tipo==='estorno'&&m.entradas.length===2)&&(!f.busca||normalizar([m.descricao,m.id,TIPOS[m.tipo],ORIGENS[m.origem],...m.entradas.map(e=>base.contas.find(c=>c.id===e.contaId)?.nome)].join(' ')).includes(normalizar(f.busca)))).sort((a,b)=>b.data.localeCompare(a.data)||(a.ordem!==undefined||b.ordem!==undefined?String(b.ordem??'').localeCompare(String(a.ordem??''))||b.id.localeCompare(a.id):Number(b.id.split('-').at(-1))-Number(a.id.split('-').at(-1))));}
// Extrato: saldo por lançamento é apurado antes dos filtros, incluindo contrapartidas e estornos.
export function extratoConta(base,id){const c=base.contas.find(x=>x.id===id);if(!c)return [];if(base.saldosAtuais&&!Object.hasOwn(base.abertura?.valores??{},id))throw Error('Extrato fora do intervalo carregado.');let saldo=base.abertura&&Object.hasOwn(base.abertura.valores,id)?base.abertura.valores[id]:c.saldoInicialCentavos;return filtrarMovimentacoes(base,{contaId:id,inicio:c.dataReferencia,fim:base.hoje}).reverse().map(m=>{const valor=m.entradas.filter(e=>e.contaId===id).reduce((s,e)=>s+e.centavos,0);saldo+=valor;return {id:m.id,valorCentavos:valor,saldoCentavos:saldo};}).reverse();}
export function resumoMovimentacoes(base,movimentos,contaId=''){let entradas=0,saidas=0;for(const m of movimentos){if(!contaId&&(m.tipo==='transferencia'||m.tipo==='estorno'&&m.entradas.length===2))continue;for(const e of m.entradas){if(contaId&&e.contaId!==contaId)continue;if(e.centavos>0)entradas+=e.centavos;else saidas-=e.centavos;}}return {entradas,saidas,liquido:entradas-saidas};}

// Resumo do conjunto filtrado: estornos reduzem o líquido, sem contar como novas transferências.
export function resumoTransferencias(movimentos){let quantidade=0,liquido=0;const contas=new Set();for(const m of movimentos){if(m.entradas.length!==2||!['transferencia','estorno'].includes(m.tipo))continue;const valor=Math.abs(m.entradas[0].centavos);if(m.tipo==='transferencia'){quantidade++;liquido+=valor;}else liquido-=valor;for(const e of m.entradas)contas.add(e.contaId);}return {quantidade,liquido,contas:contas.size};}
