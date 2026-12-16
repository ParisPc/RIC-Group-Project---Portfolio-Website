const test=require('node:test');
const assert=require('node:assert/strict');
const MySQLSessionStore=require('../mysql-session-store');

function createPool(){
const rows=new Map();
return {
rows,
async execute(sql,values=[]){
if(sql.startsWith('SELECT session_data,expires_at')){
const row=rows.get(values[0]);
return [[row?{session_data:row.session_data,expires_at:row.expires_at}:undefined].filter(Boolean),[]];
}
if(sql.startsWith('INSERT INTO portfolio_sessions')){
rows.set(values[0],{expires_at:values[1],session_data:values[2]});
return [{affectedRows:1},[]];
}
if(sql.startsWith('UPDATE portfolio_sessions')){
const row=rows.get(values[2]);
if(row)rows.set(values[2],{expires_at:values[0],session_data:values[1]});
return [{affectedRows:row?1:0},[]];
}
if(sql.startsWith('DELETE FROM portfolio_sessions WHERE session_id')){
return [{affectedRows:rows.delete(values[0])?1:0},[]];
}
if(sql.startsWith('DELETE FROM portfolio_sessions WHERE expires_at')){
let affectedRows=0;
for(const [sessionId,row] of rows){if(row.expires_at<=values[0]){rows.delete(sessionId);affectedRows++;}}
return [{affectedRows},[]];
}
if(sql==='DELETE FROM portfolio_sessions'){
const affectedRows=rows.size;rows.clear();return [{affectedRows},[]];
}
if(sql.startsWith('SELECT COUNT(*) AS count')){
return [[{count:[...rows.values()].filter(row=>row.expires_at>values[0]).length}],[]];
}
throw Error('Unexpected SQL in session store test');
}
};
}

function invoke(store,method,...args){
return new Promise((resolve,reject)=>store[method](...args,(error,result)=>error?reject(error):resolve(result)));
}

test('MySQL session store persists, expires, touches, and destroys sessions',async t=>{
const pool=createPool();
const store=new MySQLSessionStore(pool,{cleanupIntervalMs:0,defaultTtlMs:60000});
t.after(()=>store.close());
const first={userId:17,cookie:{expires:new Date(Date.now()+60000).toISOString()}};

await invoke(store,'set','session-a',first);
assert.deepEqual(await invoke(store,'get','session-a'),first);
assert.equal(await invoke(store,'length'),1);

const updated={userId:18,cookie:{expires:new Date(Date.now()+120000).toISOString()}};
await invoke(store,'touch','session-a',updated);
assert.deepEqual(await invoke(store,'get','session-a'),updated);

const expired={userId:19,cookie:{expires:new Date(Date.now()-1000).toISOString()}};
await invoke(store,'set','session-expired',expired);
assert.equal(await invoke(store,'get','session-expired'),null);
assert.equal(pool.rows.has('session-expired'),false);

await invoke(store,'destroy','session-a');
assert.equal(await invoke(store,'get','session-a'),null);

await invoke(store,'set','session-clear',first);
await invoke(store,'clear');
assert.equal(await invoke(store,'length'),0);
});
