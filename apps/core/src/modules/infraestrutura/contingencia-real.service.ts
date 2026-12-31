import { getAuth } from 'firebase/auth';
import { getCoreFirestore } from '../../services/firebase-auth';
import { lerControle, lerHistorico, lerHistoricoPagina, transacionarControle, type AlteracaoControle } from './contingencia-firestore.mjs';

/** V126: flag de liberação do painel, NÃO substitui as Rules nem integra o Web. */
export function controleRealHabilitado(){return import.meta.env.VITE_MOBBI_CONTROLE_CONTINGENCIA_ATIVO==='1';}
function bancoAutorizado(){
  if(import.meta.env.VITE_MOBBI_CONTROLE_CONTINGENCIA_ATIVO!=='1')throw Error('Controle real ainda não habilitado.');
  const db=getCoreFirestore();
  const usuario=getAuth(db.app).currentUser;
  if(!usuario)throw Error('Sessão expirada.');
  return {db,usuario};
}
export async function consultarControleContingencia(){return lerControle(bancoAutorizado().db);}
export async function consultarHistoricoContingencia(){return lerHistorico(bancoAutorizado().db);}
export async function consultarPaginaHistoricoContingencia(antesDe?:number){return lerHistoricoPagina(bancoAutorizado().db,antesDe);}
export async function gravarControleContingencia(args:AlteracaoControle){
  const {db,usuario}=bancoAutorizado();
  await transacionarControle(db,usuario.uid,args,true);
}
