async function api(path,method='GET',body){
 const response=await fetch('/api'+path,{method,credentials:'same-origin',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 const result=await response.json().catch(()=>({error:'Backend unavailable. Open the site through the Node server.'}));
 if(!response.ok)throw Object.assign(new Error(result.error||'Request failed'),{status:response.status});
 return result;
}
