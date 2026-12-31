import {useEffect,useState} from 'react';
import {consultarPreferencias,preferenciasAtivas} from './preferenciasOperacionais.service';
import type {AcaoPreferencia} from './preferenciasOperacionais.model.mjs';
export function usePreferenciasOperacionais(id:string,uid:string,papel:string){
 const ativa=papel==='responsavel'&&preferenciasAtivas(),chave=`${id}:${uid}`;
 const [estado,setEstado]=useState<{chave:string;ocultas:AcaoPreferencia[]|null;erro:boolean}|null>(null);
 useEffect(()=>{if(!ativa)return;let vivo=true;setEstado(null);void consultarPreferencias(id,uid).then(ocultas=>{if(vivo)setEstado({chave,ocultas,erro:false});}).catch(()=>{if(vivo)setEstado({chave,ocultas:null,erro:true});});return()=>{vivo=false;};},[ativa,id,uid,chave]);
 return ativa?{ocultas:estado?.chave===chave?estado.ocultas:null,erro:estado?.chave===chave&&estado.erro}:{ocultas:[],erro:false};
}
