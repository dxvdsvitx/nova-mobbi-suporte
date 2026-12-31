// Valores de formulário continuam em decimal sem separador de milhar.
// Somente a apresentação usa agrupamento brasileiro; não altera o contrato do backend.
const limite = 99999999999;
const decimalDeCentavos = n => `${n<0?'-':''}${Math.floor(Math.abs(n)/100)},${String(Math.abs(n)%100).padStart(2,'0')}`;
export function mascararEdicaoMonetaria(texto, negativo=false){
 const s=String(texto).trim();
 if(!s)return '';
 if(s==='-'&&negativo)return '-';
 if(!/^-?[\d.,]+$/.test(s)||(!negativo&&s.startsWith('-')))return null;
 const digitos=s.replace(/\D/g,'');
 if(!digitos)return null;
 const n=Number(digitos);
 if(!Number.isSafeInteger(n)||n>limite)return null;
 return (s.startsWith('-')&&n===0?'-':'')+decimalDeCentavos(s.startsWith('-')?-n:n);
}
export function exibirMonetario(valor){
 const s=String(valor??'');
 if(!s||s==='-')return s;
 const m=/^(-?)(\d+)(?:[,.](\d{1,2}))?$/.exec(s);
 if(!m)return s;
 return `${m[1]}${m[2].replace(/\B(?=(\d{3})+(?!\d))/g,'.')},${(m[3]??'').padEnd(2,'0')}`;
}
// Colar texto monetário explícito (ex.: R$ 1.234,56) preserva o valor informado.
// Uma sequência de dígitos sem separador segue a mesma regra da digitação.
export function colarMonetario(texto, negativo=false){
 const s=String(texto).trim().replace(/^R\$\s*/,'').replace(/^(-)\s*R\$\s*/,'$1');
 const m=/^(-?)(\d+|\d{1,3}(?:\.\d{3})+),(\d{1,2})$/.exec(s);
 if(m)return mascararEdicaoMonetaria(`${m[1]}${m[2].replace(/\./g,'')}${m[3].padEnd(2,'0')}`,negativo);
 if(!/^-?\d+$/.test(s))return null;
 return mascararEdicaoMonetaria(s,negativo);
}
