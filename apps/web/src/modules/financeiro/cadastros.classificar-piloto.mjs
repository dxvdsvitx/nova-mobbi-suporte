// Ajuste opcional dos seis registros fictícios criados via F12 em 04/12.
// Nenhuma classificação por nome em dados genéricos. Não altera fornecedores.
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp,demoVisual} from '../../services/firebase-auth';
import {cadastrosAtivos,chamarCadastros} from './cadastros.service';
import {rascunhoRegistro,salvarCadastro,tipoPessoaRegistro} from './cadastros.model.mjs';
const tenant='0MDFf7OZb2iDZSBPABP5';
const conhecidos=[['Anderson - Cozinheiro','PF'],['Mariana - Auxiliar de cozinha','PF'],['Ricardo - Atendente','PF'],['João - Entregador','PF'],['Empresa Alfa','PJ'],['Oficina Beta','PJ']];
let ocupado=false;
export async function classificarMarmitaria(confirmacao){
 if(ocupado)throw Error('Já em andamento.');
 if(confirmacao!=='CLASSIFICAR PESSOAS PILOTO'||!import.meta.env.DEV||demoVisual||!['http://127.0.0.1:5173','http://localhost:5173'].includes(location.origin)||!location.pathname.startsWith('/web/financeiro/cadastros')||!cadastrosAtivos(tenant)||import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT!==tenant)throw Error('Use Cadastros na Web original do piloto e confirme explicitamente.');
 const app=getWebFirebaseApp(),u=getAuth(app).currentUser;if(app.options.projectId!=='gestao-mobbi-v2'||!u||u.uid!==import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID)throw Error('Responsável do piloto não confirmado.');
 ocupado=true;
 try{
  const call=p=>chamarCadastros(tenant,u.uid,p);let r=await call({acao:'listar'});let previa=r.base;const fila=[];
  for(const [nome,tipoPessoa] of conhecidos){const encontrados=r.base.pessoas.filter(x=>x.nome===nome&&x.observacoes==='Cadastro fictício - marmitaria piloto'&&/^marm_[a-f0-9]{32}$/.test(x.id));if(encontrados.length!==1)throw Error('Registro fictício original não localizado de forma inequívoca: '+nome);const x=encontrados[0];const t=tipoPessoaRegistro(x);if(t&&t!==tipoPessoa)throw Error('Tipo existente incompatível: '+nome);if(x.tipoPessoa===tipoPessoa)continue;const draft={...rascunhoRegistro('pessoas',x),tipoPessoa};previa=salvarCadastro(previa,'pessoas',draft,x.id);fila.push({id:x.id,draft,nome});}
  if(!fila.length)return 'OK: seis pessoas já classificadas.';
  if(!confirm(`Classificar ${fila.length} pessoas fictícias, preservando IDs e demais dados?`))return 'Cancelado.';
  for(const x of fila){r=await call({acao:'editar',secao:'pessoas',id:x.id,draft:x.draft,revisao:r.revisoes.pessoas,operacaoId:crypto.randomUUID()});if(r.base.pessoas.find(p=>p.id===x.id)?.tipoPessoa!==x.draft.tipoPessoa)throw Error('Atualização não confirmada: '+x.nome);console.info('OK:',x.nome,x.draft.tipoPessoa);}
  return 'OK CLASSIFICAÇÃO PILOTO. Atualize a página.';
 }finally{ocupado=false;}
}
