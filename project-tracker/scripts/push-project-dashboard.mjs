// Read an aggregate snapshot from stdin and a scoped collector secret from a protected file.
import {readFile} from 'node:fs/promises';
import {createHmac} from 'node:crypto';
const endpoint=new URL(process.env.PROJECT_DASHBOARD_URL||'https://tracker.managementplatformlee.com/api/project-dashboard/push');
if(endpoint.protocol!=='https:'&&!['127.0.0.1','localhost'].includes(endpoint.hostname))throw Error('HTTPS required');
const secretPath=process.env.PROJECT_DASHBOARD_SECRET_FILE;
if(!secretPath)throw Error('Set PROJECT_DASHBOARD_SECRET_FILE');
const secret=(await readFile(secretPath,'utf8')).trim();
if(!secret)throw Error('Empty collector secret');
const body=await readFile('/dev/stdin','utf8');
const timestamp=String(Date.now());
const signature=createHmac('sha256',secret).update(timestamp+'.'+body).digest('hex');
const result=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Dashboard-Timestamp':timestamp,'X-Dashboard-Signature':signature},body});
if(!result.ok)throw Error('Dashboard update failed ('+result.status+')');
console.log(await result.json());
