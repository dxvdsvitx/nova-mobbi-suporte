import {validarEndereco,validarNome,validarLocalizacao,normalizarEndereco} from './configuracoes.model.mjs';
import {dadosLojaValidos} from '../../../../../infra/cloudflare/pedidos/src/configuracoes.mjs';
export function prepararDadosLojaDireta(tenant,uid,p,ant,agora){
 if(!validarNome(p.nome)||!validarEndereco(p.endereco)||!validarLocalizacao(p.localizacao)||!Number.isSafeInteger(p.revisao)||p.revisao!==(ant?.revisao??0)||ant&&!dadosLojaValidos(ant,tenant))throw Error('Dados alterados ou inválidos. Atualize a consulta.');
 const mesma=!!ant&&['logradouro','numero','complemento','bairro','cidade','uf','cep'].every(k=>ant.endereco[k]===p.endereco[k])&&JSON.stringify(ant.localizacao===null?null:[ant.localizacao.lat,ant.localizacao.lon,ant.localizacao.label])===JSON.stringify(p.localizacao===null?null:[p.localizacao.lat,p.localizacao.lon,p.localizacao.label]);

 return {esquema:1,estabelecimentoId:tenant,nome:p.nome,endereco:p.endereco,localizacao:p.localizacao,revisao:p.revisao+1,revisaoOrigem:mesma?ant.revisaoOrigem:(ant?.revisaoOrigem??0)+1,atualizadoPorUid:uid,atualizadoEm:agora};
}
export function projetarDadosLojaDireta(tenant,oficial,d,podeEditar,fallback){
 if(d&&!dadosLojaValidos(d,tenant)||oficial&&(oficial.estabelecimentoId!==tenant||!['essencial','plus','pro'].includes(oficial.plano))||!oficial&&!fallback)throw Error('Cadastro do estabelecimento indisponível. Tente novamente mais tarde.');
 // A ausência da ficha administrativa não tira a loja operacional do ar.
 // Não apresente dados operacionais como se fossem o cadastro oficial.
 const o=oficial??{nome:typeof fallback.nome==='string'?fallback.nome:'',responsavel:'',email:'',plano:'',endereco:null};
 return {oficial:{nome:o.nome,responsavel:o.responsavel,email:o.email,plano:o.plano,endereco:normalizarEndereco(o.endereco)},dados:d?{nome:d.nome,endereco:d.endereco,localizacao:d.localizacao,revisao:d.revisao,revisaoOrigem:d.revisaoOrigem}:null,podeEditar,cadastroDisponivel:!!oficial};
}
