import {TextField,type TextFieldProps} from '@mobbi/ui';
import {colarMonetario,exibirMonetario,mascararEdicaoMonetaria} from './mascara-monetaria.mjs';
type Props=Omit<TextFieldProps,'value'|'defaultValue'|'onChange'|'onPaste'|'type'|'inputMode'> & {value:string;onValueChange:(v:string)=>void;negativo?:boolean};
/** Campo de reais: dígitos da direita para a esquerda; estado sem milhares. */
export function CampoMonetario({value,onValueChange,negativo=false,placeholder='0,00',...props}:Props){
 return <TextField {...props} type="text" inputMode={negativo?'text':'numeric'} autoComplete="off" placeholder={placeholder} value={exibirMonetario(value)} onChange={e=>{
  const proximo=mascararEdicaoMonetaria(e.target.value,negativo);
  if(proximo!==null)onValueChange(proximo);
 }} onPaste={e=>{
  e.preventDefault();
  const proximo=colarMonetario(e.clipboardData.getData('text'),negativo);
  if(proximo!==null)onValueChange(proximo);
 }}/>;
}
