export const CONFIGURACOES_HOME='/web/configuracoes.html', CONFIGURACOES_DADOS='/web/configuracoes/dados-loja.html';
export const PERMISSOES_CONFIGURACOES=[['configuracoes.acessar','Acessar Configurações'],['configuracoes.dados.consultar','Consultar dados da loja'],['configuracoes.dados.editar','Editar dados da loja']];
export const resolverRotaConfiguracoes=p=>p===CONFIGURACOES_HOME?'central':p===CONFIGURACOES_DADOS?'dados':null;
export const menuConfiguracoes=(rota,permitido)=>rota&&permitido?{rootHref:CONFIGURACOES_HOME,title:'Configurações',icon:'settings',routeKey:rota,activeHref:CONFIGURACOES_DADOS,items:[{id:'dados',label:'Dados da loja',href:CONFIGURACOES_DADOS,icon:'store'}]}:undefined;
const campos=['logradouro','numero','complemento','bairro','cidade','uf','cep'];
export const UFS='AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const txt=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
export function normalizarEndereco(e={}){return Object.fromEntries(campos.map(k=>[k,k==='cep'?txt(e?.[k],20).replace(/\D/g,''):k==='uf'?txt(e?.[k],2).toUpperCase():txt(e?.[k],k==='numero'?20:120)]));}
export const chaveEndereco=e=>JSON.stringify(normalizarEndereco(e));
export function formatarEndereco(e){const a=normalizarEndereco(e);if(!a.logradouro)return '';return [a.logradouro,a.numero,a.complemento,a.bairro,a.cidade,a.uf,a.cep,'Brasil'].filter(Boolean).join(', ');}
export function validarEndereco(e){return !!e&&Object.keys(e).length===campos.length&&campos.every(k=>typeof e[k]==='string'&&e[k].length<=(k==='numero'?20:k==='uf'?2:k==='cep'?8:120)&&e[k]===e[k].trim())&&['logradouro','numero','bairro','cidade'].every(k=>e[k].length>0)&&UFS.includes(e.uf)&&/^\d{8}$/.test(e.cep);}
export function validarLocalizacao(p){return p===null||!!p&&Object.keys(p).length===3&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180&&typeof p.label==='string'&&p.label.trim().length>0&&p.label.length<=600;}
export const validarNome=n=>typeof n==='string'&&n===n.trim()&&n.length>=2&&n.length<=120;
