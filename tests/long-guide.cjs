// Offline MV3 integration test. Launches a clean Chrome for Testing, with DNS blocked.
// The simulated Chat connection never sees a Steam login or an actual cloud destination.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const source = path.resolve(__dirname, '../extension');
const os = require('node:os');
const chat = 'https://steamcommunity.com/chat/?';
const guide = chat + 'steamprofile_guide=long';
const file = {name:'guide.gif',mimeType:'image/gif',buffer:process.env.QA_GIF
  ? fs.readFileSync(process.env.QA_GIF) : Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')};
const output = process.env.QA_OUTPUT;
const bytes=Buffer.from(file.buffer);
if (bytes.at(-1)===0x3b) bytes[bytes.length-1]=0x21;
const digest=createHash('sha1').update(bytes).digest('hex').toUpperCase();
const cover=process.env.QA_COVER_URL || 'https://images.steamusercontent.com/ugc/12345/'+digest+'/?imw=512';
assert.ok(new URL(cover).pathname.toUpperCase().endsWith('/'+digest+'/'));
function simulatedSteam() {
  const account = '76561190000000001';
  const id = '4012345678';
  const guide = new URL(location.href).searchParams.get('steamprofile_guide') === 'long';
  const q = window.qa = {account, updates:0, uploads:0, publishes:0, reads:0, test:'normal',
    publishId:id, readIds:[], missingIds:[], missingOnce:false};
  window.g_FriendsUIApp = {m_CMInterface:{BIsConnected:()=>true,m_bLoggedOn:true,m_steamid:{ConvertTo64BitString:()=>q.account}}};
  window.SteamProfileConnectVideo = () => ({
    dispose(){},decode:value=>value, cancelPreview:async()=>{},
    preparePreview:async(size,sha,ext,app)=>{
      q.uploads++; q.app=app; q.size=size; q.sha=sha;
      return {filename:'example.'+ext,host:'steamcloud-qa.storage.googleapis.com',
        fields:{4:[new TextEncoder().encode('/offline?GoogleAccessId=dummy&Expires=1234567890&Signature=aaaaaaaaaaaaaaaa')]}};
    },
    send:async(type, fields)=>{
      q.publishes++; q.msg=type; q.fields=fields;
      if (q.test==='timeout') throw Object.assign(new Error('timeout'),{code:'CM_TIMEOUT'});
      if (q.test==='rejected') return {message:7312,fields:{1:[15n]}};
      return {message:7312,fields:{1:[1n],2:[q.publishId]}};
    },
    call:async(method,fields)=>{
      if (method==='Cloud.CommitHTTPUpload#1') {
        q.commit=fields;
        if (q.test==='switch') q.account='76561190000000002';
        return {result:1,fields:{1:[1n]}};
      }
      if (method==='PublishedFile.GetDetails#1') {
        q.reads++;
        const requestedId=fields[0][2];
        q.readIds.push(requestedId);
        if (q.test==='readTimeout') throw Object.assign(new Error('timeout'),{code:'CM_TIMEOUT'});
        if (q.missingIds.includes(requestedId) || q.missingOnce) {
          q.missingOnce=false;
          return {result:1,fields:{1:[{1:[9n]}]}};
        }
        const record = {1:[1n],2:[BigInt(requestedId)],3:[BigInt(account)]};
        if (!guide) {
          record[8]=[BigInt(q.size)]; record[9]=[BigInt(q.size)];
          return {result:1,fields:{1:[record]}};
        }
        Object.assign(record,{4:[767n],5:[753n],8:[0n],9:[0n],21:[0n],34:[9n]});
        const hash = q.test==='wrongCover' ? 'f'.repeat(40) : q.sha?.toUpperCase();
        if (q.test==='wrongCover') record[9]=[BigInt(q.size)];
        if (q.test!=='fallback') record[11]=[new TextEncoder().encode('https://images.steamusercontent.com/ugc/12345/'+hash+'/?imw=128')];
        const mismatches = {art:[34,3n],other:[3,42n],private:[21,2n],wrongId:[2,12n],wrongApp:[5,760n],wrongCloud:[4,480n],banned:[28,1n]};
        if (mismatches[q.test]) {const [k,v]=mismatches[q.test];record[k]=[v];}
        if (q.test==='unlisted') delete record[21];
        return {result:1,fields:{1:[record]}};
      }
      if (method==='PublishedFile.Update#1') {
        q.updates++;
        return {result:1,fields:{}};
      }
      throw Error('unexpected method '+method);
    }
  });
}
async function run() {
  // Offscreen documents are not controlled by browserContext.route. Only the test
  // copy swaps out fetch, leaving transfer validation and MV3 ports in place.
  const ext = fs.mkdtempSync(path.join(os.tmpdir(),'guide-offline-'));
  const files = fs.readFileSync(path.join(source,'../SHA256SUMS.txt'),'utf8').trim().split(/\r?\n/).map(s=>s.split(' *')[1]);
  for (const name of [...files,'manifest.json']) {
    assert.match(name,/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*(?:\.[a-z0-9]+)+$/);
    const target=path.join(ext,name);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.copyFileSync(path.join(source,name),target);
  }
  const transfer=path.join(ext,'video-transfer.html');
  fs.writeFileSync(transfer,fs.readFileSync(transfer,'utf8').replace('<head>','<head><script src="offline.js"></script>'));
  fs.writeFileSync(path.join(ext,'offline.js'),`window.fetch = async (url,options)=>{
    if (new URL(url).hostname !== 'steamcloud-qa.storage.googleapis.com' || options.method !== 'PUT' ||
        options.credentials !== 'omit' || options.redirect !== 'error' || options.body.size !== ${file.buffer.length})
      throw Error('Unexpected request');
    await chrome.runtime.sendMessage({offlineTransfer:true});
    return new Response(null,{status:200});
  };`);
  fs.appendFileSync(path.join(ext,'background.js'),`
    let transfers=0;globalThis.countOfflineTransfers=()=>transfers;
    chrome.runtime.onMessage.addListener((message,sender,reply)=>{
      if (message.offlineTransfer) {transfers++;reply({ok:true});}
    });`);
  const ctx=await chromium.launchPersistentContext('',{
    headless:true,channel:'chromium',executablePath:process.env.CHROME_FOR_TESTING || undefined,
    args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--host-resolver-rules=MAP * ~NOTFOUND','--no-proxy-server'],
    viewport:{width:1280,height:840},locale:'ru-RU'
  });
  const errors=[];
  ctx.setDefaultTimeout(7500);
  ctx.on('weberror',e=>errors.push(String(e.error().stack)));
  try {
    let fallback='cover';
    await ctx.route(/^https?:/, async route=>{
      const req=route.request(), url=new URL(req.url());
      if (url.origin==='https://steamcommunity.com' && url.pathname==='/chat/' && req.isNavigationRequest()) {
        return route.fulfill({contentType:'text/html',body:'<!doctype html><body>Offline test</body>'});
      }
      if (url.origin==='https://steamcommunity.com' && url.search==='?id=4012345678' && req.method()==='GET') {
        if (url.pathname==='/sharedfiles/filedetails/') {
          const src=fallback==='cover' ? cover : 'https://other.invalid/?image='+cover;
          return route.fulfill({contentType:'text/html',body:'<meta property="og:image" content="'+src+'">'});
        }
        if (url.pathname==='/sharedfiles/manageguide/') return route.fulfill({contentType:'text/html',body:'<img src="'+cover+'">'});
      }
      return route.abort();
    });
    const worker=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
    const transfers=()=>worker.evaluate(()=>globalThis.countOfflineTransfers());
    const storage=async data=>worker.evaluate(async data=>{await chrome.storage.local.clear();await chrome.storage.local.set(data);},data);
    const popup=await ctx.newPage();
    await popup.setViewportSize({width:420,height:600});
    await storage({lang:'ru',legacyShowcaseUpload:true,selectedType:'guide'});
    await popup.goto(new URL('/popup.html',worker.url()).href);
    await popup.locator('#gifInput1').waitFor({state:'attached'});
    await popup.locator('#btnLongGuide').click();
    await popup.evaluate(()=>document.fonts.ready.then(()=>true));
    const rows=await popup.locator('.nav-buttons button').evaluateAll(buttons=>buttons.map(button=>{
      const {top,bottom,width,height}=button.getBoundingClientRect();
      const label=document.createRange();
      label.selectNodeContents(button.querySelector('span'));
      return {top,bottom,width,height,lines:label.getClientRects().length};
    }));
    assert.equal(rows.length,6);
    for (const [i,row] of rows.entries()) {
      assert.deepEqual([row.width,row.height,row.lines],[376,44,1]);
      if (i) assert.equal(row.top-rows[i-1].bottom,9);
    }
    assert.doesNotMatch(await popup.locator('#btnLongGuide').innerText(),/beta|Р±РµС‚Р°/i);
    assert.equal(await popup.locator('#fileInputsContainer input').count(),0);
    assert.equal(await popup.locator('#methodRow').isVisible(),false);
    if (output) await popup.locator('body').screenshot({path:path.join(output,'popup.png')});
    const next=ctx.waitForEvent('page');
    await popup.locator('#uploadBtn').click();
    const page=await next;
    await page.waitForURL(guide);
    await page.evaluate(simulatedSteam);
    const root=page.locator('#sp-video-uploader');
    const warnings=new Set();
    const languages=['en','de','tr','es','fr','pl','pt_BR','ru'];
    for (const lang of languages) {
      await page.locator('#langButton').click();
      await page.locator('#langList [data-lang="'+lang+'"]').click();
      assert.equal(await root.getAttribute('lang'),lang.replace('_','-'));
      const warning=await page.locator('[data-i18n="notice"]').innerText();
      const hint=await page.locator('[data-i18n="needCs2"]').innerText();
      assert.ok(warning && hint,lang);
      assert.doesNotMatch(warning+' '+hint,/beta|Р±РµС‚Р°|СЌРєСЃРїРµСЂРёРјРµРЅС‚|exper[iГ­]ment|expГ©riment|deneysel|eksperyment/i);
      warnings.add(warning);
    }
    assert.equal(warnings.size,languages.length);
    const q=()=>page.evaluate(()=>window.qa);
    const set=test=>page.evaluate(test=>{window.qa.test=test;},test);
    const select=async()=>{
      await page.locator('#files').setInputFiles(file);
      await page.locator('#upload:enabled').waitFor({state:'attached'});
    };
    const click=async(success,code)=>{
      if (await page.locator('#success').isVisible()) await select();
      await page.locator('#upload').click();
      await page.locator('#upload:enabled').waitFor({state:'attached'});
      const status=await page.locator('#status').textContent();
      assert.equal(await page.locator('#success').isVisible(),success,status);
      if (code) assert.ok(status.includes(code),status);
    };
    assert.equal(await page.locator('#files').getAttribute('multiple'),null);
    await page.locator('#dropzone').evaluate(el=>{
      const dt=new DataTransfer();
      for (let i=0;i<2;i++) dt.items.add(new File(['x'],i+'.gif'));
      el.dispatchEvent(new DragEvent('drop',{dataTransfer:dt}));
    });
    assert.equal(await page.locator('#upload').isEnabled(),false);
    assert.ok(await page.locator('#status').textContent());
    await select();
    assert.equal(await page.locator('#fileCount').textContent(),'1 / 1');
    assert.equal((await q()).uploads,0);
    if (output) await page.screenshot({path:path.join(output,'ready.png')});
    await click(true);
    const r=await q();
    assert.equal(r.app,767); assert.equal(r.commit[1][2],767); assert.equal(r.msg,7311);
    const fields=Object.fromEntries(r.fields.map(([id,,v])=>[id,v]));
    assert.deepEqual([fields[1],fields[2],fields[3],fields[4],fields[9],fields[10],fields[11]],[767,'example.gif','example.gif',753,0,0,9]);
    assert.equal(r.sha.toUpperCase(),digest);
    assert.equal(r.updates,0);
    assert.equal(await page.locator('#openGuide').getAttribute('href'),'https://steamcommunity.com/sharedfiles/filedetails/?id=4012345678');
    assert.equal(r.reads,1); assert.equal(await transfers(),1);
    if (output) await page.screenshot({path:path.join(output,'verified.png')});
    await click(true);
    assert.equal((await q()).publishes,1); assert.equal((await q()).updates,0); assert.equal(await transfers(),1);
    console.log('PASS real popup, isolated worker + offscreen upload, WebGuide, readback, duplicate');
    for (const test of ['art','other','private','unlisted','wrongId','wrongApp','wrongCloud','banned','wrongCover']) {
      await set(test); await click(false,test==='wrongCover'?'VERIFY_METADATA_MISMATCH':'VERIFY_GUIDE');
      assert.equal((await q()).updates,0);
    }
    // Reopen the uploader and rely on the saved journal rather than in-page state.
    await page.reload();
    await page.evaluate(simulatedSteam);
    await select();
    await set('fallback'); await click(true);
    assert.equal((await q()).uploads,0);
    assert.equal((await q()).publishes,0);
    // Playwright routes only the first request of an HTTP redirect chain.
    // Simulate the final same-origin response from the owner's editor.
    await page.evaluate(()=>{
      window.testFetch=window.fetch;
      window.fetch=(url,options)=>window.testFetch(url.replace('/filedetails/','/manageguide/'),options);
    });
    await click(true);
    await page.evaluate(()=>{window.fetch=window.testFetch;});
    fallback='invalid'; await click(false,'VERIFY_METADATA_MISMATCH');
    await page.evaluate(hash=>{window.qa.sha=hash;},digest);
    await set('normal'); await click(true);
    assert.equal((await q()).updates,0);
    assert.equal((await q()).publishes,0); assert.equal(await transfers(),1);
    console.log('PASS journal after reload, zero byte counts, wrong item, hash mismatch, page and editor fallback, no dimension updates');
    await storage({}); await set('rejected'); await click(false,'STEAM_15');
    await set('timeout'); await click(false,'CM_TIMEOUT');
    await click(false);
    assert.equal((await q()).publishes,2); assert.equal(await transfers(),3);
    await storage({}); await set('switch'); await click(false);
    assert.equal((await q()).publishes,2);
    console.log('PASS rejected publish, unknown publish, account switch');
    for (const [query,count] of [['steamprofile_video=1',2],['steamprofile_video=workshop',5],['steamprofile_video=screenshot',2],['steamprofile_guide=long&steamprofile_video=1',0],['steamprofile_guide=invalid',0]]) {
      await page.goto(chat+query);
      await page.waitForLoadState('load');
      if (count) {
        await page.locator('#files').waitFor({state:'attached'});
        assert.equal(await page.locator('#fileCount').textContent(),'0 / '+count);
      } else assert.equal(await page.locator('#sp-video-uploader').count(),0);
    }
    for (const query of ['steamprofile_video=workshop','steamprofile_video=screenshot',
                        'steamprofile_guide=long','steamprofile_video=1']) {
      await storage({});
      await page.goto(chat+query);
      await page.evaluate(simulatedSteam);
      await select();
      await click(true);
      const oldId='4012345678', replacementId='4012345679';
      const initialTransfers=await transfers();
      const updateSteam=values=>page.evaluate(values=>{
        Object.assign(window.qa,{readIds:[]},values);
      },values);
      const journalEntry=()=>worker.evaluate(async()=>{
        const records=await chrome.storage.local.get(null);
        return Object.entries(records).find(([key])=>key.startsWith('spVideo:'));
      });
      const [journalKey,originalRecord]=await journalEntry();
      assert.equal(originalRecord.id,oldId);

      await updateSteam({missingIds:[oldId]});
      await click(false,'VERIFY_NOT_FOUND');
      assert.deepEqual((await q()).readIds,[oldId]);
      assert.deepEqual(await journalEntry(),[journalKey,originalRecord]);

      await worker.evaluate(async ({journalKey,originalRecord})=>{
        await chrome.storage.local.set({[journalKey]:{...originalRecord,at:Date.now()-120000}});
      },{journalKey,originalRecord});

      await updateSteam({missingIds:[],missingOnce:true});
      await click(true);
      assert.deepEqual((await q()).readIds,[oldId,oldId]);
      assert.equal((await q()).publishes,1);

      await updateSteam({test:'readTimeout'});
      await click(false,'CM_TIMEOUT');
      assert.deepEqual((await q()).readIds,[oldId]);
      assert.equal((await journalEntry())[1].id,oldId);
      assert.equal(await transfers(),initialTransfers);

      await updateSteam({test:'normal',missingIds:[oldId],publishId:replacementId});
      await click(true);
      assert.deepEqual((await q()).readIds,[oldId,oldId,replacementId]);
      assert.equal((await q()).publishes,2);
      assert.equal(await transfers(),initialTransfers+1);
      assert.equal((await journalEntry())[1].id,replacementId);

      await updateSteam({});
      await click(true);
      assert.deepEqual((await q()).readIds,[replacementId]);
      assert.equal((await q()).publishes,2);
      assert.equal(await transfers(),initialTransfers+1);
      assert.equal((await q()).updates,query==='steamprofile_video=screenshot' ? 2 : 0);

      await storage({});
      await updateSteam({test:'timeout'});
      await click(false,'CM_TIMEOUT');
      const uncertain=await journalEntry();
      assert.equal(uncertain[1].state,'publishing');
      assert.equal(uncertain[1].id,undefined);
      const beforeRetry=await q();
      await updateSteam({test:'normal'});
      await click(false);
      assert.deepEqual(await journalEntry(),uncertain);
      assert.equal((await q()).publishes,beforeRetry.publishes);
      assert.equal((await q()).uploads,beforeRetry.uploads);
      console.log('PASS deleted-item recovery, recent item, temporary miss, timeout and duplicate guard: '+query);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS previous modes, ambiguous and unknown routes, no browser errors');
  } finally {if (errors.length) console.log(errors);await ctx.close();
    if (path.dirname(ext)===path.resolve(os.tmpdir()) && path.basename(ext).startsWith('guide-offline-'))
      fs.rmSync(ext,{recursive:true,force:true});
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
