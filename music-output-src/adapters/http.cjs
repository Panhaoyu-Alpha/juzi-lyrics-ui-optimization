// Fetch transport for the SDK's axios-shaped request contract. HTTPS-only fixed provider.
module.exports=async function(options){
 const target=new URL(options.url||'',options.baseURL);
 if(target.protocol==='http:')target.protocol='https:';
 if(target.protocol!=='https:'||!(target.hostname==='kugou.com'||target.hostname.endsWith('.kugou.com')))throw new Error('Unsupported provider');
 for(const [name,value]of Object.entries(options.params||{})){if(value==null)continue;for(const part of (Array.isArray(value)?value:[value]))target.searchParams.append(name+(Array.isArray(value)?'[]':''),String(part));}
 const method=String(options.method||'GET').toUpperCase();if(!['GET','POST'].includes(method))throw new Error('Unsupported method');
 const headers=new Headers();for(const [name,value]of Object.entries(options.headers||{}))if(value!=null)headers.set(name,String(value));
 let body=method==='GET'?undefined:options.data;if(body&&typeof body==='object'&&!ArrayBuffer.isView(body)&&!(body instanceof ArrayBuffer)){body=JSON.stringify(body);if(!headers.has('Content-Type'))headers.set('Content-Type','application/json');}
 const response=await fetch(target,{method,headers,body,redirect:'manual',signal:AbortSignal.timeout(15000)});
 if(response.status>=300&&response.status<400)throw new Error('Provider redirect rejected');
 if(!response.ok)throw new Error('Provider HTTP '+response.status);
 const received=Object.fromEntries(response.headers);received['set-cookie']=typeof response.headers.getSetCookie==='function'?response.headers.getSetCookie():[];
 let data;if(options.responseType==='arraybuffer')data=Buffer.from(await response.arrayBuffer());else{data=await response.text();try{data=JSON.parse(data);}catch{}}
 return {status:response.status,headers:received,data};
};
