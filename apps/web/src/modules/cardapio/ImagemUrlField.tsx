import { useEffect, useMemo, useState } from 'react';
import { Button, TextField } from '@mobbi/ui';

/** Campo visual para URLs de imagem. Sem upload, sem persistência adicional e sem requisição extra além da foto informada. */
export function ImagemUrlField({value,onChange,label='URL HTTPS da imagem (opcional)',compact=false,error}: {
  value:string;
  onChange:(url:string)=>void;
  label?:string;
  compact?:boolean;
  error?:string;
}) {
  const [falha,setFalha]=useState(false);
  useEffect(()=>setFalha(false),[value]);
  const urlValida=useMemo(()=>{
    if(!value.trim())return false;
    try { const url=new URL(value.trim()); return url.protocol==='https:' && Boolean(url.hostname); }
    catch {return false;}
  },[value]);
  const comImagem=urlValida&&!falha;
  const mensagem=!value.trim()?'Sem foto':!urlValida?'Confira o endereço HTTPS':'Foto não carregada';
  return <div className={`web-card__media${compact?' web-card__media--compact':''}`}>
    <div className={`web-card__media-preview${comImagem?' web-card__media-preview--filled':''}`} aria-label={comImagem?'Prévia da imagem informada':mensagem}>
      {comImagem?<img className="mobbi-image-cover" src={value.trim()} alt="Prévia do item" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFalha(true)}/>:
        <div className="web-card__media-placeholder">
          <svg viewBox="0 0 48 48" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="6" y="9" width="36" height="30" rx="4"/><circle cx="17" cy="19" r="3"/><path d="M7 33l10-9 8 7 7-10 9 12"/>
          </svg>
          <span>{mensagem}</span>
        </div>}
    </div>
    <div className="web-card__media-controls">
      <TextField label={label} type="url" maxLength={500} value={value} onChange={event=>onChange(event.target.value)}
        error={error} placeholder="https://exemplo.com/foto.jpg"/>
      <div className="web-card__media-foot">
        <p>A imagem será enquadrada automaticamente na moldura, sem deformação.</p>
        {value.trim()&&<Button variant="quiet" onClick={()=>onChange('')}>Remover foto</Button>}
      </div>
    </div>
  </div>;
}
