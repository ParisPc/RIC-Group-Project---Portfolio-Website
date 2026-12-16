const form=document.getElementById('editor-form');
const message=document.getElementById('editor-message');
const fields=['full-name','major','graduation','headline','bio','skills','project-name','project-description','project-contribution','project-tools','project-link','visibility'];
const submit=form.querySelector('button[type="submit"]');
let username='';
function publicLink(visibility){
 const area=document.getElementById('public-link');area.replaceChildren();
 if(visibility==='public'&&username){const link=document.createElement('a');link.href='portfolio.html?user='+encodeURIComponent(username);link.textContent='Open public portfolio';area.append(link);}
}
async function init(){
 submit.disabled=true;
 try{const draft=await api('/portfolio');username=draft.username;for(const id of fields)document.getElementById(id).value=draft[id]||'';publicLink(draft.visibility);submit.disabled=false;message.textContent='Portfolio loaded.';}
 catch(e){if(e.status===401)location.replace('login.html');else message.textContent=e.message;}
}
form.addEventListener('submit',async e=>{
 e.preventDefault();submit.disabled=true;
 const data=Object.fromEntries(fields.map(id=>[id,document.getElementById(id).value.trim()]));
 try{await api('/portfolio','PUT',data);message.textContent='Portfolio saved to MySQL.';publicLink(data.visibility);}
 catch(e){message.textContent=e.message;if(e.status===401)location.replace('login.html');}
 finally{submit.disabled=false;}
});
document.getElementById('logout').addEventListener('click',async()=>{try{await api('/logout','POST',{});location.href='login.html';}catch(e){message.textContent=e.message;}});
init();
