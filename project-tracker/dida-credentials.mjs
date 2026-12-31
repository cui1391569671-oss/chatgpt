export const didaCredentialUnavailable = '暂时无法读取滴答清单凭据，请稍后重试';

export function hasTrackerDidaCredential(env){
 return Boolean(env.DIDA_SHARED_TOKEN || legacyDidaToken(env));
}

function legacyDidaToken(env){
 const token=env.DIDA_API_TOKEN;
 return typeof token==='string'&&token.trim()?token:'';
}

// Central account secret. The legacy binding is used only as a safe migration fallback.
export async function resolveTrackerDidaCredential(env){
 const old=legacyDidaToken(env);
 if(!env.DIDA_SHARED_TOKEN)return {token:old,source:'legacy-unavailable'};
 try{
  const token=await env.DIDA_SHARED_TOKEN.get();
  if(typeof token!=='string'||!token.trim())throw new Error('missing-shared-token');
  if(old){
   const enc=new TextEncoder();
   const [a,b]=await Promise.all([crypto.subtle.digest('SHA-256',enc.encode(old)),crypto.subtle.digest('SHA-256',enc.encode(token))]);
   // Workers provides constant-time digest comparison; the fixed-length XOR fallback is for local runtimes.
   const left=new Uint8Array(a),right=new Uint8Array(b);
   let difference=0;
   for(let i=0;i<left.length;i++)difference|=left[i]^right[i];
   const equal=typeof crypto.subtle.timingSafeEqual==='function'?crypto.subtle.timingSafeEqual(a,b):difference===0;
   if(!equal)return {token:old,source:'legacy-mismatch'};
  }
  return {token,source:'store'};
 }catch{return {token:old,source:'legacy-unavailable'};}
}

export async function recordTrackerDidaSuccess(env,source){
 try{
  if(env.SERVICE_HUB_STATE)await env.SERVICE_HUB_STATE.put('project-tracker-dida-last-success',JSON.stringify({source,verifiedAt:new Date().toISOString(),status:'verified'}));
 }catch{console.warn('project-tracker-dida-status-write-failed');}
}
