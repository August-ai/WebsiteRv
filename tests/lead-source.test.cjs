const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'lead-source.js'),'utf8');
function classify({query='',referrer='',consent,gpc=false}={}){
 let storageReads=0;
 const window={location:{href:'https://reviewsboost.ca/'+query},navigator:{globalPrivacyControl:gpc}};
 Object.defineProperty(window,'sessionStorage',{get(){storageReads++;throw Error('No tracking storage permitted');}});
 Object.defineProperty(window,'localStorage',{get(){storageReads++;throw Error('No tracking storage permitted');}});
 if(consent)window.ReviewsBoostMeasurement={status:()=>consent};
 const context={window,document:{referrer},URL};vm.runInNewContext(source,context);
 const result=window.ReviewsBoostLeadSource.details();assert.equal(storageReads,0);
 assert.deepEqual(Object.keys(result).sort(),['label','source','website']);
 assert.ok(!/PRIVATE|LOCAL_CLICK|https:|@/.test(JSON.stringify(result)));
 return result;
}
test('private form source distinguishes tagged ads, search referrers and other visits without storing IDs',()=>{
 for(const [query,referrer,want] of [
  ['?gclid=LOCAL_CLICK','https://www.google.ca/','paid_google'],['?gbraid=LOCAL_CLICK','','paid_google'],['?wbraid=LOCAL_CLICK','','paid_google'],['?dclid=LOCAL_CLICK','','paid_other'],
  ['?gad_source=1','https://google.com/','paid_google'],['?gad_campaignid=123','','paid_google'],
  ['?utm_source=google&utm_medium=cpc','','paid_google'],['?utm_source=bing&utm_medium=ppc','','paid_other'],
  ['?utm_source=google&utm_medium=organic','','organic_google'],['?utm_source=bing&utm_medium=organic','','organic_bing'],
  ['','https://www.google.ca/search?q=PRIVATE_QUERY','organic_google'],['','https://www.bing.com/search?q=PRIVATE_QUERY','organic_bing'],
  ['','https://duckduckgo.com/','organic_other'],['','https://www.googleadservices.com/','paid_google'],
  ['','https://google.com.attacker.invalid/','referral'],['','https://example.ca/?email=PRIVATE_EMAIL','referral']
 ])assert.equal(classify({query,referrer}).source,want);
});
test('ambiguous, internal and untagged direct entries are unknown rather than guessed organic',()=>{
 for(const [query,referrer] of [
  ['',''],['','https://reviewsboost.ca/blog.html'],['','https://www.reviewsboost.ca/'],
  ['?gclid=','https://www.google.com/'],['?gclid=bad%20id','https://www.google.com/'],
  ['?utm_source=google','https://www.google.com/'],['?gad_campaignid=not-a-number','https://www.google.com/'],['?gad_source=','https://google.com/'],
  ['?utm_source=PRIVATE_EMAIL&utm_medium=organic',''],['','file:///PRIVATE_PATH']
 ])assert.equal(classify({query,referrer}).label,'Direct / unknown');
});
test('existing consent choices and Global Privacy Control suppress classification where applicable',()=>{
 assert.equal(classify({query:'?gclid=LOCAL_CLICK',consent:{analyticsConsent:true,advertisingConsent:false}}).source,'unknown');
 assert.equal(classify({referrer:'https://google.ca/',consent:{analyticsConsent:false,advertisingConsent:true}}).source,'unknown');
 assert.equal(classify({query:'?gclid=LOCAL_CLICK',gpc:true}).source,'unknown');
 assert.equal(classify({query:'?gclid=LOCAL_CLICK',consent:{advertisingConsent:true}}).label,'Paid - Google Ads');
 assert.equal(classify({referrer:'https://google.ca/',consent:{analyticsConsent:true}}).label,'Organic - Google');
});

test('before an optional choice, current-page context reaches the private lead without using storage',()=>{
 const consent={choiceRecorded:false,analyticsConsent:false,advertisingConsent:false};
 assert.equal(classify({query:'?gad_source=1',consent}).source,'paid_google');
 assert.equal(classify({query:'?gclid=LOCAL_CLICK',consent}).source,'paid_google');
 assert.equal(classify({referrer:'https://www.google.ca/',consent}).source,'organic_google');
 assert.equal(classify({query:'?gad_source=1',consent:{...consent,choiceRecorded:true}}).source,'unknown');
 assert.equal(classify({query:'?gad_source=1',consent,gpc:true}).source,'unknown');
});

test('actual external DNS names are distinct from campaign labels and strip all other URL components',()=>{
 const referral='https://NEWS.Example.ca.:8443/PRIVATE_PATH?q=PRIVATE_QUERY#PRIVATE_HASH';
 assert.equal(classify({referrer:referral}).website,'news.example.ca');
 assert.equal(classify({query:'?gclid=LOCAL_CLICK',referrer:referral}).website,'news.example.ca');
 for(const referrer of ['https://staff.reviewsboost.ca/help','http://127.0.0.1/','http://[::1]/','http://printer.lan/','https://test.invalid/', 'file:///PRIVATE_PATH','broken','']){
  assert.equal(classify({referrer}).website,'');
 }
 assert.equal(classify({query:'?utm_source=example.ca&utm_medium=referral'}).website,'');
 assert.equal(classify({referrer:referral,consent:{choiceRecorded:true,analyticsConsent:false}}).website,'');
 assert.equal(classify({referrer:referral,gpc:true}).website,'');
});

test('consented internal navigation keeps the source and hostname together; independent visits and expired records clear them',()=>{
 const key='reviewsboost.lead-source.v1',records=new Map();
 const consent={choiceRecorded:true,analyticsConsent:true,advertisingConsent:true};
 function openPage(referrer,search=''){
  const sessionStorage={setItem:(k,v)=>records.set(k,v),getItem:k=>records.get(k)||null,removeItem:k=>records.delete(k)};
  const window={location:{href:'https://reviewsboost.ca/'+search},navigator:{},sessionStorage,ReviewsBoostMeasurement:{status:()=>consent}};
  vm.runInNewContext(source,{window,document:{referrer},URL});
  window.ReviewsBoostLeadSource.sync();
  return window.ReviewsBoostLeadSource.details();
 }
 openPage('https://journal.example.ca/PRIVATE_PATH?q=PRIVATE_QUERY');
 assert.equal(openPage('https://reviewsboost.ca/blog.html').website,'journal.example.ca');
 assert.ok(!/PRIVATE|https:/.test(records.get(key)));
 openPage('https://www.reviewsboost.ca/', '?gclid=LOCAL_CLICK');
 assert.equal(openPage('https://reviewsboost.ca/').source,'paid_google');
 assert.equal(openPage('https://reviewsboost.ca/').website,'');
 records.set(key,JSON.stringify({source:'referral',website:'journal.example.ca',expires:Date.now()-1}));
 assert.equal(openPage('https://reviewsboost.ca/').website,'');
 assert.equal(records.has(key),false);
 records.set(key,JSON.stringify({source:'organic_google',expires:Date.now()+60000}));
 const older=openPage('https://reviewsboost.ca/');
 assert.equal(older.source,'organic_google');assert.equal(older.website,'');
 openPage('https://directory.example.ca/');
 assert.equal(openPage('').website,'');
});
