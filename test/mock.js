// giả lập hai trang: nền trắng, xanh dương, biến CSS, thanh Facebook, QR ở trang đăng nhập
const http=require('http');
const page=(t,fb)=>`<!doctype html><meta charset=utf-8><title>${t}</title><style>
:root{--header-height:56px;--blue:#0068ff;--bg:#fff;--wash:#eef0f1;--t:#081c36;--t2:#5a6981;--in:#e5efff}
body{margin:0;font:14px Inter,sans-serif;color:var(--t);background:var(--wash)}
[role=banner]{height:var(--header-height);background:#fff;border-bottom:1px solid #ddd;position:fixed;top:0;left:0;right:0;padding:16px}
.app{display:flex;height:calc(100vh - ${fb?'var(--header-height)':'0px'});margin-top:${fb?'var(--header-height)':0}}
.side{width:52px;background:#005ae0}.list{width:290px;background:var(--bg);border-right:1px solid #d6dbe1;padding:12px}
.it{padding:10px;border-radius:8px}.it.on{background:var(--in)}.it p{margin:2px 0;color:var(--t2)}.it b{font-weight:600}
.chat{flex:1;display:flex;flex-direction:column}.top{background:#fff;border-bottom:1px solid #d6dbe1;padding:16px;font-weight:600}
.ms{flex:1;padding:20px;display:flex;flex-direction:column;gap:10px}.m{background:#fff;padding:10px 14px;border-radius:14px;max-width:60%;align-self:flex-start}.me{align-self:flex-end;background:${fb?'#0084ff;color:#fff':'var(--in)'}}
.inp{background:#fff;border-top:1px solid #d6dbe1;padding:16px;color:#7589a3}a{color:var(--blue)}</style>
${fb?'<div role=banner>facebook · Bảng tin · Watch</div>':''}<div class=app>${fb?'':'<div class=side></div>'}<div class=list>${['Lan Anh','Team media','Khách Baguru','Mẹ'].map((n,i)=>`<div class="it ${i==0?'on':''}"><b>${n}</b><p>Chốt lịch chiều nay nhé</p></div>`).join('')}</div>
<div class=chat><div class=top>Lan Anh</div><div class=ms><div class=m>Anh gửi em file kế hoạch với</div><div class="m me">Anh gửi rồi, em xem <a id=x href="https://example.com/a" ${fb?'style="color:#fff"':''}>ở đây</a></div><div class=m>Em nhận được rồi ạ</div></div><div class=inp>Nhập tin nhắn</div></div></div>`;
module.exports=(port)=>http.createServer((q,r)=>{r.setHeader('content-type','text/html');r.end(q.url.startsWith('/messages')?page('Messenger',1):q.url.startsWith('/zalo')?page('Zalo',0):'<title>khác</title>hi')}).listen(port,'127.0.0.1');
