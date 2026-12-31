import {CATALOGO} from './usuarios.model.mjs';
export const ACOES_PREFERENCIAS=Object.freeze(CATALOGO.find(g=>g.id==='pedidos').acoes.filter(([id])=>['pedidos.aceitar','pedidos.finalizar','pedidos.cancelar','pedidos.cobrar'].includes(id)).map(([id,label])=>[id.split('.')[1],label]));
const validas=new Set(ACOES_PREFERENCIAS.map(([id])=>id));
export function validarOcultas(v){if(!Array.isArray(v)||v.length>validas.size||new Set(v).size!==v.length||v.some(x=>!validas.has(x)))throw Error('Preferências inválidas.');return [...v];}
export function mostrarAcao(papel,concedida,ocultas,acao){return papel==='responsavel'?Array.isArray(ocultas)&&!ocultas.includes(acao):concedida===true;}
