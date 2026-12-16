const session=require('express-session');

class MySQLSessionStore extends session.Store{
constructor(pool,{defaultTtlMs=28800000,cleanupIntervalMs=3600000}={}){
super();
this.pool=pool;
this.defaultTtlMs=defaultTtlMs;
this.cleanupTimer=cleanupIntervalMs>0?setInterval(()=>this.pool.execute('DELETE FROM portfolio_sessions WHERE expires_at<=?',[Date.now()]).catch(error=>this.emit('storeError',error)),cleanupIntervalMs):null;
if(this.cleanupTimer)this.cleanupTimer.unref();
}

expiresAt(sessionData){
const expires=sessionData.cookie&&sessionData.cookie.expires?new Date(sessionData.cookie.expires).getTime():Date.now()+this.defaultTtlMs;
return Number.isFinite(expires)?Math.max(0,Math.floor(expires)):Date.now()+this.defaultTtlMs;
}

run(callback,operation){
const done=typeof callback==='function'?callback:()=>{};
Promise.resolve().then(operation).then(result=>done(null,result),done);
}

get(sessionId,callback){
this.run(callback,async()=>{
const [rows]=await this.pool.execute('SELECT session_data,expires_at FROM portfolio_sessions WHERE session_id=?',[sessionId]);
if(!rows.length)return null;
if(Number(rows[0].expires_at)<=Date.now()){
await this.pool.execute('DELETE FROM portfolio_sessions WHERE session_id=?',[sessionId]);
return null;
}
return JSON.parse(rows[0].session_data);
});
}

set(sessionId,sessionData,callback){
this.run(callback,async()=>{
await this.pool.execute('INSERT INTO portfolio_sessions (session_id,expires_at,session_data) VALUES (?,?,?) ON DUPLICATE KEY UPDATE expires_at=VALUES(expires_at),session_data=VALUES(session_data)',[sessionId,this.expiresAt(sessionData),JSON.stringify(sessionData)]);
});
}

touch(sessionId,sessionData,callback){
this.run(callback,async()=>{
await this.pool.execute('UPDATE portfolio_sessions SET expires_at=?,session_data=? WHERE session_id=?',[this.expiresAt(sessionData),JSON.stringify(sessionData),sessionId]);
});
}

destroy(sessionId,callback){
this.run(callback,async()=>{
await this.pool.execute('DELETE FROM portfolio_sessions WHERE session_id=?',[sessionId]);
});
}

clear(callback){
this.run(callback,async()=>{
await this.pool.execute('DELETE FROM portfolio_sessions');
});
}

length(callback){
this.run(callback,async()=>{
const [[row]]=await this.pool.execute('SELECT COUNT(*) AS count FROM portfolio_sessions WHERE expires_at>?',[Date.now()]);
return Number(row.count);
});
}

close(){
if(this.cleanupTimer)clearInterval(this.cleanupTimer);
}
}

module.exports=MySQLSessionStore;
