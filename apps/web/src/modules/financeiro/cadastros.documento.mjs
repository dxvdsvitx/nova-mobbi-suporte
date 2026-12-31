// Máscara de apresentação: não altera o contrato nem as regras do backend.
export function mascaraDocumentoCadastro(valor,tipo){
 const original=String(valor??'');
 if(tipo!=='PF'&&tipo!=='PJ')return original;
 const cpf=tipo==='PF';
 const limpo=cpf?original.replace(/\D/g,'').slice(0,11):original.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,14);
 const partes=cpf?[3,3,3,2]:[2,3,3,4,2], separadores=cpf?['.','.','-']:['.','.','/','-'];
 let saida='',inicio=0;
 for(let i=0;i<partes.length;i++){
  const trecho=limpo.slice(inicio,inicio+partes[i]);
  if(!trecho)break;
  saida+=(i?separadores[i-1]:'')+trecho;
  inicio+=partes[i];
 }
 return saida;
}
