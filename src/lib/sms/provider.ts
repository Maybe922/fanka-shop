import "server-only";
export class SmsProviderError extends Error {
 status:number;retryAt:number;
 constructor(status:number,retryAt=0){super('接码通道暂不可用');this.status=status;this.retryAt=retryAt;}
}
export async function smsRequest(secret:string,path:string,method='GET',requestId?:string):Promise<Record<string,unknown>> {
 let response:Response;
 try {response=await fetch(`https://sms.qifeng-ai.com/api/v1/${path}`,{method,headers:{Authorization:`Bearer ${secret.trim()}`,...(requestId?{'X-Request-ID':requestId}:{})},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});}
 catch{throw new SmsProviderError(0);}
 let raw:unknown;try{raw=await response.json();}catch{throw new SmsProviderError(0);}
 const retry=response.headers.get('Retry-After');
 const retryAt=retry?(/^\d+$/.test(retry)?Date.now()+Number(retry)*1000:Date.parse(retry)):0;
 if(!response.ok)throw new SmsProviderError(response.status,Math.max(retryAt||0,typeof (raw as Record<string,unknown>)?.prepareAt==='number'?Number((raw as Record<string,unknown>).prepareAt):0,response.status===429?Date.now()+60000:0));
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new SmsProviderError(0);
 return raw as Record<string,unknown>;
}
