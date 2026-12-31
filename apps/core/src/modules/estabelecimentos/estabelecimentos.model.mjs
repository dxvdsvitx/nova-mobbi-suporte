/** Regras puras do cadastro Core. Não concede acesso nem define plano do Mobbi Web. */
export const STATUS_CADASTRO = 'aguardando_ativacao';
export const TAMANHO_PAGINA = 15;
export const ABAS_ESTABELECIMENTO = Object.freeze([
  { slug: 'visao-geral', label: 'Visão geral' },
  { slug: 'plano-recursos', label: 'Planos e recursos' },
  { slug: 'usuarios', label: 'Usuários e acessos' },
  { slug: 'situacao', label: 'Situação' },
  { slug: 'consumo', label: 'Consumo' },
  { slug: 'historico', label: 'Histórico' },
]);
// Base comercial: novos recursos serão versionados conforme os módulos reais entrarem em operação.
export const PLANOS_MOBBI = Object.freeze([
  {value:'essencial',label:'Essencial'},
  {value:'plus',label:'Plus'},
  {value:'pro',label:'Pro'},
]);
export function planoMobbiValido(value) { return PLANOS_MOBBI.some(plano => plano.value === value); }
export const CATEGORIAS_ESTABELECIMENTO = Object.freeze([
  {value:'marmitaria',label:'Marmitaria'}, {value:'restaurante',label:'Restaurante'},
  {value:'lanchonete',label:'Lanchonete'}, {value:'pizzaria',label:'Pizzaria'},
  {value:'cafeteria',label:'Cafeteria'}, {value:'outro',label:'Outro'},
]);
// Nomes IANA: a competência mensal deve usar o fuso confirmado do tenant, nunca o do navegador.
export const FUSOS_BRASIL = Object.freeze([
  {value:'America/Rio_Branco',label:'Acre (Rio Branco · UTC−5)'},
  {value:'America/Manaus',label:'Amazonas (Manaus · UTC−4)'},
  {value:'America/Porto_Velho',label:'Rondônia (Porto Velho · UTC−4)'},
  {value:'America/Boa_Vista',label:'Roraima (Boa Vista · UTC−4)'},
  {value:'America/Cuiaba',label:'Mato Grosso (Cuiabá · UTC−4)'},
  {value:'America/Campo_Grande',label:'Mato Grosso do Sul (Campo Grande · UTC−4)'},
  {value:'America/Sao_Paulo',label:'São Paulo (SP) / Brasília / Sul / Sudeste · UTC−3'},
  {value:'America/Belem',label:'Pará (Belém · UTC−3)'},
  {value:'America/Fortaleza',label:'Nordeste (Fortaleza · UTC−3)'},
  {value:'America/Noronha',label:'Fernando de Noronha (UTC−2)'},
]);
// O seletor disponibiliza somente fusos brasileiros; nomes IANA são mantidos
// para os futuros fechamentos mensais por estabelecimento.
export function fusoHorarioValido(value) {
  const zone = String(value || '').trim();
  if (!zone) return true;
  if (zone.length > 64 || !/^[A-Za-z0-9_+\-]+(?:\/[A-Za-z0-9_+\-]+)+$/.test(zone)) return false;
  try { new Intl.DateTimeFormat('pt-BR',{timeZone:zone}); return true; }
  catch { return false; }
}
export const CAMPOS_CADASTRO = Object.freeze([
  'nomeFantasia','razaoSocial','tipoDocumento','cpf','cnpj','categoria',
  'responsavel','contatoEmail','contatoTelefone','contatoWhatsapp',
  'cep','logradouro','numero','complemento','bairro','cidade','uf',
  'fusoHorario','observacoes',
]);
export function cadastroVazio() { return {
  ...Object.fromEntries(CAMPOS_CADASTRO.map(campo => [campo, ''])), tipoDocumento:'nenhum', contatoWhatsapp:'nao',
}; }
export function somenteDigitos(value) { return String(value || '').replace(/\D/g, ''); }
export function somenteAlfanumericos(value) { return String(value || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); }
export function nomeParaBusca(value) {
  return String(value || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ');
}
function mascaraSegmentos(value, tamanhos, separadores) {
  let resto = value; let resultado = '';
  for (let i=0;i<tamanhos.length && resto.length;i++) {
    if (i) resultado += separadores[i-1];
    resultado += resto.slice(0,tamanhos[i]); resto = resto.slice(tamanhos[i]);
  }
  return resultado;
}
export function mascararCpf(value) { return mascaraSegmentos(somenteDigitos(value).slice(0,11),[3,3,3,2],['.','.','-']); }
export function mascararCnpj(value) { return mascaraSegmentos(somenteAlfanumericos(value).slice(0,14),[2,3,3,4,2],['.','.','/','-']); }
export function mascararCep(value) { return mascaraSegmentos(somenteDigitos(value).slice(0,8),[5,3],['-']); }
export function mascararTelefone(value) {
  const digits = somenteDigitos(value).slice(0,11);
  if (digits.length <= 2) return digits ? `(${digits}` : '';
  const corpo = digits.slice(2);
  const principal = digits.length > 10 ? 5 : 4;
  return `(${digits.slice(0,2)}) ${corpo.slice(0,principal)}${corpo.length>principal ? '-'+corpo.slice(principal) : ''}`;
}
export function validarCpf(value) {
  const cpf = somenteDigitos(value);
  if (!cpf) return true;
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digito = comprimento => {
    const soma = Array.from({length:comprimento},(_,i) => Number(cpf[i])*(comprimento+1-i)).reduce((a,b)=>a+b,0);
    const resto = (soma*10)%11; return resto === 10 ? 0 : resto;
  };
  return digito(9) === Number(cpf[9]) && digito(10) === Number(cpf[10]);
}
export function validarCnpj(value) {
  const cnpj = somenteAlfanumericos(value);
  if (!cnpj) return true;
  // Desde 2026, posições 1–12 aceitam A–Z/0–9; verificadores seguem numéricos.
  if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  const pesos = [[5,4,3,2,9,8,7,6,5,4,3,2],[6,5,4,3,2,9,8,7,6,5,4,3,2]];
  const digito = (quantidade, serie) => {
    const soma = Array.from({length:quantidade},(_,i) => (cnpj.charCodeAt(i)-48)*serie[i]).reduce((a,b)=>a+b,0);
    const resto = soma % 11; return resto < 2 ? 0 : 11-resto;
  };
  return digito(12,pesos[0]) === Number(cnpj[12]) && digito(13,pesos[1]) === Number(cnpj[13]);
}
export function sugerirFusoPorUf(uf) {
  const estado = String(uf || '').trim().toUpperCase();
  const excecoes = {AC:'America/Rio_Branco',AM:'America/Manaus',RO:'America/Porto_Velho',RR:'America/Boa_Vista',MT:'America/Cuiaba',MS:'America/Campo_Grande',PA:'America/Belem'};
  if (Object.hasOwn(excecoes,estado)) return excecoes[estado];
  if (['AL','BA','CE','MA','PB','PE','PI','RN','SE'].includes(estado)) return 'America/Fortaleza';
  if (['AP','DF','ES','GO','MG','PR','RJ','RS','SC','SP','TO'].includes(estado)) return 'America/Sao_Paulo';
  return '';
}
/** @param {Record<string, string>} raw */
export function normalizarCadastro(raw) {
  const data = cadastroVazio();
  for (const key of CAMPOS_CADASTRO) data[key] = String(raw[key] || '').trim().replace(/\s+/g, ' ');
  // CPF do responsável e CNPJ do estabelecimento são independentes e opcionais.
  // tipoDocumento permanece derivado apenas por compatibilidade com leitores antigos.
  data.cnpj = somenteAlfanumericos(data.cnpj);
  data.cpf = somenteDigitos(data.cpf);
  data.tipoDocumento = data.cnpj && data.cpf ? 'ambos' : data.cnpj ? 'cnpj' : data.cpf ? 'cpf' : 'nenhum';
  data.contatoTelefone = somenteDigitos(data.contatoTelefone);
  data.contatoWhatsapp = data.contatoWhatsapp === 'sim' ? 'sim' : 'nao';
  data.cep = somenteDigitos(data.cep);
  data.uf = data.uf.toUpperCase();
  data.contatoEmail = data.contatoEmail.toLowerCase();
  data.categoria = data.categoria.toLowerCase();
  data.observacoes = String(raw.observacoes || '').trim();
  return data;
}
/** @param {Record<string, string>} raw */
export function validarCadastro(raw) {
  const d = normalizarCadastro(raw);
  /** @type {Record<string, string>} */
  const erros = {};
  if (d.nomeFantasia.length < 2 || d.nomeFantasia.length > 120) erros.nomeFantasia = 'Informe um nome de 2 a 120 caracteres.';
  if (d.razaoSocial.length > 160) erros.razaoSocial = 'Máximo de 160 caracteres.';
  // CPF/CNPJ são apenas dados de referência nesta fundação.
  // Máscaras e tamanho máximo continuam na UI, mas dígitos verificadores,
  // documentos fictícios e preenchimentos parciais NÃO impedem salvar.
  // Futuras integrações fiscais deverão validar o documento antes de utilizá-lo.
  if (d.responsavel.length < 2 || d.responsavel.length > 120) erros.responsavel = 'Informe o nome do responsável (2 a 120 caracteres).';
  if (d.contatoEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.contatoEmail)) erros.contatoEmail = 'Informe um e-mail de contato válido.';
  if (d.contatoTelefone && ![10,11].includes(d.contatoTelefone.length)) erros.contatoTelefone = 'Informe telefone com DDD (10 ou 11 dígitos).';
  if (d.contatoWhatsapp === 'sim' && !d.contatoTelefone) erros.contatoTelefone = 'Informe o telefone que recebe WhatsApp.';
  if (d.cep && d.cep.length !== 8) erros.cep = 'Informe 8 dígitos ou deixe em branco.';
  for (const key of ['logradouro','bairro','cidade']) if (d[key].length > 120) erros[key] = 'Máximo de 120 caracteres.';
  if (d.numero.length > 20) erros.numero = 'Máximo de 20 caracteres.';
  if (d.complemento.length > 100) erros.complemento = 'Máximo de 100 caracteres.';
  if (d.uf && !/^[A-Z]{2}$/.test(d.uf)) erros.uf = 'Informe a sigla do estado com 2 letras.';
  if (d.categoria && !CATEGORIAS_ESTABELECIMENTO.some(item=>item.value === d.categoria)) erros.categoria = 'Selecione uma categoria válida.';
  if (!fusoHorarioValido(d.fusoHorario)) erros.fusoHorario = 'Selecione um fuso horário IANA válido.';
  if (d.observacoes.length > 800) erros.observacoes = 'Máximo de 800 caracteres.';
  return erros;
}
/** @param {Record<string, string>} raw */
export function cadastroParaFirestore(raw) {
  const d = normalizarCadastro(raw);
  return {
    nomeFantasia:d.nomeFantasia, nomeBusca:nomeParaBusca(d.nomeFantasia), razaoSocial:d.razaoSocial,
    tipoDocumento:d.tipoDocumento, cpf:d.cpf, cnpj:d.cnpj, categoria:d.categoria,
    responsavel:d.responsavel, contatoEmail:d.contatoEmail, contatoTelefone:d.contatoTelefone,
    contatoWhatsapp:d.contatoWhatsapp === 'sim',
    endereco: {cep:d.cep,logradouro:d.logradouro,numero:d.numero,complemento:d.complemento,bairro:d.bairro,cidade:d.cidade,uf:d.uf},
    fusoHorario:d.fusoHorario, observacoes:d.observacoes,
  };
}
/** @param {Record<string, unknown>} data */
export function firestoreParaCadastro(data) {
  const endereco = data.endereco && typeof data.endereco === 'object' ? data.endereco : {};
  const result = cadastroVazio();
  for (const campo of CAMPOS_CADASTRO) {
    const value = ['cep','logradouro','numero','complemento','bairro','cidade','uf'].includes(campo)
      ? endereco[campo] : data[campo];
    result[campo] = campo === 'contatoWhatsapp' ? (value === true ? 'sim' : 'nao') : typeof value === 'string' ? value : '';
  }
  result.tipoDocumento = result.cnpj && result.cpf ? 'ambos' : result.cnpj ? 'cnpj' : result.cpf ? 'cpf' : 'nenhum';
  result.cnpj = mascararCnpj(result.cnpj);
  result.cpf = mascararCpf(result.cpf);
  result.cep = mascararCep(result.cep);
  result.contatoTelefone = mascararTelefone(result.contatoTelefone);
  return result;
}
