import {conferirParCaixa} from './caixa-real.model.mjs';

// Recuperação pontual após confirmação do servidor. Nunca repete a operação de escrita.
const esperar=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function relerCaixaConfirmado(ler,tentativa,acao,conferir,pausa=esperar){
  const versaoMinima=tentativa.versaoEsperada+1;
  const situacao=acao==='fechar'?'fechado':'aberto';
  let ultimoErro;
  for(const atraso of [0,250,750]){
    conferir();
    if(atraso){await pausa(atraso);conferir();}
    try{
      const lido=await ler();
      conferir();
      const par=conferirParCaixa(lido.controle,lido.sessao),c=par.controle;
      // Não publicar o snapshot anterior à operação. Uma versão posterior, coerente,
      // representa o estado atual se outra operação já ocorreu no servidor.
      if(!c||c.versao<versaoMinima||(c.versao===versaoMinima&&(c.sessaoId!==tentativa.sessaoId||c.situacao!==situacao)))throw Error('Situação do caixa ainda não atualizada.');
      return par;
    }catch(e){
      conferir();
      if(e?.code==='permission-denied'||e?.code==='unauthenticated')throw e;
      ultimoErro=e;
    }
  }
  throw ultimoErro;
}
