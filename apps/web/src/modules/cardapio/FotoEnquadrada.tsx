import {useEffect,useState, type CSSProperties, type SyntheticEvent} from 'react';

/**
 * Foto proporcional com moldura que se ajusta ao formato real do arquivo.
 * Sem faixas internas: a moldura acompanha a proporção (paisagem/retrato/quadrada).
 * Nunca modifica o arquivo, não usa processamento ou recorte da foto.
 */
export function FotoEnquadrada({url,alt='',className='',imagemClassName=''}:{
  url:string;alt?:string;className?:string;imagemClassName?:string;
}) {
  const [aspecto,setAspecto]=useState<number|null>(null);
  useEffect(()=>setAspecto(null),[url]);
  function ajustarImagem(e:SyntheticEvent<HTMLImageElement>){
    const {naturalWidth, naturalHeight}=e.currentTarget;
    if(naturalWidth>0&&naturalHeight>0){
      const proporcao=Math.min(10,Math.max(.1,naturalWidth/naturalHeight));
      setAspecto(proporcao);
    }
  }
  return <span className={`web-card__photo-frame ${className}`.trim()}
    style={{'--mobbi-photo-ratio':aspecto??1.2} as CSSProperties}>
    <img className={`web-card__photo-foreground ${imagemClassName}`.trim()}
      src={url} alt={alt} loading="lazy" referrerPolicy="no-referrer" onLoad={ajustarImagem}/>
  </span>;
}
