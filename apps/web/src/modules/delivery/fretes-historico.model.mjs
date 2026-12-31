import {serverTimestamp} from 'firebase/firestore';
// Preserva a fonte imediatamente anterior à mudança, uma vez por revisão.
// O instante de encerramento é atribuído pelo servidor, não pelo cliente.
export function prepararArquivoFrete(tabela,loja,existente){
 if(existente)throw Error('Revisão de frete já encerrada. Atualize a consulta.');
 return {tabela,loja,encerradoEm:serverTimestamp()};
}
