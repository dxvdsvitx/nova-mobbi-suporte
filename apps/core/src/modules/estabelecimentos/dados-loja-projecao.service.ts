import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {getCoreFirestore} from '../../services/firebase-auth';
// Apenas a ficha pública necessária para Dados da loja; sem documentos fiscais ou notas administrativas.
// A transação relê o cadastro e a Rules verifica a equivalência campo a campo.
export async function sincronizarDadosLojaWeb(id:string){
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(id))throw Error('Estabelecimento inválido.');
 const db=getCoreFirestore(),origem=doc(db,'estabelecimentos',id),destino=doc(db,'estabelecimentos',id,'configuracoes','oficialWeb');
 return runTransaction(db,async tx=>{
  const s=await tx.get(origem),ant=await tx.get(destino);if(!s.exists())throw Error('Estabelecimento não encontrado.');
  const e=s.data(),a=e.endereco;
  if(!a||!['essencial','plus','pro'].includes(e.plano))throw Error('Cadastro ou plano incompleto.');
  const dados={estabelecimentoId:id,nome:e.nomeFantasia,responsavel:e.responsavel,email:e.contatoEmail,plano:e.plano,endereco:{logradouro:a.logradouro,numero:a.numero,complemento:a.complemento,bairro:a.bairro,cidade:a.cidade,uf:a.uf,cep:a.cep}};
  if(ant.exists()&&Object.entries(dados).every(([k,v])=>k==='endereco'?Object.entries(dados.endereco).every(([x,y])=>ant.data().endereco?.[x]===y):ant.data()[k]===v))return {sincronizado:true,alterado:false};
  tx.set(destino,{...dados,atualizadoEm:serverTimestamp()});return {sincronizado:true,alterado:true};
 });
}
