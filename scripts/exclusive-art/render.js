// After bake.py: node render.js out.png "w=1600&h=1200&sec=100&ex=1.08" (sec: how long the light is gathered)
const http=require('http'),fs=require('fs'),path=require('path'),{spawn}=require('child_process');
const [out,opt='']=process.argv.slice(2);const t0=Date.now();let c;const prof=path.join(__dirname,'prof-'+process.pid);
const end=()=>{c.kill();setTimeout(()=>{try{fs.rmSync(prof,{recursive:true,force:true})}catch(e){}process.exit(0)},700)};
const s=http.createServer((q,r)=>{const u=new URL(q.url,'http://x');
 if(u.pathname==='/end'){r.end();return end()}
 if(u.pathname==='/save'){const [f,n]=u.search.slice(1).split('&'),b=[];q.on('data',d=>b.push(d)).on('end',()=>{fs.writeFileSync(path.join(__dirname,path.basename(f)),Buffer.concat(b));r.end();console.log(f,n||'',f==='err.txt'?Buffer.concat(b).toString().slice(0,1500):'',(Date.now()-t0)/1000+'s')});return}
 const f=path.join(__dirname,u.pathname.startsWith('/f/')?path.basename(u.pathname):'scene.html');if(f.endsWith('html'))r.setHeader('content-type','text/html');fs.createReadStream(f).on('error',()=>r.end()).pipe(r)}).listen(0,()=>{
 c=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--user-data-dir='+prof,'--no-first-run','--use-angle=d3d11','--enable-gpu',`http://localhost:${s.address().port}/?o=${out}&${opt}`],{stdio:'ignore'})});
setTimeout(()=>{console.log('timeout');end()},220000);
