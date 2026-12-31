/** Projeção descartável de leitura CEM. Os documentos CAP/CEM permanecem canônicos.
 * Atualização no MESMO commit das fontes; nenhuma reconciliação eventual/cron.
 * Um documento de totais por tenant, metadados mensais por dia, blocos de 64 eventos.
 */
import {FalhaPedido} from './operacao.mjs';
import {dataValida} from '../../../../apps/web/src/modules/financeiro/periodo.model.mjs';
import {saldoConta,filtrarMovimentacoes,resumoMovimentacoes,resumoTransferencias,extratoConta,deslocarDia} from '../../../../apps/web/src/modules/financeiro/contas-movimentacoes.model.mjs';
import {consultarExtrato} from '../../../../apps/web/src/modules/financeiro/extrato-financeiro.model.mjs';
export const TAM_BLOCO=64, TAM_PAGINA_CEM=10, MAX_BLOCOS_CONSULTA=240;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const exigir=(ok,m='Índice financeiro inconsistente. Operação bloqueada.',status=409)=>{if(!ok)throw new FalhaPedido(status,m,'cem_indice');};
const soma=(a,b)=>{const n=a+b;exigir(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&Number.isSafeInteger(n),'Valor financeiro fora do limite seguro.');return n;};
const p=(t,col,i)=>`estabelecimentos/${t}/${col}/${i}`;
const resumoPath=t=>p(t,'financeiroCemIndice','atual');
const mesPath=(t,m)=>p(t,'financeiroCemMeses',m);
const blocoPath=(t,d,n)=>p(t,'financeiroCemPaginas',`${d}-${String(n).padStart(6,'0')}`);
const estornoPath=(t,i)=>p(t,'financeiroCemEstornos',i);
const docBase=(t)=>({esquema:1,estabelecimentoId:t});
const docValido=(d,t)=>d?.esquema===1&&d.estabelecimentoId===t;
const rev=d=>d?.revisao??0;
const revisaoValida=(d,t)=>!d||docValido(d,t)&&Number.isSafeInteger(d.revisao)&&d.revisao>0;
const ordenar=(a,b)=>a.localeCompare(b);
function pares(a){exigir(Array.isArray(a)&&a.length<=200&&a.every(x=>Array.isArray(x)&&x.length===2&&id(x[0])&&Number.isSafeInteger(x[1]))&&new Set(a.map(x=>x[0])).size===a.length);return new Map(a);}
// Pares de totais são armazenados como JSON, pois Firestore não suporta arrays diretamente aninhados.
const serializar=m=>[...m.entries()].sort(([a],[b])=>ordenar(a,b));
function lerJson(s){exigir(typeof s==='string'&&s.length<=400000);try{return JSON.parse(s);}catch{throw new FalhaPedido(409,'Índice financeiro inválido.','cem_indice');}}
function tamanho(d){exigir(new TextEncoder().encode(JSON.stringify(d)).length<450000,'Bloco financeiro excedeu limite preventivo.');return d;}
async function lerLotes(tx,paths){const r=[];for(let i=0;i<paths.length;i+=40)r.push(...await tx.ler(paths.slice(i,i+40)));return r;}
export async function lerIndiceCem(tx,t,cap,cem){
 exigir(revisaoValida(cap,t)&&revisaoValida(cem,t));const [d]=await tx.ler([resumoPath(t)]);
 if(!d){
  // Não inicializar saldos silenciosamente sobre histórico pré-existente.
  const a=await tx.listarRazaoCem(t,'financeiroPagarMovimentos',1),b=await tx.listarRazaoCem(t,'financeiroCemMovimentos',1);
  exigir(!a.length&&!b.length&&!cem,'Histórico anterior sem índice. Necessária migração auditada antes de operar.',503);
  return {...docBase(t),revisao:0,capRev:rev(cap),cemRev:rev(cem),totais:'[]',meses:[]};
 }
 exigir(docValido(d,t)&&Number.isSafeInteger(d.revisao)&&d.revisao>0&&d.capRev===rev(cap)&&d.cemRev===rev(cem),'Índice financeiro desatualizado. Operação bloqueada para conciliação.',503);
 pares(lerJson(d.totais));exigir(Array.isArray(d.meses)&&d.meses.length<=1200&&d.meses.every(m=>typeof m==='string'&&/^\d{4}-\d{2}$/.test(m)&&dataValida(m+'-01'))&&new Set(d.meses).size===d.meses.length);return d;
}
export function baseIndice(contas,hoje,indice,cadRev=0){
 const deltas=pares(lerJson(indice.totais)),ids=new Set(contas.map(c=>c.id));exigir([...deltas.keys()].every(i=>ids.has(i)),'Conta vinculada ausente do cadastro.');
 const saldosAtuais=Object.fromEntries(contas.map(c=>{exigir(c.dataReferencia<=hoje||!deltas.has(c.id),'Movimento anterior à referência da conta.');return [c.id,c.dataReferencia>hoje?0:soma(c.saldoInicialCentavos,deltas.get(c.id)??0)];}));
 Object.values(saldosAtuais).reduce(soma,0);
 return {contas,movimentos:[],hoje,sequencia:1,saldosAtuais,versao:JSON.stringify([indice.revisao,cadRev,hoje])};
}
function decodificarMes(d,t,m){
 exigir(docValido(d,t)&&d.mes===m);const dias=lerJson(d.dias);exigir(dias&&typeof dias==='object'&&!Array.isArray(dias)&&Object.keys(dias).length<=31);
 for(const [dia,x] of Object.entries(dias)){exigir(dataValida(dia)&&dia.slice(0,7)===m&&Number.isSafeInteger(x?.n)&&x.n>0);pares(x.deltas);}return dias;
}
function validarMov(m,contas,hoje){
 exigir(m&&id(m.id)&&dataValida(m.data)&&m.data<=hoje&&['entrada','saida','transferencia','ajuste','estorno'].includes(m.tipo)&&['manual','pagar','receber','transferencia','ajuste','estorno'].includes(m.origem)&&typeof m.descricao==='string'&&m.descricao.length<=300&&typeof m.registradoPor==='string'&&m.registradoPor.length<=128&&(m.estornoDe===null||id(m.estornoDe))&&Array.isArray(m.entradas)&&m.entradas.length>=1&&m.entradas.length<=2&&new Set(m.entradas.map(e=>e.contaId)).size===m.entradas.length&&m.entradas.every(e=>id(e.contaId)&&Number.isSafeInteger(e.centavos)&&e.centavos!==0&&contas.some(c=>c.id===e.contaId&&c.dataReferencia<=m.data)));
 exigir(m.entradas.length!==2||m.entradas[0].centavos===-m.entradas[1].centavos);exigir(m.tipo!=='transferencia'||m.entradas.length===2);
}
function lerBloco(d,t,dia,n,contas,hoje){exigir(docValido(d,t)&&d.dia===dia&&d.indice===n);const ms=lerJson(d.registros);exigir(Array.isArray(ms)&&ms.length>0&&ms.length<=TAM_BLOCO);for(const m of ms){validarMov(m,contas,hoje);exigir(m.data===dia&&typeof m.ordem==='string'&&/^\d{16}$/.test(m.ordem));}return ms;}
async function mesesPara(tx,t,indice,inicio,fim){const meses=indice.meses.filter(m=>m>=inicio.slice(0,7)&&m<=fim.slice(0,7));const ds=await lerLotes(tx,meses.map(m=>mesPath(t,m)));return Object.assign({},...ds.map((d,i)=>decodificarMes(d,t,meses[i])));}
function saldoEmDias(base,contaId,ate,dias){
 const conta=base.contas.find(c=>c.id===contaId);exigir(conta,'Conta não encontrada.',400);if(ate<conta.dataReferencia)return 0;
 if(ate>=base.hoje)return base.saldosAtuais[contaId];
 let saldo=base.saldosAtuais[contaId];for(const [dia,d] of Object.entries(dias))if(dia>ate)saldo=soma(saldo,-(pares(d.deltas).get(contaId)??0));return saldo;
}
export async function saldoIndiceNaData(tx,t,indice,base,contaId,ate){return saldoEmDias(base,contaId,ate,await mesesPara(tx,t,indice,ate,base.hoje));}

// Preparar projeção para uma única mutação canônica (CAP ou CEM). Controle de
// revisões impede que desligar o indexador ou restaurar uma fonte passe despercebido.
export async function prepararIndiceCem(tx,t,alteracoes,capAntes,cemAntes,cad,hoje){
 const indice=await lerIndiceCem(tx,t,capAntes,cemAntes),b=`estabelecimentos/${t}/`;
 const capNovo=alteracoes.find(w=>w.path===b+'financeiroPagarControle/atual')?.dados??capAntes;
 const cemNovo=alteracoes.find(w=>w.path===b+'financeiroCemControle/atual')?.dados??cemAntes;
 const fonte=alteracoes.filter(w=>w.path.startsWith(b+'financeiroPagarMovimentos/')||w.path.startsWith(b+'financeiroCemMovimentos/'));
 exigir(fonte.length<=1&&((rev(capNovo)===rev(capAntes)+1&&rev(cemNovo)===rev(cemAntes))||(rev(cemNovo)===rev(cemAntes)+1&&rev(capNovo)===rev(capAntes))));
 exigir(!cad||docValido(cad,t)&&cad.secao==='contas'&&Array.isArray(cad.registros));
 const contas=(cad?.registros??[]).map(c=>({id:c.id,dataReferencia:c.dataReferencia,saldoInicialCentavos:c.saldoInicialCentavos}));
 exigir(contas.length<=200&&contas.every(c=>id(c.id)&&dataValida(c.dataReferencia)&&Number.isSafeInteger(c.saldoInicialCentavos))&&new Set(contas.map(c=>c.id)).size===contas.length);
 const novo={...indice,revisao:soma(indice.revisao,1),capRev:rev(capNovo),cemRev:rev(cemNovo)};const writes=[];
 if(fonte.length){const w=fonte[0],d=w.dados,docId=w.path.split('/').at(-1);let m;
  if(w.path.startsWith(b+'financeiroPagarMovimentos/')){
   exigir(docValido(d,t)&&['saida','reversao-saida'].includes(d.natureza)&&id(d.pagamentoId)&&id(d.contaId)&&Number.isSafeInteger(d.saidaCentavos)&&d.saidaCentavos>=0);
   if(d.saidaCentavos){const r=d.natureza==='reversao-saida';if(r){const [original]=await tx.ler([p(t,'financeiroPagarMovimentos',d.pagamentoId)]);exigir(docValido(original,t)&&original.natureza==='saida'&&original.pagamentoId===d.pagamentoId&&original.obrigacaoId===d.obrigacaoId&&original.contaId===d.contaId&&original.saidaCentavos===d.saidaCentavos&&original.data<=d.data);}else exigir(d.pagamentoId===docId);
    m={id:'cap_'+docId,tipo:r?'estorno':'saida',origem:'pagar',descricao:(r?'Reversão de pagamento · ':'Pagamento · ')+d.obrigacaoId,data:d.data,entradas:[{contaId:d.contaId,centavos:(r?1:-1)*d.saidaCentavos}],registradoPor:'Contas a pagar',estornoDe:r?'cap_'+d.pagamentoId:null};}
  }else{exigir(docValido(d,t)&&d.movimento?.id==='cem_'+docId);m=d.movimento;}
  if(m){m={...m,ordem:String(novo.revisao).padStart(16,'0')};validarMov(m,contas,hoje);
   const mes=m.data.slice(0,7),mp=mesPath(t,mes),[md]=await tx.ler([mp]);exigir(Boolean(md)===indice.meses.includes(mes));const dias=md?decodificarMes(md,t,mes):{};
   const dia=dias[m.data]??{n:0,deltas:[]},n=Math.floor(dia.n/TAM_BLOCO),bp=blocoPath(t,m.data,n),[bd]=await tx.ler([bp]);
   const ms=bd?lerBloco(bd,t,m.data,n,contas,hoje):[];exigir(ms.length===dia.n%TAM_BLOCO&&Boolean(bd)===(ms.length>0));
   const totais=pares(lerJson(indice.totais)),deltas=pares(dia.deltas);for(const e of m.entradas){totais.set(e.contaId,soma(totais.get(e.contaId)??0,e.centavos));deltas.set(e.contaId,soma(deltas.get(e.contaId)??0,e.centavos));}
   novo.totais=JSON.stringify(serializar(totais));novo.meses=[...new Set([...indice.meses,mes])].sort();exigir(novo.meses.length<=1200);baseIndice(contas,hoje,novo);
   dias[m.data]={n:soma(dia.n,1),deltas:serializar(deltas)};
   writes.push({path:mp,dados:tamanho({...docBase(t),mes,dias:JSON.stringify(dias)})},{path:bp,dados:tamanho({...docBase(t),dia:m.data,indice:n,registros:JSON.stringify([...ms,m])})});
   if(m.estornoDe){const ep=estornoPath(t,m.estornoDe),[ed]=await tx.ler([ep]);exigir(!ed,'Movimentação já estornada.');writes.push({path:ep,dados:{...docBase(t),original:m.estornoDe,estorno:m.id}});}
  }
 }
 writes.push({path:resumoPath(t),dados:tamanho(novo)});return writes;
}
export async function marcarEstornados(tx,t,ms){const orig=ms.filter(m=>m.tipo!=='estorno'),docs=await lerLotes(tx,orig.map(m=>estornoPath(t,m.id)));const est=new Set();docs.forEach((d,i)=>{if(d){exigir(docValido(d,t)&&d.original===orig[i].id&&id(d.estorno));est.add(d.original);}});return ms.map(m=>({...m,estornado:est.has(m.id)}));}
// Leitura única dos blocos já validados; sem segunda projeção ou saldo paralelo.
async function lerFaixaIndice(tx,t,indice,base,inicio,fim,ateDias=fim){
 const dias=await mesesPara(tx,t,indice,inicio,ateDias),lista=Object.entries(dias).filter(([d])=>d>=inicio&&d<=fim).sort(([a],[b])=>ordenar(a,b));
 const quantidade=lista.reduce((s,[,d])=>s+Math.ceil(d.n/TAM_BLOCO),0);exigir(quantidade<=MAX_BLOCOS_CONSULTA,'Período muito volumoso. Reduza o intervalo para consultar com segurança.',400);
 const chaves=lista.flatMap(([d,x])=>Array.from({length:Math.ceil(x.n/TAM_BLOCO)},(_,n)=>({d,n,total:x.n}))),docs=await lerLotes(tx,chaves.map(x=>blocoPath(t,x.d,x.n)));
 const movimentos=[],ids=new Set(),totaisDia=new Map();for(const [i,c] of chaves.entries()){const ms=lerBloco(docs[i],t,c.d,c.n,base.contas,base.hoje);exigir(ms.length===Math.min(TAM_BLOCO,c.total-c.n*TAM_BLOCO));const mapa=totaisDia.get(c.d)??new Map();for(const m of ms){exigir(!ids.has(m.id));ids.add(m.id);for(const e of m.entradas)mapa.set(e.contaId,soma(mapa.get(e.contaId)??0,e.centavos));movimentos.push(m);}totaisDia.set(c.d,mapa);}
 for(const [d,x] of lista)exigir(JSON.stringify(serializar(totaisDia.get(d)??new Map()))===JSON.stringify(serializar(pares(x.deltas))),'Totais do índice divergem do histórico.');
 return {dias,movimentos};
}
export async function lerMovimentosConciliacao(tx,t,indice,base,inicio,fim){
 exigir(dataValida(inicio)&&dataValida(fim)&&inicio<=fim&&fim<=base.hoje,'Período inválido.',400);
 const {movimentos}=await lerFaixaIndice(tx,t,indice,base,inicio,fim);
 exigir(movimentos.length<=1000,'Período excede 1.000 movimentos. Reduza o intervalo.',400);
 return movimentos;
}
export async function consultarPaginaIndice(tx,t,indice,base,f,pagina,modo){
 exigir(dataValida(f.inicio)&&dataValida(f.fim)&&f.inicio<=f.fim&&f.fim<=base.hoje,'Período inválido.',400);
 const conta=f.contaId?base.contas.find(c=>c.id===f.contaId):null;exigir(!f.contaId||conta,'Conta não encontrada.',400);exigir(modo!=='extrato'||conta&&f.inicio>=conta.dataReferencia,'Período anterior à referência.',400);
 const {dias,movimentos}=await lerFaixaIndice(tx,t,indice,base,f.inicio,f.fim,conta?base.hoje:f.fim);
 let saldoAnterior=null,saldoFinal=null,escopo={...base,movimentos};
 if(conta){const anterior=deslocarDia(f.inicio,-1);saldoAnterior=f.inicio===conta.dataReferencia?conta.saldoInicialCentavos:saldoEmDias(base,conta.id,anterior,dias);saldoFinal=saldoEmDias(base,conta.id,f.fim,dias);escopo={...escopo,abertura:{inicio:f.inicio,fim:f.fim,valores:{[conta.id]:f.inicio<=conta.dataReferencia?conta.saldoInicialCentavos:saldoAnterior}}};}
 // Garantir que os totais brutos e saldos intermediários não ultrapassem inteiros seguros.
 let credito=0,debito=0;for(const m of movimentos)for(const e of m.entradas){if(e.centavos>0)credito=soma(credito,e.centavos);else debito=soma(debito,-e.centavos);}
 if(conta){let saldo=escopo.abertura.valores[conta.id];for(const m of filtrarMovimentacoes(escopo,{contaId:conta.id}).reverse())for(const e of m.entradas)if(e.contaId===conta.id)saldo=soma(saldo,e.centavos);exigir(f.fim<conta.dataReferencia||saldo===saldoFinal,'Saldo acumulado diverge do período.');}
 if(modo==='extrato'){
  const dados=consultarExtrato(escopo,conta.id,f);exigir(dados&&dados.saldoFinal===saldoFinal);const total=dados.linhas.length,pag=Math.min(pagina,Math.max(0,Math.ceil(total/TAM_PAGINA_CEM)-1));const linhas=dados.linhas.slice(pag*TAM_PAGINA_CEM,(pag+1)*TAM_PAGINA_CEM),marcados=await marcarEstornados(tx,t,linhas.map(l=>l.movimento));return {base,total,pagina:pag,extrato:{...dados,linhas:linhas.map((l,i)=>({...l,movimento:marcados[i]}))}};
 }
 const filtrados=filtrarMovimentacoes(escopo,{...f,transferencias:modo==='transferencias'}),total=filtrados.length,pag=Math.min(pagina,Math.max(0,Math.ceil(total/TAM_PAGINA_CEM)-1));const ms=await marcarEstornados(tx,t,filtrados.slice(pag*TAM_PAGINA_CEM,(pag+1)*TAM_PAGINA_CEM));
 const saldos=conta?extratoConta(escopo,conta.id).filter(l=>ms.some(m=>m.id===l.id)):[];
 return {base,total,pagina:pag,movimentos:ms,resumo:resumoMovimentacoes(escopo,filtrados,f.contaId),transferencias:resumoTransferencias(filtrados),saldoAnterior,saldoFinal,saldos};
}

/** Planejamento puro de reconstrução, NÃO grava dados. Recebe razão validado
 * pelas fontes canônicas e controles da mesma fotografia. A publicação deverá
 * congelar escritas, auditar e verificar a projeção antes de abrir o portão. */
export function planejarIndiceCem(t,base,cap,cem){
 exigir(id(t)&&revisaoValida(cap,t)&&revisaoValida(cem,t));const totalRevisoes=soma(rev(cap),rev(cem));
 exigir(base.movimentos.length<=totalRevisoes,'Histórico maior que os controles.');
 const tempo=m=>{const v=m.ordem,match=typeof v==='string'&&/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?Z$/.exec(v);exigir(match&&Number.isFinite(Date.parse(v)),'Histórico sem timestamp canônico válido.');return match[1]+'.'+(match[2]??'').padEnd(9,'0')+'Z';};
 const ordenados=base.movimentos.map(m=>({m,tempo:tempo(m)})).sort((a,b)=>ordenar(a.m.data,b.m.data)||ordenar(a.tempo,b.tempo)||ordenar(a.m.id,b.m.id));
 const indice={...docBase(t),revisao:Math.max(1,totalRevisoes),capRev:rev(cap),cemRev:rev(cem),totais:'[]',meses:[]};
 const totais=new Map(),dias=new Map(),msIds=new Set(),estornos=new Set(),writes=[];
 for(const [i,{m:original}] of ordenados.entries()){
  const {estornado,...m}=original;m.ordem=String(i+1).padStart(16,'0');validarMov(m,base.contas,base.hoje);exigir(!msIds.has(m.id));msIds.add(m.id);
  const d=dias.get(m.data)??{deltas:new Map(),registros:[]};for(const e of m.entradas){d.deltas.set(e.contaId,soma(d.deltas.get(e.contaId)??0,e.centavos));totais.set(e.contaId,soma(totais.get(e.contaId)??0,e.centavos));}d.registros.push(m);dias.set(m.data,d);
  if(m.estornoDe){exigir(!estornos.has(m.estornoDe));estornos.add(m.estornoDe);writes.push({path:estornoPath(t,m.estornoDe),dados:{...docBase(t),original:m.estornoDe,estorno:m.id}});}
 }
 const meses=new Map();for(const [dia,d] of dias){const mes=dia.slice(0,7),meta=meses.get(mes)??{};meta[dia]={n:d.registros.length,deltas:serializar(d.deltas)};meses.set(mes,meta);
  for(let i=0;i<d.registros.length;i+=TAM_BLOCO){const n=i/TAM_BLOCO;writes.push({path:blocoPath(t,dia,n),dados:tamanho({...docBase(t),dia,indice:n,registros:JSON.stringify(d.registros.slice(i,i+TAM_BLOCO))})});}
 }
 exigir([...estornos].every(x=>msIds.has(x)));indice.totais=JSON.stringify(serializar(totais));indice.meses=[...meses.keys()].sort();exigir(indice.meses.length<=1200);
 for(const [mes,dias] of meses)writes.push({path:mesPath(t,mes),dados:tamanho({...docBase(t),mes,dias:JSON.stringify(dias)})});
 writes.push({path:resumoPath(t),dados:tamanho(indice)});
 const saldos=baseIndice(base.contas,base.hoje,indice).saldosAtuais;
 for(const c of base.contas)exigir(saldos[c.id]===saldoConta(base,c.id),'Reconstrução diverge do razão canônico.');
 return {writes,manifesto:{movimentos:ordenados.length,documentos:writes.length,meses:indice.meses.length,saldos,capRev:indice.capRev,cemRev:indice.cemRev}};
}

// Fotografia diária confiável para o portão de contingência. Planejamento puro:
// o publicador deverá gravar estes documentos e conferir o manifesto sob barreira.
export async function planejarHistoricoCem(tx,t,indice,base,head,aplicado,versao){
 exigir(Number.isSafeInteger(versao)&&versao>=2&&(head?.ordem??0)===(aplicado?.ordem??0)&&(head?.ultimoId??'')===(aplicado?.ultimoId??''),'Diário ainda não recuperado.');
 exigir(base.contas.length>0&&base.contas.every(c=>dataValida(c.dataReferencia)&&c.dataReferencia<=base.hoje),'Referência de conta incompatível.');
 const inicio=base.contas.map(c=>c.dataReferencia).sort()[0],dias=await mesesPara(tx,t,indice,inicio,base.hoje);
 const saldos={...base.saldosAtuais},meses=new Map();
 for(let dia=base.hoje,n=0;dia>=inicio;dia=deslocarDia(dia,-1)){
  exigir(++n<=36600,'Histórico excede limite de provisão.');
  const mes=dia.slice(0,7),m=meses.get(mes)??{};
  for(const c of base.contas){
   if(dia<c.dataReferencia)continue;
   (m[c.id]??={})[dia]=saldos[c.id];
  }
  meses.set(mes,m);
  const deltas=dias[dia]?pares(dias[dia].deltas):new Map();
  for(const c of base.contas){
   if(dia<c.dataReferencia){exigir(!deltas.has(c.id));continue;}
   saldos[c.id]=soma(saldos[c.id],-(deltas.get(c.id)??0));
   if(dia===c.dataReferencia)exigir(saldos[c.id]===c.saldoInicialCentavos,'Saldo inicial diverge da fotografia histórica.');
  }
 }
 const ordemBase=head?.ordem??0,ultimoIdBase=head?.ultimoId??'';
 const writes=[...meses].map(([mes,saldos])=>({path:p(t,'financeiroContingenciaCemHistorico',versao+'_'+mes),dados:tamanho({esquema:1,estabelecimentoId:t,versao,ordemBase,mes,saldos})}));
 return {config:{historico:true,versaoHistorico:versao,ordemBase,ultimoIdBase,diaBase:base.hoje},writes,manifesto:{inicio,fim:base.hoje,documentos:writes.length,capRev:indice.capRev,cemRev:indice.cemRev,ordemBase}};
}
