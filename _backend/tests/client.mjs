// Test the actual member-page script and markup against a synthetic provider.
// Hosted email delivery and real API tokens require a separate deployment check.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
const page=fs.readFileSync(new URL('../../_pages/members.html',import.meta.url),'utf8');
const js=fs.readFileSync(new URL('../../assets/portal/campus-access.js',import.meta.url),'utf8');
const tick=()=>new Promise(r=>setTimeout(r,20));
function harness({enabled=true,role='campus'}={}){
 const dom=new JSDOM(page,{url:'https://fdu-math.github.io/members/',runScripts:'outside-only'});
 const w=dom.window,d=w.document;
 const $=id=>d.getElementById(id);
 let verified=false, requested=[], reads=0, loaded=0, published=role==='campus', authEvent;
 const fake={
  auth:{
   getUser:async()=>({data:{user:verified?{email:'student@m.fudan.edu.cn'}:null},error:null}),
   signInWithOtp:async args=>{requested.push(args.email);return{error:null}},
   verifyOtp:async({token})=>{if(token!=='123456') return{error:{}};verified=true;return{error:null}},
   signOut:async()=>{verified=false;authEvent?.('SIGNED_OUT');return{error:null}},
   onAuthStateChange:f=>{authEvent=f}
  },
  rpc:async()=>({data:role,error:null}),
  from(table){
    assert.equal(table,'campus_resources');
    return {select:()=>({order:async()=>{reads++;assert.equal(verified,true);return{data:[{id:'demo',title:'合成资料',description:'示例',object_key:'demo.enc',filename:'demo.enc',published}].filter(x=>role==='admin'||x.published),error:null}}}),
      update:({published:p})=>({eq:()=>({select:()=>({single:async()=>{assert.equal(role,'admin');published=p;return{data:{id:'demo'},error:null}}})})})};
  }
 };
 w.fetch=async()=>({ok:true,json:async()=>({enabled,url:'https://example.supabase.co',publishableKey:'sb_publishable_example'})});
 // Provide the SDK via its load event without making any live request.
 const realAppend=d.head.append.bind(d.head);
 d.head.append=script=>{loaded++;w.supabase={createClient:()=>fake};realAppend(script);setTimeout(()=>script.onload(),0);};
 w.confirm=()=>true;
 w.eval(js);
 const submit=id=>$(id).dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 return {dom,w,$,submit,stats:()=>({requested,reads,loaded,published})};
}
test('disabled config never loads auth SDK or protected data',async()=>{
 const h=harness({enabled:false});await tick();assert.equal(h.stats().loaded,0);assert.equal(h.stats().reads,0);
 assert.equal(h.$('campus-email-form').hidden,true);assert.match(h.$('campus-status').textContent,/暂未开放/);
 h.dom.window.close();
});
test('wrong domain is rejected; verified campus login loads only authorized data and logout clears it',async()=>{
 const h=harness();await tick();
 h.$('campus-email').value='person@example.com';h.submit('campus-email-form');await tick();assert.equal(h.stats().requested.length,0);
 h.$('campus-email').value='student@m.fudan.edu.cn';h.submit('campus-email-form');await tick();assert.deepEqual(h.stats().requested,['student@m.fudan.edu.cn']);
 h.$('campus-code').value='111111';h.submit('campus-code-form');await tick();assert.equal(h.stats().reads,0);
 h.$('campus-code').value='123456';h.submit('campus-code-form');await tick();assert.equal(h.stats().reads,1);
 assert.equal(h.$('campus-library').hidden,false);assert.match(h.$('campus-resources').textContent,/合成资料/);assert.doesNotMatch(h.$('campus-resources').textContent,/批准校内共享/);
 h.$('campus-logout').click();await tick();assert.equal(h.$('campus-library').hidden,true);assert.equal(h.$('campus-resources').textContent,'');
 h.dom.window.close();
});
test('administrator can review and publish a draft via the server API',async()=>{
 const h=harness({role:'admin'});await tick();h.$('campus-email').value='student@m.fudan.edu.cn';h.submit('campus-email-form');await tick();
 h.$('campus-code').value='123456';h.submit('campus-code-form');await tick();
 assert.match(h.$('campus-resources').textContent,/草稿/);
 [...h.$('campus-resources').querySelectorAll('button')].find(x=>x.textContent==='批准校内共享').click();await tick();
 assert.equal(h.stats().published,true);assert.match(h.$('campus-resources').textContent,/已发布/);
 h.dom.window.close();
});
