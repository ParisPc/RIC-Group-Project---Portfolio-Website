require('dotenv').config({path:require('path').join(__dirname,'.env')});
const express=require('express'), mysql=require('mysql2/promise'), bcrypt=require('bcryptjs'), session=require('express-session'), path=require('path'), fs=require('fs');
const {rateLimit}=require('express-rate-limit');
const MySQLSessionStore=require('./mysql-session-store');
const app=express();
const isProduction=process.env.NODE_ENV==='production';
if((process.env.SESSION_SECRET||'').length<32) throw Error('Set SESSION_SECRET to at least 32 random characters');
function parseTrustProxy(value){
if(!value||!value.trim())return false;
const setting=value.trim();
if(setting==='*'||setting.toLowerCase()==='true')throw Error('TRUST_PROXY must name trusted proxy addresses or an exact hop count');
if(/^\d+$/.test(setting))return Number(setting);
const proxies=setting.split(',').map(proxy=>proxy.trim());
if(proxies.some(proxy=>!proxy))throw Error('TRUST_PROXY contains an empty proxy entry');
return proxies.length===1?proxies[0]:proxies;
}
const trustProxy=parseTrustProxy(process.env.TRUST_PROXY||'');
if(isProduction&&(!trustProxy||trustProxy===0))throw Error('Set TRUST_PROXY to the actual reverse-proxy address or hop count in production');
if(isProduction&&!process.env.DB_SSL_CA)throw Error('Set DB_SSL_CA to a trusted MySQL CA certificate in production');
app.set('trust proxy',trustProxy);
const db=mysql.createPool({host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),database:process.env.DB_NAME||'portfolio_website',user:process.env.DB_USER||'portfolio_app',password:process.env.DB_PASSWORD,dateStrings:true,connectionLimit:10,...(process.env.DB_SSL_CA?{ssl:{ca:fs.readFileSync(process.env.DB_SSL_CA),rejectUnauthorized:true}}:{})});
const sessionStore=new MySQLSessionStore(db);
app.disable('x-powered-by');
app.use(express.json({limit:'128kb'}));
app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');if(!['GET','HEAD','OPTIONS'].includes(req.method)&&!req.is('application/json'))return res.status(415).json({error:'JSON required'});next();});
sessionStore.on('storeError',error=>console.error('Session cleanup failed:',error.code||error.name));
app.use(session({name:'portfolio.sid',store:sessionStore,secret:process.env.SESSION_SECRET,resave:false,saveUninitialized:false,cookie:{httpOnly:true,secure:isProduction,sameSite:'strict',maxAge:28800000}}));
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
const fail=(status,message)=>Object.assign(Error(message),{status});
function field(b,k,max,required=false){const v=b[k]??'';if(typeof v!=='string'||v.trim().length>max||(required&&!v.trim()))throw fail(400,'Invalid '+k);return v.trim();}
const auth=(req,res,next)=>req.session.userId?next():res.status(401).json({error:'Sign in first'});
const limit=rateLimit({windowMs:900000,limit:30,handler:(req,res)=>res.status(429).json({error:'Too many attempts'})});
const signIn=(req,id)=>new Promise((resolve,reject)=>req.session.regenerate(e=>{if(e)return reject(e);req.session.userId=id;req.session.save(e=>e?reject(e):resolve());}));
app.get('/api/health',wrap(async(req,res)=>{await db.query('SELECT 1');res.json({ok:true});}));
app.get('/api/session',wrap(async(req,res)=>{
if(!req.session.userId)return res.json({authenticated:false});
const [[user]]=await db.execute('SELECT first_name,last_name,username FROM users WHERE user_id=?',[req.session.userId]);
if(!user)return res.json({authenticated:false});
const firstName=user.first_name;
res.json({authenticated:true,firstName,fullName:(firstName+' '+user.last_name).trim(),username:user.username});
}));
app.post('/api/register',limit,wrap(async(req,res)=>{
const b=req.body||{},first=field(b,'first-name',50,true),last=field(b,'last-name',50,true),username=field(b,'username',30,true),email=field(b,'email',100,true).toLowerCase(),password=b.password;
if(!/^[a-zA-Z0-9_-]{3,30}$/.test(username)||!/^\S+@\S+\.\S+$/.test(email)||typeof password!=='string'||password.length<8||Buffer.byteLength(password)>72)throw fail(400,'Use a valid email, username (3–30 characters) and password (8–72 bytes)');
const [r]=await db.execute('INSERT INTO users (first_name,last_name,username,email,password_hash) VALUES (?,?,?,?,?)',[first,last,username,email,await bcrypt.hash(password,12)]);
await signIn(req,r.insertId);res.status(201).json({ok:true});
}));
app.post('/api/login',limit,wrap(async(req,res)=>{
const b=req.body||{},email=field(b,'email',100,true).toLowerCase(),password=b.password;
if(typeof password!=='string'||Buffer.byteLength(password)>72)throw fail(400,'Invalid password');
const [rows]=await db.execute('SELECT user_id,password_hash FROM users WHERE email=?',[email]);
if(!rows[0]||!await bcrypt.compare(password,rows[0].password_hash))throw fail(401,'Incorrect email or password');
await signIn(req,rows[0].user_id);res.json({ok:true});
}));
app.post('/api/logout',auth,wrap(async(req,res)=>{await new Promise((resolve,reject)=>req.session.destroy(e=>e?reject(e):resolve()));res.clearCookie('portfolio.sid');res.json({ok:true});}));
async function load(c,u){
const [[e={}]]=await c.execute('SELECT field_of_study,end_date FROM education WHERE user_id=? ORDER BY education_id LIMIT 1',[u.user_id]);
const [s]=await c.execute('SELECT s.skill_name FROM skills s JOIN user_skills us ON s.skill_id=us.skill_id WHERE us.user_id=? ORDER BY s.skill_name',[u.user_id]);
const [[p={}]]=await c.execute('SELECT project_name,description,contribution,tools_used,project_url FROM projects WHERE portfolio_id=? ORDER BY project_id LIMIT 1',[u.portfolio_id||0]);
return {'full-name':u.first_name+' '+u.last_name,major:e.field_of_study||'',graduation:(e.end_date||'').slice(0,7),headline:u.headline||'',bio:u.about_me||'',skills:s.map(x=>x.skill_name).join(', '),'project-name':p.project_name||'','project-description':p.description||'','project-contribution':p.contribution||'','project-tools':p.tools_used||'','project-link':p.project_url||'',visibility:u.visibility||'private',username:u.username};
}
app.get('/api/portfolio',auth,wrap(async(req,res)=>{const [[u]]=await db.execute('SELECT u.user_id,u.first_name,u.last_name,u.username,p.portfolio_id,p.headline,p.about_me,p.visibility FROM users u LEFT JOIN portfolios p ON p.user_id=u.user_id WHERE u.user_id=?',[req.session.userId]);if(!u)throw fail(404,'Account not found');res.json(await load(db,u));}));
app.get('/api/public/:username',wrap(async(req,res)=>{const c=await db.getConnection();try{await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');await c.beginTransaction();const [[u]]=await c.execute('SELECT * FROM public_portfolios WHERE username=?',[req.params.username]);if(!u)throw fail(404,'Public portfolio not found');const result=await load(c,{...u,visibility:'public'});await c.commit();res.json(result);}catch(e){await c.rollback();throw e;}finally{c.release();}}));
app.put('/api/portfolio',auth,wrap(async(req,res)=>{
const b=req.body||{},id=req.session.userId,n=field(b,'full-name',101,true).split(/\s+/),first=n.shift(),last=n.join(' ');
if(first.length>50||!last||last.length>50)throw fail(400,'Enter first and last name');
const major=field(b,'major',100,true),grad=field(b,'graduation',7),headline=field(b,'headline',255),bio=field(b,'bio',12000),project=field(b,'project-name',100),description=field(b,'project-description',12000),contribution=field(b,'project-contribution',12000),tools=field(b,'project-tools',255),link=field(b,'project-link',255),visibility=field(b,'visibility',7)||'private';
if(!['private','public'].includes(visibility)||grad&&!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(grad))throw fail(400,'Invalid graduation or visibility');
if(link){try{if(!['http:','https:'].includes(new URL(link).protocol))throw Error();}catch{throw fail(400,'Invalid project URL');}}
const skills=[...new Map(field(b,'skills',4000).split(',').map(x=>x.trim()).filter(Boolean).map(x=>[x.toLowerCase(),x])).values()].sort();
if(skills.length>50||skills.some(x=>x.length>100))throw fail(400,'Too many skills or skill name too long');
const c=await db.getConnection();try{await c.beginTransaction();
await c.execute('UPDATE users SET first_name=?,last_name=? WHERE user_id=?',[first,last,id]);
await c.execute('INSERT INTO portfolios (user_id,headline,about_me,visibility) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE headline=?,about_me=?,visibility=?',[id,headline,bio,visibility,headline,bio,visibility]);
const [[p]]=await c.execute('SELECT portfolio_id FROM portfolios WHERE user_id=?',[id]);
const [[e]]=await c.execute('SELECT education_id FROM education WHERE user_id=? ORDER BY education_id LIMIT 1',[id]);
if(e)await c.execute('UPDATE education SET field_of_study=?,end_date=? WHERE education_id=?',[major,grad?grad+'-01':null,e.education_id]);
else await c.execute('INSERT INTO education (user_id,field_of_study,end_date) VALUES (?,?,?)',[id,major,grad?grad+'-01':null]);
const [[old]]=await c.execute('SELECT project_id FROM projects WHERE portfolio_id=? ORDER BY project_id LIMIT 1',[p.portfolio_id]);
if(project){if(old)await c.execute('UPDATE projects SET project_name=?,description=?,contribution=?,tools_used=?,project_url=? WHERE project_id=?',[project,description,contribution,tools,link,old.project_id]);else await c.execute('INSERT INTO projects (portfolio_id,project_name,description,contribution,tools_used,project_url) VALUES (?,?,?,?,?,?)',[p.portfolio_id,project,description,contribution,tools,link]);}
else if(old)await c.execute('DELETE FROM projects WHERE project_id=?',[old.project_id]);
const ids=[];for(const s of skills){await c.execute('INSERT INTO skills (skill_name) VALUES (?) ON DUPLICATE KEY UPDATE skill_name=skill_name',[s]);const [[row]]=await c.execute('SELECT skill_id FROM skills WHERE skill_name=?',[s]);ids.push(row.skill_id);await c.execute('INSERT INTO user_skills (user_id,skill_id) VALUES (?,?) ON DUPLICATE KEY UPDATE skill_id=skill_id',[id,row.skill_id]);}
if(ids.length)await c.execute('DELETE FROM user_skills WHERE user_id=? AND skill_id NOT IN ('+ids.map(()=>'?').join(',')+')',[id,...ids]);else await c.execute('DELETE FROM user_skills WHERE user_id=?',[id]);
await c.commit();res.json({ok:true});}catch(e){await c.rollback();throw e;}finally{c.release();}
}));
app.use('/api',(req,res)=>res.status(404).json({error:'Not found'}));
app.use(express.static(path.join(__dirname,'../Frontend')));
app.use((err,req,res,next)=>{if(err.code==='ER_DUP_ENTRY')return res.status(409).json({error:'Email or username already exists'});if(err.status&&err.status<500)return res.status(err.status).json({error:err.message});console.error(err.code||err.name);res.status(500).json({error:'Server or database error'});});
const port=process.env.PORT?Number(process.env.PORT):3000;
const host=(process.env.HOST||'127.0.0.1').trim();
if(!Number.isInteger(port)||port<1||port>65535)throw Error('PORT must be an integer from 1 to 65535');
if(!host)throw Error('HOST must not be empty');
async function start(){
await db.query('SELECT 1');
try{await db.query('SELECT session_id FROM portfolio_sessions LIMIT 0');}
catch(error){if(error.code==='ER_NO_SUCH_TABLE'||error.code==='ER_TABLEACCESS_DENIED_ERROR')throw Error('Apply Backend/migrations/001-portfolio-sessions.sql and grant the app account access before starting the backend');throw error;}
const server=app.listen(port,host,()=>console.log('Portfolio Bros ready on '+host+':'+port));
server.on('error',error=>{console.error('Backend listener failed:',error.code||error.name);sessionStore.close();db.end().finally(()=>process.exit(1));});
let shuttingDown=false;
const shutdown=()=>{
if(shuttingDown)return;
shuttingDown=true;
const shutdownDeadline=setTimeout(()=>{console.error('Backend shutdown timed out');sessionStore.close();process.exit(1);},15000);
const closeConnections=setTimeout(()=>{if(typeof server.closeAllConnections==='function')server.closeAllConnections();},5000);
server.close(()=>{clearTimeout(closeConnections);sessionStore.close();db.end().then(()=>{clearTimeout(shutdownDeadline);process.exit(0);}).catch(error=>{clearTimeout(shutdownDeadline);console.error('Database shutdown failed:',error.code||error.name);process.exit(1);});});
};
process.once('SIGINT',shutdown);
process.once('SIGTERM',shutdown);
}
start().catch(error=>{console.error('Backend startup failed:',error.message||error.code||error.name);sessionStore.close();db.end().finally(()=>process.exit(1));});
