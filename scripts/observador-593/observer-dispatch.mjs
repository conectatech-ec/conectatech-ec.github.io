// Adapter for the existing commercial receiver and original publisher only.
export const observerContract='CT593_OBSERVER_V1';
const repo='conectatech-ec/conectatech-ec.github.io';
const branch='automatizacion/piloto-cloud-3sku-20261015';
const workflow='publicar-corte-comercial-593.yml';
const sha64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function observerReady(env){return !!env.COMMERCIAL_ACTIONS_TOKEN&&env.COMMERCIAL_OBSERVER_READY===observerContract;}
export async function dispatchReport(env,sha,{fetcher=fetch}={}){
 if(!observerReady(env))return 'observer_not_ready';
 if(!sha64(sha))return 'invalid_source';
 try{
  const r=await fetcher('https://api.github.com/repos/'+repo+'/actions/workflows/'+workflow+'/dispatches',{
   method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),
   headers:{Authorization:'Bearer '+env.COMMERCIAL_ACTIONS_TOKEN,Accept:'application/vnd.github+json',
    'Content-Type':'application/json','User-Agent':'CONECTATECH-593','X-GitHub-Api-Version':'2022-11-28'},
   body:JSON.stringify({ref:branch,inputs:{source_sha256:sha,verify_only:false}})});
  return r.status===204?'triggered':'dispatch_denied';
 }catch{return 'dispatch_unavailable';}
}
async function boundedText(response,limit,signal){
 const length=response.headers.get('Content-Length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit))throw Error('response_bound');
 const reader=response.body?.getReader();if(!reader)return '';
 let rejectAbort;const aborted=new Promise((_,reject)=>{rejectAbort=reject;});
 const onAbort=()=>rejectAbort(Error('response_timeout'));
 signal.addEventListener('abort',onAbort,{once:true});
 const chunks=[];let size=0;
 try{
  if(signal.aborted)throw Error('response_timeout');
  while(true){
   const {done,value}=await Promise.race([reader.read(),aborted]);if(done)break;
   size+=value.byteLength;if(size>limit)throw Error('response_bound');chunks.push(value);
  }
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 }finally{signal.removeEventListener('abort',onAbort);reader.cancel().catch(()=>{});}
}
function advertisedMain(text){
 const bytes=new TextEncoder().encode(text),decoder=new TextDecoder('utf-8',{fatal:true});let offset=0;
 const packet=()=>{
  const header=decoder.decode(bytes.slice(offset,offset+4));if(!/^[a-fA-F0-9]{4}$/.test(header))throw Error('packet_header');
  const size=parseInt(header,16);offset+=4;
  if(size===0)return null;
  if(size<4||offset+size-4>bytes.length)throw Error('packet_length');
  const value=decoder.decode(bytes.slice(offset,offset+size-4));offset+=size-4;return value;
 };
 if(packet()!=='# service=git-upload-pack\n'||packet()!==null)return null;
 let first=true,main=null;
 while(offset<bytes.length){
  const value=packet();
  if(value===null)return offset===bytes.length?main:null;
  if(!value.endsWith('\n'))return null;
  let line=value.slice(0,-1);const nul=line.indexOf('\0');
  if(nul>=0){if(!first||line.indexOf('\0',nul+1)>=0)return null;line=line.slice(0,nul);}
  const match=/^([a-f0-9]{40}) ([^\s\0]+)$/.exec(line);if(!match)return null;
  if(match[2]==='refs/heads/main'){if(main!==null)return null;main=match[1];}
  first=false;
 }
 return null;
}
async function exactOfficialMain(commit,fetcher,signal){
 const options={method:'GET',redirect:'manual',signal,headers:{Accept:'application/x-git-upload-pack-advertisement','User-Agent':'CONECTATECH-593'}};
 const response=await fetcher('https://github.com/'+repo+'.git/info/refs?service=git-upload-pack',options);
 if(!response.ok||response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/x-git-upload-pack-advertisement')return false;
 return advertisedMain(await boundedText(response,2000000,options.signal))===commit;
}
export async function verifyPublished593(sha,commit,validation,{fetcher=fetch}={}){
 if(!sha64(sha)||!/^([a-f0-9]{40})$/.test(commit||'')||!validation)return false;
 const options={redirect:'manual',signal:AbortSignal.timeout(10000),headers:{Accept:'application/vnd.github+json','User-Agent':'CONECTATECH-593'}};
 try{
  const [stateResult,ancestryResult]=await Promise.allSettled([
   fetcher('https://raw.githubusercontent.com/'+repo+'/'+commit+'/datos-593/estado-ultimo-corte.json',options),
   fetcher('https://api.github.com/repos/'+repo+'/compare/'+commit+'...main',options)]);
  if(stateResult.status!=='fulfilled'||!stateResult.value.ok)return false;
  const s=JSON.parse(await boundedText(stateResult.value,100000,options.signal));
  if(!(s.origen_sha256===sha&&s.fecha_corte===validation.cut_date&&s.revision_fuente?.generado_en===validation.generated_at))return false;
  if(ancestryResult.status==='fulfilled'&&ancestryResult.value.ok){
   const a=JSON.parse(await boundedText(ancestryResult.value,2000000,options.signal));
   return ['ahead','identical'].includes(a.status)&&a.merge_base_commit?.sha===commit;
  }
  return await exactOfficialMain(commit,fetcher,options.signal);
 }catch{return false;}
}
