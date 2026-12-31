// Catálogo temporário, exclusivamente fictício. Cadastro real: Etapa 3.
export const CONTAS_DEMO=Object.freeze([Object.freeze({value:'banco_a_demo',label:'Banco A (DEMO)'}),Object.freeze({value:'banco_b_demo',label:'Banco B (DEMO)'})]);
const CAIXA=Object.freeze({value:'caixa_demo',label:'Caixa · dinheiro em espécie'});
export function opcoesDestinoDemo(metodo,contas=CONTAS_DEMO){
 if(metodo==='dinheiro')return [CAIXA];
 if(['debito_presencial','credito_presencial','pix_online','pix_presencial'].includes(metodo))return contas;
 return [];
}
export function resolverDestinoDemo(metodo,selecionado,contas=CONTAS_DEMO){const opcoes=opcoesDestinoDemo(metodo,contas);return opcoes.length===1?opcoes[0].value:opcoes.some(x=>x.value===selecionado)?selecionado:'';}
export function destinosDemoValidos(parcelas,destinos){return Array.isArray(parcelas)&&Array.isArray(destinos)&&parcelas.length>=1&&parcelas.length<=2&&destinos.length===parcelas.length&&parcelas.every((p,i)=>typeof destinos[i]==='string'&&opcoesDestinoDemo(p?.metodo).some(x=>x.value===destinos[i]));}
export function rotuloDestinoDemo(id){return [CAIXA,...CONTAS_DEMO].find(x=>x.value===id)?.label??null;}
