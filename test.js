// Local test of the endpoint with a fake Resend (no real email is sent).
process.env.RESEND_API_KEY='re_test';
const h=require('./api/enquiry.js');
let calls=[];global.fetch=async(u,o)=>{calls.push({u,o});return {ok:true,status:200,text:async()=>''}};
const run=async(body,extra={})=>{let out={};const res={setHeader(){},status(c){out.c=c;return this},json(j){out.j=j;return this},end(){return this}};
 await h({method:'POST',headers:{origin:'https://x.dev',host:'x.dev','x-forwarded-for':extra.ip||'1.1.1.1'},body},res);return out};
const good={name:'Test User',mobile:'+91 98765-43210',email:'a@b.com',city:'Ghaziabad',type:'Industrial',bill:'45000',capacity:'50',service:'Industrial Solar',message:'<b>Hi</b>',website:'',submissionId:'abcdef123456'};
(async()=>{
 console.log('valid ->',JSON.stringify(await run(good)),'| emails sent:',calls.length);
 const body=JSON.parse(calls[0].o.body);console.log('subject:',body.subject,'| to:',body.to,'| idem:',calls[0].o.headers['Idempotency-Key']);
 console.log('html escaped:',body.html.includes('&lt;b&gt;Hi'),'| has date:',/Submitted:/.test(body.text));
 console.log('bad mobile ->',JSON.stringify(await run({...good,mobile:'12345'},{ip:'2.2.2.2'})));
 console.log('bad email/missing city ->',JSON.stringify((await run({...good,email:'x',city:''},{ip:'3.3.3.3'})).j.errors));
 const n=calls.length;console.log('honeypot ->',JSON.stringify(await run({...good,website:'spam.com'},{ip:'4.4.4.4'})),'| extra emails:',calls.length-n);
 let last;for(let i=0;i<6;i++)last=await run(good,{ip:'5.5.5.5'});console.log('6th request from same IP ->',last.c);
 global.fetch=async()=>({ok:false,status:403,text:async()=>'nope'});console.log('provider failure ->',JSON.stringify(await run(good,{ip:'6.6.6.6'})));
})();
// health check
(async()=>{await new Promise(r=>setTimeout(r,300));let o={};const res={setHeader(){},status(c){o.c=c;return this},json(j){o.j=j;return this},end(){return this}};
 await h({method:'GET',headers:{host:'x.dev'}},res);console.log('GET health ->',JSON.stringify(o));
 delete process.env.RESEND_API_KEY;o={};await h({method:'POST',headers:{host:'x.dev','x-forwarded-for':'9.9.9.9'},body:{name:'Test User',mobile:'9876543210',city:'Delhi'}},res);console.log('missing API key ->',JSON.stringify(o));})();
