/** Entry invoked only by the read-only, socket-denied Python subprocess supervisor. */
import {readFileSync} from 'node:fs';
import {installFictionalTrust,need} from './wire.mjs';
import {prepareLocalFrame,finishLocalFrame,hold} from './portfolio.mjs';

const load=()=>{
 const mode=process.argv[2]; 
 need(['prepare','finish'].includes(mode),'unknown-internal-stage');
 const input=readFileSync(0);
 need(input.length<=6000000,'bounded-closed-stage-input');
 const arg=JSON.parse(input);
 need(['portfolio','simulate'].includes(arg.mode),'explicit-private-fictional-mode-required');
 const config=arg.config;
 const installed=installFictionalTrust(config.public,()=>config.current);
 need(installed.id===config.expected_installation,'fixture-installation-file-mismatch');
 const a=prepareLocalFrame(config.signed,installed);
 if(mode==='prepare')return {nativeRequests:a.approved.map(({source,decisions})=>({source,decisions}))};
 return finishLocalFrame(a,installed,arg.measuredByFrozenSupport,arg.mode,arg.selector);
};
try{console.log(JSON.stringify(load()));}catch(e){console.log(JSON.stringify(hold(e)));}
