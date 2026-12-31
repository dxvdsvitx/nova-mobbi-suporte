// Modelo puro compartilhado entre Web e Worker; sem SDK ou rede.
export const TIPOS_PESSOA=['PF','PJ'];
const documentoLimpo=v=>String(v??'').replace(/[.\/\s-]/g,'').toUpperCase();
const tipoDocumento=v=>/^\d{11}$/.test(documentoLimpo(v))?'PF':/^[A-Z0-9]{12}\d{2}$/.test(documentoLimpo(v))?'PJ':'';
// Dados antigos sem evidência permanecem pendentes, nunca inferir pelo nome.
export function tipoPessoaRegistro(r){if(TIPOS_PESSOA.includes(r?.tipoPessoa))return r.tipoPessoa;const t=tipoDocumento(r?.documento);return r?.papeis?.includes('Funcionário')?(t==='PJ'?'':'PF'):t;}
export const PAPEIS=['Funcionário','Beneficiário','Cliente','Pagador','Prestador de serviços'];
export const TIPOS_CONTA=['Conta bancária','Caixa físico','Cofre','Carteira digital'];
export const METODOS=['Dinheiro','Pix','Débito','Crédito','Boleto','Transferência','Voucher','Repasse de delivery','Outro'];
export const NATUREZAS=['Despesa','Receita'];
export const vazioCadastros=()=>({fornecedores:[],pessoas:[],categorias:[],contas:[],'formas-de-pagamento':[]});
export const normalizar=v=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').trim().replace(/\s+/g,' ').toLowerCase();
export function centavos(v,negativo=false){const s=String(v??'').trim();if(!/^-?\d+(?:[,.]\d{1,2})?$/.test(s)||(!negativo&&s.startsWith('-')))throw Error('Informe um valor válido, com até duas casas decimais.');const [a,b='']=s.replace('-','').split(/[,.]/);const n=(Number(a)*100+Number(b.padEnd(2,'0')))*(s.startsWith('-')?-1:1);if(!Number.isSafeInteger(n)||Math.abs(n)>99999999999)throw Error('Valor fora do limite.');return n;}
export const decimal=n=>(n/100).toFixed(2).replace('.',',');
const texto=(v,max=160)=>{const s=String(v??'').trim();if(s.length>max)throw Error(`Limite de ${max} caracteres excedido.`);return s;};
const inteiro=(v,min,max,label)=>{if(!/^\d+$/.test(String(v))||!Number.isInteger(Number(v))||Number(v)<min||Number(v)>max)throw Error(`${label}: informe um inteiro de ${min} a ${max}.`);return Number(v);};
const dataValida=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function novoRascunho(secao,hoje=new Date().toISOString().slice(0,10)) {return {nome:'',tipoPessoa:'PF',nomeFantasia:'',documento:'',telefone:'',email:'',responsavel:'',observacoes:'',papeis:[],natureza:'Despesa',paiId:'',tipoConta:'Conta bancária',instituicao:'',saldoInicial:'0,00',dataReferencia:hoje,metodo:'Pix',operadora:'',bandeira:'',terminal:'',taxa:'0,00',tarifa:'0,00',prazo:'0',tipoPrazo:'corridos',contaId:'',parcelasMin:'1',parcelasMax:'1'};}
export function rascunhoRegistro(secao,r){return {...novoRascunho(secao),...r,tipoPessoa:tipoPessoaRegistro(r),nomeFantasia:r.nomeFantasia??'',saldoInicial:decimal(r.saldoInicialCentavos??0),taxa:decimal(r.taxaBps??0),tarifa:decimal(r.tarifaCentavos??0),prazo:String(r.prazoDias??0),parcelasMin:String(r.parcelasMin??1),parcelasMax:String(r.parcelasMax??1)};}
export function salvarCadastro(base,secao,draft,id){
 if(!Object.hasOwn(base,secao)||!id)throw Error('Cadastro inválido.');
 const anterior=base[secao].find(x=>x.id===id),nome=texto(draft.nome,100);if(!nome)throw Error('Informe o nome.');
 const registro={id,nome,ativo:anterior?.ativo??true,jaUtilizado:anterior?.jaUtilizado??false,observacoes:texto(draft.observacoes,500)};
 if(secao==='fornecedores'||secao==='pessoas'){
  const legado=!Object.hasOwn(draft,'tipoPessoa');
  const tp=legado?(anterior?tipoPessoaRegistro(anterior):tipoPessoaRegistro(draft)):draft.tipoPessoa;
  if(!TIPOS_PESSOA.includes(tp)&&!(legado&&tp===''))throw Error('Selecione pessoa física ou jurídica.');
  if(anterior?.jaUtilizado&&tipoPessoaRegistro(anterior)&&tipoPessoaRegistro(anterior)!==tp)throw Error('Cadastro utilizado: tipo de pessoa protegido.');
  const fantasia=tp==='PJ'?texto(legado?anterior?.nomeFantasia:draft.nomeFantasia,100):'';
  Object.assign(registro,{tipoPessoa:tp,nomeFantasia:fantasia,documento:texto(draft.documento,24),telefone:texto(draft.telefone,40),email:texto(draft.email,120),responsavel:texto(draft.responsavel,100)});
  if(registro.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registro.email))throw Error('Informe um e-mail válido.');
  if(registro.documento&&(!tipoDocumento(registro.documento)||(tp&&tipoDocumento(registro.documento)!==tp)))throw Error(tp==='PF'?'Informe CPF com 11 dígitos.':tp==='PJ'?'Informe CNPJ com 14 caracteres válidos.':'Informe CPF ou CNPJ válido.');
  if(registro.documento&&base[secao].some(x=>x.id!==id&&documentoLimpo(x.documento)===documentoLimpo(registro.documento)))throw Error('Documento já cadastrado.');
  if(secao==='pessoas'){const papeis=[...new Set(draft.papeis??[])];if(!papeis.length||papeis.some(p=>!PAPEIS.includes(p)))throw Error('Selecione pelo menos uma classificação.');if(tp==='PJ'&&papeis.includes('Funcionário'))throw Error('Pessoa jurídica não pode ser classificada como funcionário.');registro.papeis=papeis;}

 }
 if(secao==='categorias'){
  if(anterior?.jaUtilizado&&(anterior.natureza!==draft.natureza||anterior.paiId!==(draft.paiId||'')))throw Error('Categoria utilizada: preserve natureza e nível.');
  if(!NATUREZAS.includes(draft.natureza))throw Error('Natureza inválida.');
  const paiId=draft.paiId||'';const pai=base.categorias.find(x=>x.id===paiId);
  if(paiId&&(!pai||pai.paiId||pai.id===id||pai.natureza!==draft.natureza||(!pai.ativo&&anterior?.paiId!==paiId)))throw Error('Selecione uma categoria principal ativa da mesma natureza.');
  if(base.categorias.some(x=>x.paiId===id)&&(paiId||anterior?.natureza!==draft.natureza))throw Error('Uma categoria com subcategorias não pode mudar de nível ou natureza.');
  Object.assign(registro,{natureza:draft.natureza,paiId});
 }
 if(secao==='contas'){
  if(!TIPOS_CONTA.includes(draft.tipoConta))throw Error('Selecione o tipo de conta.');
  const instituicao=draft.tipoConta==='Conta bancária'||draft.tipoConta==='Carteira digital'?texto(draft.instituicao,100):'';
  if(draft.tipoConta==='Conta bancária'&&!instituicao)throw Error('Informe a instituição financeira.');
  if(!dataValida(draft.dataReferencia))throw Error('Informe uma data de referência válida.');
  Object.assign(registro,{tipoConta:draft.tipoConta,instituicao,saldoInicialCentavos:centavos(draft.saldoInicial,true),dataReferencia:draft.dataReferencia});
  if(anterior?.jaUtilizado&&['tipoConta','saldoInicialCentavos','dataReferencia'].some(k=>anterior[k]!==registro[k]))throw Error('Conta utilizada: saldo inicial, tipo e data de referência protegidos.');
 }
 if(secao==='formas-de-pagamento'){
  if(!METODOS.includes(draft.metodo))throw Error('Selecione o método de pagamento.');
  const conta=base.contas.find(x=>x.id===draft.contaId);if(!conta||(!conta.ativo&&anterior?.contaId!==conta.id))throw Error('Selecione uma conta de destino ativa.');
  const taxaBps=centavos(draft.taxa);if(taxaBps>10000)throw Error('A taxa deve estar entre 0 e 100%.');
  const credito=draft.metodo==='Crédito';const parcelasMin=credito?inteiro(draft.parcelasMin,1,48,'Parcela inicial'):1,parcelasMax=credito?inteiro(draft.parcelasMax,parcelasMin,48,'Parcela final'):1;
  const operadora=texto(draft.operadora,100),bandeira=texto(draft.bandeira,80),terminal=texto(draft.terminal,80);
  if(['Crédito','Débito','Voucher','Repasse de delivery'].includes(draft.metodo)&&!operadora)throw Error('Informe a operadora ou plataforma.');
  if(!['corridos','uteis'].includes(draft.tipoPrazo))throw Error('Selecione a contagem do prazo.');
  Object.assign(registro,{metodo:draft.metodo,operadora,bandeira,terminal,taxaBps,tarifaCentavos:centavos(draft.tarifa),prazoDias:inteiro(draft.prazo,0,365,'Prazo'),tipoPrazo:draft.tipoPrazo,contaId:conta.id,parcelasMin,parcelasMax});
  if(base[secao].some(x=>x.id!==id&&x.ativo&&registro.ativo&&x.metodo===registro.metodo&&normalizar(x.operadora)===normalizar(operadora)&&normalizar(x.bandeira)===normalizar(bandeira)&&normalizar(x.terminal)===normalizar(terminal)&&x.parcelasMin<=parcelasMax&&x.parcelasMax>=parcelasMin))throw Error('Já existe uma condição ativa para esse método, operadora, bandeira, maquininha e faixa de parcelas.');
 }
 if(base[secao].some(x=>x.id!==id&&normalizar(x.nome)===normalizar(nome)&&(secao!=='categorias'||(x.paiId===registro.paiId&&x.natureza===registro.natureza))))throw Error('Já existe um cadastro com esse nome.');
 return {...base,[secao]:anterior?base[secao].map(x=>x.id===id?registro:x):[...base[secao],registro]};
}
export function alternarCadastro(base,secao,id){const r=base[secao].find(x=>x.id===id);if(!r)throw Error('Cadastro não encontrado.');if(r.ativo){if(secao==='contas'&&(r.jaUtilizado||r.saldoInicialCentavos!==0))throw Error('Conta com saldo ou utilização: desativação depende da futura conferência de movimentações.');if(secao==='categorias'&&base.categorias.some(x=>x.paiId===id&&x.ativo))throw Error('Desative primeiro as subcategorias ativas.');if(secao==='contas'&&base['formas-de-pagamento'].some(x=>x.contaId===id&&x.ativo))throw Error('Desative ou altere as formas de pagamento vinculadas primeiro.');}else{if(secao==='categorias'&&r.paiId&&!base.categorias.some(x=>x.id===r.paiId&&x.ativo))throw Error('Reative primeiro a categoria principal.');if(secao==='formas-de-pagamento'){if(!base.contas.some(x=>x.id===r.contaId&&x.ativo))throw Error('Reative a conta de destino primeiro.');if(base[secao].some(x=>x.id!==id&&x.ativo&&x.metodo===r.metodo&&normalizar(x.operadora)===normalizar(r.operadora)&&normalizar(x.bandeira)===normalizar(r.bandeira)&&normalizar(x.terminal)===normalizar(r.terminal)&&x.parcelasMin<=r.parcelasMax&&x.parcelasMax>=r.parcelasMin))throw Error('Existe outra condição ativa para essa faixa de parcelas.');}}
 return {...base,[secao]:base[secao].map(x=>x.id===id?{...x,ativo:!x.ativo}:x)};}
export function filtrarCadastros(base,secao,{busca='',situacao='todos',tipo='',tipoPessoa}={}){const q=normalizar(busca);const nomeRef=id=>[...base.categorias,...base.contas].find(x=>x.id===id)?.nome??'';return base[secao].filter(r=>(tipoPessoa===undefined||tipoPessoaRegistro(r)===tipoPessoa)&&(situacao==='todos'||r.ativo===(situacao==='ativos'))&&(!tipo||(secao==='pessoas'?r.papeis.includes(tipo):[r.natureza,r.tipoConta,r.metodo].includes(tipo)))&&(!q||normalizar([r.nome,r.nomeFantasia,r.documento,documentoLimpo(r.documento),r.telefone,r.email,r.responsavel,r.observacoes,r.papeis?.join(' '),r.operadora,r.bandeira,r.terminal,r.instituicao,nomeRef(r.paiId),nomeRef(r.contaId)].join(' ')).includes(q))).sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));}
export function criarSimulacaoCadastros(){let b=vazioCadastros();const add=(s,id,d)=>{b=salvarCadastro(b,s,{...novoRascunho(s),...d},id);};['Frigorífico Central','Distribuidora de Bebidas','Embalagens Brasil','Hortifruti São José','Padaria União','Distribuidora de Gás','Mercado dos Insumos','Limpeza Total','Laticínios do Vale','Pescados Norte','Grãos e Cereais','Manutenção Frio','Temperos da Casa','Café Central'].forEach((nome,i)=>add('fornecedores','f'+i,{nome,tipoPessoa:'PJ',telefone:'(00) 90000-0000',email:`fornecedor${i+1}@example.invalid`,observacoes:'Fornecedor fictício'}));['Anderson','Mariana','Ricardo','Camila','Empresa ABC','João','Patrícia','Rafael','Bruna','Empresa Sol','Carlos','Fernanda'].forEach((nome,i)=>add('pessoas','p'+i,{nome,tipoPessoa:i===4||i===9?'PJ':'PF',papeis:i===4||i===9?['Cliente','Pagador']:i===1?['Prestador de serviços','Beneficiário']:['Funcionário','Beneficiário']}));for(const [id,nome,natureza,subs] of [['c1','Funcionários','Despesa',['Salários','Vales e adiantamentos','Comissões','Benefícios']],['c2','Despesas operacionais','Despesa',['Aluguel','Energia elétrica','Água','Internet']],['c3','Insumos e mercadorias','Despesa',['Carnes','Bebidas','Embalagens']],['c4','Receitas de serviços','Receita',['Contratos','Receitas avulsas']]]){add('categorias',id,{nome,natureza});subs.forEach((n,i)=>add('categorias',id+'-'+i,{nome:n,natureza,paiId:id}));}for(const [id,nome,tipoConta,instituicao,saldoInicial] of [['a1','Banco A','Conta bancária','Banco A','2500,00'],['a2','Banco B','Conta bancária','Banco B','1800,00'],['a3','Caixa do restaurante','Caixa físico','','350,00'],['a4','Cofre','Cofre','','500,00']])add('contas',id,{nome,tipoConta,instituicao,saldoInicial});for(const [id,nome,metodo,operadora,bandeira,taxa,prazo,contaId,parcelasMin,parcelasMax] of [['m1','Dinheiro','Dinheiro','','','0','0','a3','1','1'],['m2','Pix','Pix','','','0','0','a1','1','1'],['m3','Visa débito','Débito','Operadora A','Visa','1,50','1','a1','1','1'],['m4','Mastercard crédito à vista','Crédito','Operadora B','Mastercard','3,20','30','a2','1','1'],['m5','Mastercard crédito parcelado','Crédito','Operadora B','Mastercard','4,20','30','a2','2','6'],['m6','Vale-alimentação','Voucher','Operadora C','','4,50','15','a2','1','1'],['m7','Repasse aplicativo','Repasse de delivery','Delivery fictício','','12,00','7','a2','1','1']])add('formas-de-pagamento',id,{nome,metodo,operadora,bandeira,taxa,prazo,contaId,parcelasMin,parcelasMax});return marcarUtilizacao(alternarCadastro(b,'fornecedores','f13'),[{secao:'fornecedores',id:'f0'},{secao:'pessoas',id:'p0'},{secao:'categorias',id:'c1'},{secao:'categorias',id:'c1-1'},{secao:'contas',id:'a1'},{secao:'formas-de-pagamento',id:'m2'}]);}

// Vínculos estruturais atuais são avaliados sobre documentos já carregados, inclusive inativos.
export function motivoExclusao(base,secao,id){
 const r=base[secao]?.find(x=>x.id===id);
 if(!r)return 'Cadastro não encontrado.';
 if(r.jaUtilizado!==false)return 'Cadastro possui histórico de utilização ou histórico não confirmado.';
 if(secao==='categorias'&&base.categorias.some(x=>x.paiId===id))return 'Possui subcategorias vinculadas.';
 if(secao==='contas'&&base['formas-de-pagamento'].some(x=>x.contaId===id))return 'Possui formas de pagamento vinculadas.';
 if(secao==='contas'&&r.saldoInicialCentavos!==0)return 'Conta com saldo inicial diferente de zero.';
 return '';
}
export function excluirCadastro(base,secao,id){const motivo=motivoExclusao(base,secao,id);if(motivo)throw Error(motivo);return {...base,[secao]:base[secao].filter(x=>x.id!==id)};}
// Contrato para futuras operações financeiras: persistir o resultado na MESMA transação do lançamento.
// Nenhuma rota pública permite marcar/desmarcar utilização.
export function marcarUtilizacao(base,referencias){let b=base;const fila=[...referencias],vistos=new Set();for(const {secao,id} of fila){const k=secao+':'+id;if(vistos.has(k))continue;vistos.add(k);const r=b[secao]?.find(x=>x.id===id);if(!r||!r.ativo)throw Error('Cadastro vinculado não está ativo.');if(secao==='categorias'&&r.paiId)fila.push({secao:'categorias',id:r.paiId});if(secao==='formas-de-pagamento'&&r.contaId)fila.push({secao:'contas',id:r.contaId});if(r.jaUtilizado!==true)b={...b,[secao]:b[secao].map(x=>x.id===id?{...x,jaUtilizado:true}:x)};}return b; }
export function buscarOpcoesCadastro(base,secao,busca='',tipo=''){return filtrarCadastros(base,secao,{busca,tipo,situacao:'ativos'}).map(r=>({value:r.id,label:r.nome}));}
