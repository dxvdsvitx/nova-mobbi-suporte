/** Prévia explicitamente habilitada, somente no Vite DEV e loopback. Nenhum acesso remoto. */
export function deliveryPreviaLocal(){
 return import.meta.env.DEV && import.meta.env.VITE_MOBBI_DELIVERY_PREVIA==='1' && ['localhost','127.0.0.1','::1','[::1]'].includes(window.location.hostname);
}
