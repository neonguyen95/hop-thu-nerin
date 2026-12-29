const {_electron}=require('playwright-core');const fs=require('fs');const os=require('os');const path=require('path');
// Chạy app thật với hai trang chat giả. Dùng: node test/ui.js (Linux: xvfb-run -a node test/ui.js)

const ROOT=path.join(__dirname,'..');const D=fs.mkdtempSync(path.join(os.tmpdir(),'hopthu-ui-'));
fs.writeFileSync(D+'/config.json',JSON.stringify({channels:[{id:'aaaa',kind:'telegram'},{id:'bbbb',kind:'zalo',name:'Zalo'},{id:'cccc',kind:'custom',url:'https://x.com'}],active:'aaaa'}));
const ok=(n,c)=>{console.log(c?'PASS':'FAIL',n);if(!c)process.exitCode=1};const w=ms=>new Promise(r=>setTimeout(r,ms));
require('./mock')(4573);
(async()=>{
 const app=await _electron.launch({executablePath:require('electron'),args:[ROOT,'--no-sandbox','--user-data-dir='+D,'--use-fake-device-for-media-stream'],env:{...process.env,HOPTHU_TEST_ZALO:'http://127.0.0.1:4573/zalo',HOPTHU_TEST_MESSENGER:'http://127.0.0.1:4573/messages/'}});
 app.process().stderr.on('data',d=>/Error|error/.test(d)&&!/dbus|gpu|GPU|vaapi|gcm|viz/i.test(d)&&console.log('STDERR',String(d).slice(0,400)));
 let ui;for(let i=0;i<20&&!ui;i++){ui=app.windows().find(p=>/index.html/.test(p.url()));await w(300)}
 ui.on('pageerror',e=>console.log('PAGEERR',e.message));ui.on('console',m=>m.type()=='error'&&console.log('CONSOLE',m.text()));
 const js=(u,code)=>app.evaluate(({webContents},[u,code])=>webContents.getAllWebContents().find(x=>x.getURL().includes(u)).executeJavaScript(code,true),[u,code]);
 const views=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(x=>/index/.test(x.webContents.getURL())).contentView.children.map(v=>({u:v.webContents.getURL(),v:v.getVisible(),b:v.getBounds()})));
 await w(2500);
 const l=await ui.locator('#channels .orb').allTextContents();ok('migrated to 2 channels',l.join()=='Z,M');console.log(JSON.stringify(await views()));
 
 const bg=await js('/zalo','getComputedStyle(document.querySelector(".list")).backgroundColor');const me=await js('/messages','getComputedStyle(document.querySelector(".me")).backgroundColor');console.log(bg,me,await js('/zalo','getComputedStyle(document.querySelector(".side")).backgroundColor'));
 ok('skin dark',/^rgb\((1|2|3)?\d, /.test(bg));{const [r,g,b]=me.match(/\d+/g).map(Number);ok('blue became green',g>b&&g>r)}
 ok('fb bar hidden',await js('/messages','getComputedStyle(document.querySelector("[role=banner]")).display')=='none');
 await ui.click('#split');await w(900);ok('split both visible',(await views()).every(v=>v.v)&&await ui.locator('.head').count()==2);
 await js('/messages','document.title="(4) Messenger"');await js('/messages','new Notification("Lan Anh",{body:"Hi"});1');await w(600);ok('badge',(await ui.locator('.count').textContent())=='4');
 await ui.click('#themes');await w(500);await ui.click('.store button:nth-child(2)');await w(900);
 ok('original colours',await js('/zalo','getComputedStyle(document.querySelector(".list")).backgroundColor')=='rgb(255, 255, 255)');await ui.click('.store button:nth-child(1)');await w(700);
 ok('skin back',await js('/zalo','getComputedStyle(document.querySelector(".list")).backgroundColor')==bg);
 await ui.click('#settings');await w(400);
 await ui.click('input[aria-label="Ẩn thanh Facebook"]');await w(400);ok('fb bar toggles',await js('/messages','getComputedStyle(document.querySelector("[role=banner]")).display')!='none');await ui.click('input[aria-label="Ẩn thanh Facebook"]');
 await ui.click('text=Thêm tài khoản Zalo');await w(900);ok('second account',(await ui.locator('#channels .orb').count())==3);
 await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:0})});await ui.click('#settings');await ui.locator('.row').filter({hasText:'Zalo 2'}).getByText('Xoá').click();await w(700);ok('removed',(await ui.locator('#channels .orb').count())==2);
 await app.evaluate(({shell})=>{global.ext=[];shell.openExternal=async u=>{global.ext.push(u)}});await js('/zalo','document.querySelector("#x").click()');await w(400);ok('external',(await app.evaluate(()=>global.ext))[0]=='https://example.com/a');
 ok('mic+cam',await js('/messages','navigator.mediaDevices.getUserMedia({video:true,audio:true}).then(s=>s.getTracks().length,e=>e.name)')==2);
 await ui.keyboard.press('Escape');await ui.locator('#channels .orb').first().click();await w(300);await ui.locator('.head [aria-label="Gọi bằng Zalo PC"]').click();await w(300);ok('zalo pc hint',/Zalo PC/.test(await ui.locator('#message').innerText()));
 await app.close().catch(()=>{});process.exit();
})().catch(e=>{console.error(e);process.exit(1)});
