import { soDigitos } from './finalizacaoPedido.model.mjs';
export type EnderecoCep={logradouro:string; bairro:string; cidade:string; uf:string};
/** Consulta pública somente CEP. Não envia nome, telefone, número ou observações. */
export async function consultarViaCep(cep:string,signal?:AbortSignal):Promise<EnderecoCep>{
  const numeros=soDigitos(cep,20);
  if(!/^\d{8}$/.test(numeros))throw new Error('Digite um CEP com 8 números.');
  const resposta=await fetch(`https://viacep.com.br/ws/${numeros}/json/`,{signal,method:'GET',headers:{Accept:'application/json'}});
  if(!resposta.ok)throw new Error('Não foi possível consultar o CEP. Preencha manualmente.');
  const dados:unknown=await resposta.json();
  if(!dados||typeof dados!=='object')throw new Error('Resposta de CEP inválida.');
  const objeto=dados as Record<string,unknown>;
  if(objeto.erro===true||objeto.erro==='true')throw new Error('CEP não encontrado. Confira ou preencha manualmente.');
  const texto=(chave:string,max:number)=>typeof objeto[chave]==='string'?(objeto[chave] as string).trim().slice(0,max):'';
  const cidade=texto('localidade',100),uf=texto('uf',2);
  if(!cidade||!/^[a-z]{2}$/i.test(uf))throw new Error('Endereço do CEP incompleto. Preencha manualmente.');
  return {logradouro:texto('logradouro',200),bairro:texto('bairro',100),cidade,uf:uf.toUpperCase()};
}
