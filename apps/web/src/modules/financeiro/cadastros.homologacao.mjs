/** Somente Web DEV, piloto real, responsável autenticado, autorização explícita no console.
 * Não integra dados reais com simulação. Não grava via SDK, não lê ou imprime tokens.
 * Limpeza pela rota normal, auditoria preservada. */
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp,demoVisual} from '../../services/firebase-auth';
import {cadastrosAtivos,chamarCadastros} from './cadastros.service';
import {novoRascunho} from './cadastros.model.mjs';
const CONF='HOMOLOGAR CADASTROS PILOTO';
const projeto='gestao-mobbi-v2',tenant='0MDFf7OZb2iDZSBPABP5';
const chave='mobbi:cadastros:homologacao:v1:'+tenant;
const plano=[['fornecedores','fornecedor'],['pessoas','pessoa'],['categorias','categoria'],['categorias','subcategoria'],['contas','conta'],['formas-de-pagamento','forma']];
let ocupado=false;
function contexto(confirmacao){
 if(confirmacao!==CONF||!import.meta.env.DEV||demoVisual||!['http://127.0.0.1:5173','http://localhost:5173'].includes(location.origin)||!location.pathname.startsWith('/web/financeiro/cadastros')||!cadastrosAtivos(tenant)||import.meta.env.VITE_MOBBI_FINANCEIRO_RECEBIMENTOS_ATIVO==='1')throw Error('Somente Web original DEV, Cadastros ON, Recebimentos OFF e confirmação explícita.');
 const app=getWebFirebaseApp(),u=getAuth(app).currentUser;if(app.options.projectId!==projeto||!u||u.uid!==import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID||import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT!==tenant)throw Error('Responsável do piloto não confirmado.');
 return {uid:u.uid,call:entrada=>chamarCadastros(tenant,u.uid,entrada)};
}
function manifesto(uid){const raw=localStorage.getItem(chave);if(!raw)return null;const m=JSON.parse(raw);if(m.uid!==uid||!/^homcad_[a-f0-9]{32}$/.test(m.prefixo))throw Error('Manifesto de teste inválido ou de outro usuário. Não excluir.');return m;}
const id=(m,s)=>`${m.prefixo}_${s}`;
const marca=m=>`HOMOLOGACAO CADASTROS ${m.prefixo}`;
const nome=(m,s)=>`TESTE ${m.prefixo} ${s}`;
const listar=c=>c.call({acao:'listar'});
const achar=(r,m,secao,s)=>r.base[secao].find(x=>x.id===id(m,s));
function verificar(r,m,secao,s){const x=achar(r,m,secao,s);if(x&&(x.observacoes!==marca(m)||![nome(m,s),nome(m,s)+' editado'].includes(x.nome)||x.jaUtilizado!==false))throw Error('Registro não corresponde ao teste intacto. Limpeza bloqueada: '+s);return x;}
function acao(r,m,secao,s,a,op,draft){return {acao:a,secao,id:id(m,s),revisao:r.revisoes[secao],operacaoId:id(m,op),...(draft?{draft}:{})};}
async function remover(c,m){let r=await listar(c);for(const [secao,s] of [...plano].reverse()){if(!verificar(r,m,secao,s))continue;r=await c.call(acao(r,m,secao,s,'excluir','limpar_'+s));if(achar(r,m,secao,s))throw Error('Exclusão não confirmada: '+s);}
 r=await listar(c);if(plano.some(([secao,s])=>achar(r,m,secao,s)))throw Error('Ainda há registros do teste.');localStorage.removeItem(chave);console.info('OK LIMPEZA: somente IDs do manifesto removidos; eventos de auditoria e revisões preservados.');}
async function bloqueio(c,entrada,regex){let negado=false;try{await c.call(entrada);}catch(e){if(!regex.test(String(e?.message)))throw e;negado=true;}if(!negado)throw Error('Operação deveria ser negada: '+entrada.acao);}
export async function executarHomologacao(confirmacao){if(ocupado)throw Error('Homologação em andamento.');const c=contexto(confirmacao);if(manifesto(c.uid))throw Error('Existe teste anterior. Execute limparHomologacao primeiro.');ocupado=true;
 const m={uid:c.uid,prefixo:'homcad_'+crypto.randomUUID().replaceAll('-','')};
 try{let r=await listar(c);if(plano.some(([secao,s])=>achar(r,m,secao,s)))throw Error('Colisão de IDs; não iniciar.');localStorage.setItem(chave,JSON.stringify(m));
 const campos={pessoa:{papeis:['Funcionário','Beneficiário']},categoria:{natureza:'Despesa'},subcategoria:{natureza:'Despesa',paiId:id(m,'categoria')},conta:{tipoConta:'Caixa físico',saldoInicial:'0,00'},forma:{metodo:'Débito',operadora:m.prefixo,bandeira:'Teste',terminal:m.prefixo,taxa:'1,50',prazo:'1',contaId:id(m,'conta')}};
 for(const [secao,s] of plano){const draft={...novoRascunho(secao),nome:nome(m,s),observacoes:marca(m),...(campos[s]??{})};const op=acao(r,m,secao,s,'criar','criar_'+s,draft);r=await c.call(op);if(!verificar(r,m,secao,s))throw Error('Criação não confirmada: '+s);if(s==='fornecedor'){const rep=await c.call(op);if(rep.repetida!==true||rep.revisoes[secao]!==r.revisoes[secao])throw Error('Idempotência não confirmada.');r=rep;}console.info('OK CRIAR: '+s);}
 r=await listar(c);for(const [secao,s] of plano)if(!verificar(r,m,secao,s))throw Error('Persistência não confirmada: '+s);
 await bloqueio(c,acao(r,m,'categorias','categoria','excluir','negar_categoria'),/subcategorias/i);await bloqueio(c,acao(r,m,'contas','conta','excluir','negar_conta'),/formas/i);
 const draft={...novoRascunho('fornecedores'),nome:nome(m,'fornecedor')+' editado',observacoes:marca(m)};const ed=acao(r,m,'fornecedores','fornecedor','editar','editar_fornecedor',draft);r=await c.call(ed);if(verificar(r,m,'fornecedores','fornecedor')?.nome!==draft.nome)throw Error('Edição não confirmada.');await bloqueio(c,{...ed,operacaoId:id(m,'editar_stale')},/atualizado/i);
 r=await c.call(acao(r,m,'pessoas','pessoa','status','desativar_pessoa'));if(verificar(r,m,'pessoas','pessoa')?.ativo!==false)throw Error('Desativação não confirmada.');r=await c.call(acao(r,m,'pessoas','pessoa','status','reativar_pessoa'));if(verificar(r,m,'pessoas','pessoa')?.ativo!==true)throw Error('Reativação não confirmada.');
 console.info('OK HOMOLOGAÇÃO: cinco áreas, persistência, idempotência, revisão, vínculos, edição, desativação e reativação.');await remover(c,m);return 'OK HOMOLOGAÇÃO E LIMPEZA';
 }catch(e){console.error('PARE: '+String(e?.message||e)+'. Se houver manifesto, use limparHomologacao após conferir o estado. Não repita a criação.');throw e;}finally{ocupado=false;}}
export async function limparHomologacao(confirmacao){if(ocupado)throw Error('Homologação em andamento.');const c=contexto(confirmacao),m=manifesto(c.uid);if(!m){console.info('Nenhum manifesto de teste neste navegador.');return;}ocupado=true;try{await remover(c,m);}finally{ocupado=false;}}
