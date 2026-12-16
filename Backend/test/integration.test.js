const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const net=require('node:net');
const {spawn}=require('node:child_process');
const crypto=require('node:crypto');
const fs=require('node:fs');
const dotenv=require('dotenv');

dotenv.config({path:path.join(__dirname,'..','.env')});

const delay=milliseconds=>new Promise(resolve=>setTimeout(resolve,milliseconds));

async function availablePort(){
return new Promise((resolve,reject)=>{
const probe=net.createServer();
probe.once('error',reject);
probe.listen(0,'127.0.0.1',()=>{const port=probe.address().port;probe.close(error=>error?reject(error):resolve(port));});
});
}

function startBackend(port){
const child=spawn(process.execPath,['server.js'],{
cwd:path.join(__dirname,'..'),
env:{...process.env,NODE_ENV:'production',HOST:'127.0.0.1',PORT:String(port),TRUST_PROXY:'loopback'},
stdio:['ignore','pipe','pipe']
});
let output='';
child.stdout.on('data',chunk=>{output+=chunk.toString();});
child.stderr.on('data',chunk=>{output+=chunk.toString();});
return {child,getOutput:()=>output};
}

async function waitForBackend(backend,baseUrl){
const deadline=Date.now()+15000;
while(Date.now()<deadline){
if(backend.child.exitCode!==null)throw Error('Backend exited during startup: '+backend.getOutput().slice(-1200));
try{const response=await fetch(baseUrl+'/health',{signal:AbortSignal.timeout(2000)});if(response.ok)return;}catch(_){}
await delay(150);
}
throw Error('Backend did not become healthy: '+backend.getOutput().slice(-1200));
}

function waitForExit(child,timeoutMs){
return new Promise(resolve=>{
if(child.exitCode!==null||child.signalCode!==null)return resolve(true);
let settled=false;
const finish=exited=>{
if(settled)return;
settled=true;
clearTimeout(timer);
child.removeListener('exit',onExit);
child.removeListener('error',onExit);
resolve(exited);
};
const onExit=()=>finish(true);
const timer=setTimeout(()=>finish(false),timeoutMs);
child.once('exit',onExit);
child.once('error',onExit);
});
}

async function stopBackend(backend){
if(!backend||backend.child.exitCode!==null||backend.child.signalCode!==null)return;
backend.child.kill('SIGTERM');
if(await waitForExit(backend.child,7000))return;
backend.child.kill();
if(!(await waitForExit(backend.child,7000)))throw Error('Backend child did not exit within 14 seconds');
}

async function cleanupAccounts(usernames){
if(process.env.TEST_CLEANUP!=='1'||!process.env.TEST_DB_USER||!process.env.TEST_DB_PASSWORD||!usernames.length)return false;
const mysql=require('mysql2/promise');
const config={host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),database:process.env.DB_NAME||'portfolio_website',user:process.env.TEST_DB_USER,password:process.env.TEST_DB_PASSWORD};
if(process.env.DB_SSL_CA)config.ssl={ca:fs.readFileSync(process.env.DB_SSL_CA),rejectUnauthorized:true};
config.connectTimeout=10000;
const connection=await mysql.createConnection(config);
try{await connection.execute('DELETE FROM users WHERE username IN ('+usernames.map(()=>'?').join(',')+')',usernames);}
finally{await connection.end();}
return true;
}

async function request(baseUrl,route,{method='GET',body,cookie}={}){
const headers={'X-Forwarded-Proto':'https','Connection':'close'};
if(body!==undefined)headers['Content-Type']='application/json';
if(cookie)headers.Cookie=cookie;
const response=await fetch(baseUrl+route,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
const text=await response.text();
let json=null;
try{json=JSON.parse(text);}catch(_){}
const rawCookie=response.headers.get('set-cookie');
return {status:response.status,json,cookie:rawCookie?rawCookie.split(';')[0]:null,setCookie:rawCookie};
}

function portfolio(fullName,visibility='private',suffix=''){
return {
'full-name':fullName,major:'Computer Science',graduation:'2030-05',
headline:`SQL probe ' OR '1'='1 -- ${suffix}`,
bio:`<img src=x onerror=window.__auditXss=1> ' OR 1=1 -- ${suffix}`,
skills:'AuditSkill, SQL Review','project-name':'Audit Project',
'project-description':'Disposable integration test','project-contribution':'Verification',
'project-tools':'Node.js, MySQL','project-link':'',visibility
};
}

test('production API integration and persistent sessions',{timeout:180000},async t=>{
const port=await availablePort();
const baseUrl=`http://127.0.0.1:${port}/api`;
const token=crypto.randomBytes(8).toString('hex');
const accounts=[
{'first-name':'Integration','last-name':'Alpha',username:`inttest_${token}_a`,email:`inttest-${token}-a@example.invalid`,password:`Test-${token}-Alpha9!`},
{'first-name':'Integration','last-name':'Beta',username:`inttest_${token}_b`,email:`inttest-${token}-b@example.invalid`,password:`Test-${token}-Beta9!`}
];
const createdUsernames=[];
let backend=startBackend(port);
let cookieA='';
let cookieB='';
try{
await waitForBackend(backend,baseUrl);
await t.test('database health endpoint',async()=>{const result=await request(baseUrl,'/health');assert.equal(result.status,200);assert.equal(result.json.ok,true);});
await t.test('anonymous session state',async()=>{const result=await request(baseUrl,'/session');assert.equal(result.status,200);assert.equal(result.json.authenticated,false);});
await t.test('registration and secure production cookie',async()=>{const result=await request(baseUrl,'/register',{method:'POST',body:accounts[0]});assert.equal(result.status,201);createdUsernames.push(accounts[0].username);assert.ok(result.cookie);assert.match(result.setCookie,/;\s*Secure(?:;|$)/i);assert.match(result.setCookie,/;\s*HttpOnly(?:;|$)/i);assert.match(result.setCookie,/SameSite=Strict/i);cookieA=result.cookie;});
await t.test('duplicate account rejected',async()=>{const result=await request(baseUrl,'/register',{method:'POST',body:accounts[0]});assert.equal(result.status,409);});
await t.test('invalid credentials rejected',async()=>{const result=await request(baseUrl,'/login',{method:'POST',body:{email:accounts[0].email,password:`wrong-${token}`}});assert.equal(result.status,401);});
await t.test('valid login rotates to a secure session',async()=>{const result=await request(baseUrl,'/login',{method:'POST',body:{email:accounts[0].email,password:accounts[0].password}});assert.equal(result.status,200);assert.ok(result.cookie);assert.match(result.setCookie,/;\s*Secure(?:;|$)/i);cookieA=result.cookie;});

await stopBackend(backend);
backend=startBackend(port);
await waitForBackend(backend,baseUrl);
await t.test('session survives backend restart',async()=>{const result=await request(baseUrl,'/session',{cookie:cookieA});assert.equal(result.status,200);assert.equal(result.json.authenticated,true);assert.equal(result.json.username,accounts[0].username);});
await t.test('authenticated portfolio read',async()=>{const result=await request(baseUrl,'/portfolio',{cookie:cookieA});assert.equal(result.status,200);});
await t.test('portfolio create and SQL payload round trip',async()=>{const data=portfolio('Integration Alpha','private',token);const saved=await request(baseUrl,'/portfolio',{method:'PUT',body:data,cookie:cookieA});const read=await request(baseUrl,'/portfolio',{cookie:cookieA});assert.equal(saved.status,200);assert.equal(read.status,200);assert.equal(read.json.headline,data.headline);assert.equal(read.json.bio,data.bio);assert.equal(read.json['project-name'],'Audit Project');});
await t.test('project and skill removal through update',async()=>{const data=portfolio('Integration Alpha','private',token);data['project-name']='';data.skills='';const saved=await request(baseUrl,'/portfolio',{method:'PUT',body:data,cookie:cookieA});const read=await request(baseUrl,'/portfolio',{cookie:cookieA});assert.equal(saved.status,200);assert.equal(read.json['project-name'],'');assert.equal(read.json.skills,'');});
await t.test('private portfolio is not public',async()=>{const result=await request(baseUrl,`/public/${accounts[0].username}`);assert.equal(result.status,404);});
await t.test('second disposable account registration',async()=>{const result=await request(baseUrl,'/register',{method:'POST',body:accounts[1]});assert.equal(result.status,201);createdUsernames.push(accounts[1].username);assert.ok(result.cookie);cookieB=result.cookie;});
await t.test('account isolation on portfolio reads',async()=>{const result=await request(baseUrl,'/portfolio',{cookie:cookieB});assert.equal(result.status,200);assert.equal(result.json['full-name'],'Integration Beta');});
await t.test('account isolation on updates',async()=>{const data=portfolio('Integration Beta Updated','private',token);data.headline='Account B private edit';data.bio='Account B data';data['project-name']='';const saved=await request(baseUrl,'/portfolio',{method:'PUT',body:data,cookie:cookieB});const readA=await request(baseUrl,'/portfolio',{cookie:cookieA});const readB=await request(baseUrl,'/portfolio',{cookie:cookieB});assert.equal(saved.status,200);assert.equal(readA.json['full-name'],'Integration Alpha');assert.equal(readB.json['full-name'],'Integration Beta Updated');});
await t.test('other account cannot read private portfolio',async()=>{const result=await request(baseUrl,`/public/${accounts[0].username}`,{cookie:cookieB});assert.equal(result.status,404);});
await t.test('published portfolio is public',async()=>{const data=portfolio('Integration Alpha','public',token);const saved=await request(baseUrl,'/portfolio',{method:'PUT',body:data,cookie:cookieA});const read=await request(baseUrl,`/public/${accounts[0].username}`);assert.equal(saved.status,200);assert.equal(read.status,200);assert.equal(read.json['full-name'],'Integration Alpha');});
await t.test('unpublished portfolio becomes private again',async()=>{const data=portfolio('Integration Alpha','private',token);const saved=await request(baseUrl,'/portfolio',{method:'PUT',body:data,cookie:cookieA});const read=await request(baseUrl,`/public/${accounts[0].username}`);assert.equal(saved.status,200);assert.equal(read.status,404);});
await t.test('logout invalidates the session',async()=>{const logout=await request(baseUrl,'/logout',{method:'POST',body:{},cookie:cookieA});const sessionResult=await request(baseUrl,'/session',{cookie:cookieA});const protectedResult=await request(baseUrl,'/portfolio',{cookie:cookieA});assert.equal(logout.status,200);assert.equal(sessionResult.json.authenticated,false);assert.equal(protectedResult.status,401);});
await request(baseUrl,'/logout',{method:'POST',body:{},cookie:cookieB});
}finally{
await stopBackend(backend);
const cleaned=await cleanupAccounts(createdUsernames);
if(!cleaned&&createdUsernames.length)console.log('Disposable test accounts remain (app role cannot delete users): '+createdUsernames.join(', '));
}
});
