/** Migração explícita pelo Core. Trava convites legados ANTES de listar a equipe.
 * A reserva usa os e-mails de vínculos existentes e convites pendentes/aceitos.
 * Não excluir a trava após falha: retomar a preparação mantém o limite seguro. */
import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,orderBy,query,runTransaction,serverTimestamp,startAfter,where,type DocumentData,type QueryDocumentSnapshot} from 'firebase/firestore';
import {getCoreFirestore} from '../../services/firebase-auth';
const banco=()=>getCoreFirestore();
const ref=(id:string)=>doc(banco(),'estabelecimentos',id,'gestaoUsuarios','atual');
async function todos(id:string,nome:string){
  const dados:DocumentData[]=[];let cursor:QueryDocumentSnapshot<DocumentData>|undefined;
  for(let pagina=0;pagina<20;pagina++){
    const q=query(collection(banco(),nome),where('estabelecimentoId','==',id),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(100));
    const s=await getDocsFromServer(q);dados.push(...s.docs.map(d=>d.data()));
    if(s.size<100)return dados;cursor=s.docs[s.docs.length-1];
  }
  throw new Error('Equipe histórica extensa. Preparação interrompida; consulte o suporte.');
}
export async function prepararGestaoUsuarios(id:string){
  const db=banco(),e=doc(db,'estabelecimentos',id),g=ref(id);
  const fase=await runTransaction(db,async tx=>{
    const [est,atual]=await Promise.all([tx.get(e),tx.get(g)]);
    const d=est.data();
    if(!d||d.situacao!=='ativo'||!Number.isInteger(d.limiteColaboradores)||d.limiteColaboradores<0||d.limiteColaboradores>100)throw new Error('Ative o estabelecimento e defina o limite no Core antes de preparar a equipe.');
    if(atual.exists())return atual.data().fase;
    tx.set(g,{estabelecimentoId:id,fase:'preparando',emails:[],limite:d.limiteColaboradores,emailAlterado:'',operacao:'preparar',eventoId:'',atualizadoEm:serverTimestamp()});
    return 'preparando';
  });
  if(fase==='pronto')return;
  const [acessos,convites]=await Promise.all([todos(id,'acessosWeb'),todos(id,'convitesWeb')]);
  const emails=[...new Set([...acessos.filter(a=>a.papel==='colaborador'&&a.revogado!==true),...convites.filter(c=>c.papel==='colaborador'&&['pendente','aceito'].includes(c.situacao))].map(a=>String(a.email).trim().toLowerCase()))].sort();
  if(emails.length>100||emails.some(v=>!/^\S+@\S+\.\S+$/.test(v)||v.includes('/')))throw new Error('Equipe legada precisa de conferência manual. Nenhum convite novo foi liberado.');
  await runTransaction(db,async tx=>{
    const [est,atual]=await Promise.all([tx.get(e),tx.get(g)]);
    if(atual.data()?.fase==='pronto')return;
    const limite=est.data()?.limiteColaboradores;
    if(atual.data()?.fase!=='preparando'||!Number.isInteger(limite)||limite<0||limite>100)throw new Error('Preparação inválida; confira o Core.');
    tx.update(g,{fase:'pronto',emails,limite,operacao:'migrar',atualizadoEm:serverTimestamp()});
  });
}

export async function consultarEstadoGestaoUsuarios(id:string):Promise<{fase:string|null;ocupadas:number|null}>{
  const s=await getDocFromServer(ref(id));
  if(!s.exists())return {fase:null,ocupadas:null};
  const d=s.data();
  if(d.fase==='pronto'&&!Array.isArray(d.emails))throw Error('Reserva da equipe inválida.');
  return {fase:String(d.fase),ocupadas:d.fase==='pronto'?d.emails.length:null};
}
