import {useEffect,useRef,useState,type RefObject} from 'react';
import {ativarIndicadorCarrossel,carrosselRolavel,cardsCarrossel,indiceCarrossel,mostrarCardCarrossel,posicoesCarrossel} from './carrossel-financeiro.mjs';
import './carrossel-financeiro.css';

/** Pontos de resumos selecionáveis acionam o filtro original; resumos informativos apenas navegam. */
export function IndicadoresCarrossel({trilho,rotulos,informativo=false,selecionado,contexto=''}:{trilho:RefObject<HTMLElement|null>;rotulos:readonly string[];informativo?:boolean;selecionado?:number;contexto?:string}){
 const [ativo,setAtivo]=useState(0),[visivel,setVisivel]=useState(false);
 const selecionadoRef=useRef(selecionado);selecionadoRef.current=selecionado;
 const posicaoRef=useRef(0);
 const chave=rotulos.join('|');
 useEffect(()=>{
  const el=trilho.current;if(!el)return;
  let tinhaOverflow=false,primeiro=true;
  const atualizar=()=>{
   const tem=carrosselRolavel(el);
   setVisivel(tem);
   if(tem){const i=indiceCarrossel(el.scrollLeft,posicoesCarrossel(el));posicaoRef.current=i;setAtivo(i);}
  };
  const redimensionar=()=>{
   const tem=carrosselRolavel(el);
   if(tem&&(primeiro||!tinhaOverflow))mostrarCardCarrossel(el,selecionadoRef.current??posicaoRef.current,true);
   primeiro=false;tinhaOverflow=tem;atualizar();
  };
  const clicar=(e:MouseEvent)=>{
   if(!(e.target instanceof Element))return;
   const i=cardsCarrossel(el).findIndex(c=>c.contains(e.target as Element));
   if(i>=0)mostrarCardCarrossel(el,i);
  };
  posicaoRef.current=selecionadoRef.current??0;
  redimensionar();
  const observer=new ResizeObserver(redimensionar);observer.observe(el);
  el.addEventListener('scroll',atualizar,{passive:true});el.addEventListener('click',clicar);
  return()=>{observer.disconnect();el.removeEventListener('scroll',atualizar);el.removeEventListener('click',clicar);};
 },[trilho,chave,contexto,informativo]);
 useEffect(()=>{if(selecionado!==undefined&&selecionado>=0)mostrarCardCarrossel(trilho.current,selecionado);},[trilho,selecionado]);
 return <div className="mobbi-carrossel-indicadores" role="group" aria-label="Navegar pelos resumos" hidden={!visivel}>{rotulos.map((rotulo,i)=><button type="button" key={rotulo} aria-label={`${!informativo&&selecionado!==undefined?'Selecionar':'Mostrar'} ${rotulo}`} aria-current={ativo===i?'true':undefined} onClick={()=>ativarIndicadorCarrossel(trilho.current,i,informativo||selecionado===undefined)}><span/></button>)}</div>;
}
