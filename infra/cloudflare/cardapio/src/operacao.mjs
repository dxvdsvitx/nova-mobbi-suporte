// Exclusão pontual: uma transação, consulta de existência (limit 1) e uma exclusão.
export class Falha extends Error {
  constructor(status,message){super(message);this.status=status;}
}
const idValido=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
export function validarPedido(p){
  if(!p||!idValido(p.estabelecimentoId)||!idValido(p.categoriaId)||Object.keys(p).some(k=>!['estabelecimentoId','categoriaId'].includes(k)))throw new Falha(400,'Categoria inválida.');
  return {estabelecimentoId:p.estabelecimentoId,categoriaId:p.categoriaId};
}
export async function excluirCategoriaVazia(tx,identidade,pedido){
  const {estabelecimentoId:id,categoriaId}=validarPedido(pedido);
  if(!idValido(identidade?.uid)||typeof identidade.email!=='string')throw new Falha(401,'Sessão inválida.');
  const base=`estabelecimentos/${id}`,categoria=`${base}/cardapioCategorias/${categoriaId}`;
  const [a,e,p,c]=await tx.ler([`acessosWeb/${identidade.uid}`,base,`planosWeb/${id}`,categoria]);
  if(!a||a.uid!==identidade.uid||a.email!==identidade.email||a.estabelecimentoId!==id||a.ativo!==true||a.papel!=='responsavel'||!e||e.situacao!=='ativo'||!['essencial','plus','pro'].includes(e.plano)||!p||p.estabelecimentoId!==id||p.plano!==e.plano)throw new Falha(403,'Somente o responsável ativo deste estabelecimento pode excluir categorias.');
  if(!c)return {excluida:true}; // Repetição segura quando resposta anterior se perdeu.
  if(await tx.temItem(base,categoriaId))throw new Falha(409,'Esta categoria possui itens vinculados. Altere a categoria de todos esses itens antes de excluir.');
  await tx.excluir(categoria);
  return {excluida:true};
}
