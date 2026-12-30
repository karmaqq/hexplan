export const PANEL_HTML = String.raw`<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<title>Hexplan Panel</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:dark;--bg:#0b0f15;--card:#141a22;--inset:#0e131a;--line:#242d39;--hover:#35414f;--text:#e6edf3;--dim:#8b96a3;--accent:#2dd4bf;--soft:#2dd4bf1c;--ink:#04201c;--warn:#f59e0b;--bad:#f87171;--good:#34d399;--r:14px;--r2:9px}
*{box-sizing:border-box;margin:0;scrollbar-width:thin;scrollbar-color:var(--hover) transparent}
body{background:radial-gradient(1200px 500px at 50% -200px,#13202a,var(--bg)) fixed;color:var(--text);font:14px/1.45 "Segoe UI",system-ui,sans-serif;padding:16px 20px 20px;min-width:780px}
.sub{color:var(--dim);font-size:12px}
.ok{color:var(--good)}.warn{color:var(--warn)}.bad{color:var(--bad)}.muted{color:var(--dim)}

button{all:unset;box-sizing:border-box;cursor:pointer;background:var(--card);border:1px solid var(--line);border-radius:var(--r2);padding:10px 12px;transition:border-color .15s,background .15s,transform .15s,filter .15s}
button:hover{border-color:var(--accent)}
button:focus-visible,select:focus-visible,#web:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
button b{display:block;font-size:13px}button small{display:block;color:var(--dim);font-size:11px}
input,select{font:inherit;color:var(--text);background:var(--inset);border:1px solid var(--line);border-radius:var(--r2);padding:8px 11px;outline:none;transition:border-color .15s,box-shadow .15s}
input:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--soft)}

#alerts{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.chip{border:1px solid var(--line);border-radius:999px;padding:5px 13px;font-size:12px;background:var(--card);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chip.bad{border-color:#f8717166;background:#f8717114}.chip.warn{border-color:#f59e0b66;background:#f59e0b14}.chip.ok{border-color:#34d39966;background:#34d39914}

.grid{display:grid;gap:12px;margin-bottom:12px}
.g5{grid-template-columns:repeat(5,minmax(0,1fr))}
.card{background:linear-gradient(180deg,#171e27,var(--card));border:1px solid var(--line);border-radius:var(--r);padding:14px 16px;min-width:0;box-shadow:0 6px 18px #0004}
.label{color:var(--dim);font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.9px;margin-bottom:8px}
.big{font-size:25px;font-weight:700;font-variant-numeric:tabular-nums;line-height:32px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.note{color:var(--dim);font-size:12px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

#work{display:grid;gap:12px;margin-bottom:12px;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:auto 1fr;grid-template-areas:"commit log hex" "files info hex"}
.a-commit{grid-area:commit;display:flex;flex-direction:column}.a-log{grid-area:log}.a-files{grid-area:files;display:flex;flex-direction:column}.a-info{grid-area:info}.a-hex{grid-area:hex;display:flex;flex-direction:column}
#work.nogit{grid-template-areas:"info info hex" "files files hex"}#work.nogit .gitcard{display:none}

.scroll{height:220px;overflow:auto;margin-bottom:8px}
.a-commit .scroll{flex:1;height:0;min-height:70px;contain:size}
.row{display:flex;align-items:center;gap:8px;padding:5px 6px;font-size:12px;border-bottom:1px solid var(--line);border-radius:6px}
.row:hover{background:#ffffff08}
.row .grow{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
.row code{font:11px Consolas,monospace;background:var(--inset);border-radius:5px;padding:2px 6px}
.A{color:var(--good)}.M{color:var(--warn)}.D{color:var(--bad)}.R{color:#60a5fa}.C{color:#e879f9}
.mini{padding:4px 10px;font-size:11px;border-radius:7px;white-space:nowrap;text-align:center}
.main{background:var(--accent);border-color:var(--accent);color:var(--ink);font-weight:700}.main:hover{filter:brightness(1.12)}
.danger{border-color:#f8717199;color:var(--bad);font-weight:600}.danger:hover{border-color:var(--bad);background:#f871711c}
.tools{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
#msg{width:100%}
.a-commit .tools{display:grid;grid-template-columns:1fr 1fr}
.a-commit .tools .mini{padding:8px 10px;font-size:12px}
#web{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:var(--r2);padding:7px 14px;color:var(--text);text-decoration:none;font-weight:600;background:var(--inset)}
#web:hover{border-color:var(--accent);color:var(--accent)}#web img{width:18px;height:18px;background:#fff;border-radius:50%}

.a-files #files{flex:1;display:flex;flex-direction:column;justify-content:space-between}
.bar{display:grid;grid-template-columns:130px 1fr 44px;align-items:center;gap:10px;margin:5px 0;font-size:12px}
.bar .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar .track{height:7px;background:var(--inset);border-radius:99px;overflow:hidden}
.bar .fill{height:100%;background:var(--accent);border-radius:99px}
.bar .num{text-align:right;color:var(--dim);font-variant-numeric:tabular-nums}
#folders{font-size:12px;color:var(--dim);margin-top:12px;border-top:1px solid var(--line);padding-top:10px}
#folders span{margin-right:14px;white-space:nowrap}#folders b{color:var(--text);font-weight:600}

#bottom{display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:1fr;gap:12px}
#bottom .card{display:flex;flex-direction:column;justify-content:center;position:relative}
#bottom .card:last-child{grid-column:span 2}
#bottom .ico{position:absolute;top:12px;right:12px;width:34px;height:34px;padding:7px;border-radius:var(--r2);background:var(--soft);color:var(--accent)}

#map svg{display:block;width:100%;max-height:340px}
#map g{cursor:pointer}
#map polygon{fill:#1c2430;stroke:var(--bg);stroke-width:1.8;transition:fill .15s}
#map .built polygon{fill:var(--accent)}
#map text{fill:var(--dim);font-size:9px;text-anchor:middle;dominant-baseline:central;pointer-events:none}
#map .built text{fill:var(--ink);font-weight:700}
#map g:hover polygon{stroke:var(--text)}
#map g.sel polygon{stroke:#fff;stroke-width:3}

#room{flex:none;height:340px;overflow:auto;overflow-wrap:anywhere;border-top:1px solid var(--line);margin-top:10px;padding-right:8px;font-size:13px}
#room h2{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:10px;background:var(--card);padding:10px 0;white-space:nowrap;color:var(--accent);font-size:20px}
#room h2 .name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:17px;color:var(--text)}
#room h3{display:flex;align-items:center;gap:8px;font-size:11px;text-transform:uppercase;letter-spacing:.9px;color:var(--dim);margin:14px 0 6px}
#room h3:after{content:'';flex:1;height:1px;background:var(--line)}
.tag{flex:none;font-size:11px;font-weight:600;border:1px solid var(--line);border-radius:999px;padding:2px 10px;color:var(--dim)}
.tag.on{color:var(--accent);border-color:var(--accent);background:var(--soft)}
.doors{display:flex;flex-wrap:wrap;gap:6px}
.doors span{cursor:pointer;border:1px solid var(--line);border-radius:999px;padding:4px 12px 4px 5px;font-size:12px;background:var(--inset)}
.doors span:hover{border-color:var(--accent)}
.doors b{display:inline-block;min-width:22px;text-align:center;margin-right:6px;border-radius:999px;background:var(--accent);color:var(--ink)}
#room ul{padding-left:18px}#room code{background:var(--inset);padding:1px 5px;border-radius:4px}
#room blockquote{border-left:3px solid var(--accent);background:var(--inset);padding:9px 12px;border-radius:0 var(--r2) var(--r2) 0;line-height:1.55}
.doors small{color:var(--dim);margin-left:6px}
#roomfoot{display:flex;justify-content:space-between;align-items:center;gap:10px;border-top:1px solid var(--line);margin-top:8px;padding-top:10px;font-size:12px;color:var(--dim)}
#roomfoot button{color:var(--accent);padding:5px 12px;font-size:12px}

.actions{display:flex;gap:18px;flex:none}
.group{min-width:0}.group>div:last-child{display:flex;gap:8px}
.actions button{flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0;padding:7px 4px}
.actions button:hover{transform:translateY(-2px)}
.actions svg{width:30px;height:30px;padding:6px;border-radius:8px}
.actions b{white-space:nowrap}

dialog{margin:auto;width:85vw;max-height:80vh;background:var(--card);color:var(--text);border:1px solid var(--line);border-radius:var(--r);padding:18px;box-shadow:0 20px 60px #000a}
dialog::backdrop{background:#000a;backdrop-filter:blur(3px)}
#ask{width:min(460px,90vw)}
pre{font:12px/1.5 Consolas,monospace;white-space:pre-wrap;margin-top:8px}
#toast{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);background:var(--accent);color:var(--ink);font-weight:600;padding:8px 16px;border-radius:var(--r2);font-size:13px;opacity:0;pointer-events:none;transition:opacity .2s;box-shadow:0 8px 24px #0008}
#toast.show{opacity:1}

:root{--orange:#ff8a1f;--folder:#ffca45}
html,body{width:100%;height:100%;overflow:hidden}
body{min-width:0;padding:0}
#stage{position:absolute;left:0;top:0;padding:12px 16px;display:flex;flex-direction:column;gap:10px;transform-origin:0 0}
#alerts{height:28px;flex:none;flex-wrap:nowrap;overflow:hidden;margin:0}
.chip{flex:none;max-width:620px}
#top{flex:none;grid-template-columns:repeat(5,minmax(0,1fr));grid-auto-rows:80px;gap:10px;margin:0}
#top .card{position:relative;padding:8px 14px}
#top .label{margin-bottom:2px}#top .big{font-size:21px;line-height:26px}#top .note{margin-top:0}
#top .ico{position:absolute;top:8px;right:10px;width:30px;height:30px;padding:6px;border-radius:var(--r2);background:var(--soft);color:var(--accent)}
#top .go{cursor:pointer}#top .go:hover{border-color:var(--folder)}
#top .go .ico{color:var(--folder);background:#ffca451f;fill:var(--folder)}
#work,#work.nogit{flex:1;min-height:0;margin:0;gap:10px;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr) minmax(0,1.15fr);grid-template-rows:minmax(0,1fr) 330px;grid-template-areas:"commit log hex" "files term hex"}
#stage.narrow #work{grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);grid-template-rows:minmax(0,1fr) 340px 240px;grid-template-areas:"commit hex" "log hex" "files term"}
#work>.card{min-height:0;overflow:hidden}
.a-log{display:flex;flex-direction:column}.a-term{grid-area:term;display:flex;flex-direction:column}
#commits{flex:1;min-height:0;overflow:hidden}#commits .row{height:28px;padding-top:0;padding-bottom:0}#commits .mini{padding:1px 9px}
#stage.narrow .a-files .bar:nth-child(n+8){display:none}
#room{font-size:12.5px;line-height:1.35}#room h2{padding:4px 0;font-size:17px}#room h2 .name{font-size:15px}
#room h3{margin:7px 0 3px}#room blockquote{padding:6px 10px;line-height:1.4}.doors{gap:4px}.doors span{padding:2px 10px 2px 4px}
#roomfoot{margin-top:4px;padding-top:6px}
.a-log .tools{flex-wrap:nowrap;align-items:stretch;margin-top:8px}
#web{white-space:nowrap}
#stashes{display:flex;gap:6px;flex:1;min-width:0}
#stashes select{flex:1;min-width:0}
.pill{border:1px solid var(--line);border-radius:var(--r2);padding:7px 14px;color:var(--dim);background:var(--inset);white-space:nowrap}
#jobhead{display:flex;justify-content:space-between;align-items:center;height:26px}
#console{flex:1;min-height:0;overflow:auto;background:#05070a;border:1px solid var(--line);border-radius:var(--r2) var(--r2) 0 0;padding:8px 10px;margin:0}
.prompt{display:flex;align-items:center;gap:8px;background:#05070a;border:1px solid var(--line);border-top:0;border-radius:0 0 var(--r2) var(--r2);padding:4px 10px;font:12px Consolas,monospace;color:var(--good)}
#cmd{flex:1;min-width:0;border:0;background:transparent;box-shadow:none;padding:3px 0;font:12px Consolas,monospace}
.a-hex{display:flex!important;flex-direction:column}
#map{flex:none;height:190px}#map svg{width:100%;height:100%;max-height:none}
#room{flex:1;height:auto;min-height:0;margin-top:6px}
.bar{margin:1px 0}#folders{margin-top:8px;padding-top:6px;white-space:nowrap;overflow:hidden}#folders span{margin-right:10px}
.group{--c:#ff8a1f}.group.g1{--c:#4aa8ff}.group.g2{--c:#ff5d5d}
.group>.label{text-align:center;color:var(--c);font-weight:700}
.actions button{background:#08090b;border-color:color-mix(in srgb,var(--c) 40%,transparent);color:#e6edf3}
.actions button:hover{background:color-mix(in srgb,var(--c) 10%,#08090b);border-color:var(--c)}
.actions svg{background:color-mix(in srgb,var(--c) 14%,transparent);color:var(--c)}
button:disabled{opacity:.35;pointer-events:none}
[hidden]{display:none!important}
#top .web .ico{color:#4aa8ff;background:#4aa8ff1f;fill:none}
</style>
</head>
<body>
<div id="stage">
<div id="alerts"></div>
<div class="grid g5" id="top"></div>
<div id="work">
<div class="card gitcard a-commit"><div class="label" id="chlabel">Değişiklikler</div><div class="scroll" id="changes"></div>
<input id="msg" placeholder="Commit mesajı (Enter: commit)" autocomplete="off">
<div class="tools"><button class="mini main" data-a="commit">Commit</button><button class="mini" data-a="sync">⇅ Eşitle</button><button class="mini" data-a="amend" title="Son commite ekle (amend). Mesaj boşsa eskisi kalır.">＋ Üstüne ekle</button><button class="mini danger" data-a="discardAll">↶ Son commite dön</button></div></div>
<div class="card gitcard a-log"><div class="label">Son 8 commit</div><div id="commits"></div>
<div class="tools"><select id="branches" title="Dal değiştir"></select><a id="web" target="_blank" rel="noopener" title="Depoyu aç"><img src="https://github.com/favicon.ico" alt="GitHub" onerror="this.remove()"><span id="repo"></span></a><div id="stashes"></div></div></div>
<div class="card a-term"><div id="jobhead"><div class="label" id="joblabel">Terminal · MINGW64</div><button class="mini danger" id="stop" hidden></button></div><pre id="console"></pre>
<div class="prompt"><span>$</span><input id="cmd" placeholder="komut yaz, Enter" autocomplete="off" spellcheck="false"></div></div>
<div class="card a-hex"><div class="label" id="maplabel">Petek haritası</div><div id="map"></div><div id="room"></div><div id="roomfoot"></div></div>
<div class="card a-files"><div class="label">En büyük dosyalar · satır</div><div id="files"></div><div id="folders"></div></div>
</div>
<div class="actions" id="actions"></div>
</div>
<div id="toast"></div>
<dialog id="ask"><form method="dialog"><pre id="asktext"></pre><div class="tools"><button class="mini" value="no" autofocus>Vazgeç</button><button class="mini danger" value="yes">Evet, onaylıyorum</button></div></form></dialog>
<dialog id="dlg"><form method="dialog"><button class="mini">Kapat</button></form><pre id="out"></pre></dialog>
<script>
var TOKEN='__TOKEN__';
var GROUPS=[['Çalıştır',[['sunucu','Önizle','Sunucuyu başlat'],['tarayici','Tarayıcı','Oyunu tarayıcıda aç'],['gelistir','Geliştir','Tauri penceresinde canlı geliştirme'],['oyna','Oyna','Exe derle ve aç']]],['Derle',[['build','Build','Web sürümünü dist klasörüne derle'],['cekirdek','Çekirdek','Blood test ve DLL'],['exe','Exe','Yalnız exe derle'],['kurulum','Kur','Derle ve bilgisayara kur']]],['Kod',[['yorum','Yorum','Yorumları temizle'],['duzelt','Import','Import yollarını düzelt'],['zip','Zip','Claude paketi'],['prompt','Prompt','prompt.md metinlerini koda uygula']]]];
var ACTIONS=[].concat.apply([],GROUPS.map(function(g){return g[1];}));
function $(id){return document.getElementById(id);}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function num(n){return Number(n).toLocaleString('tr-TR');}
function size(b){return b>=1048576?(b/1048576).toFixed(1)+' MB':Math.max(1,Math.round(b/1024))+' KB';}
function ago(ms){if(!ms)return '—';var s=Math.round((Date.now()-ms)/1000);if(s<45)return 'az önce';if(s<3600)return Math.round(s/60)+' dk önce';if(s<86400)return Math.round(s/3600)+' sa önce';return Math.round(s/86400)+' gün önce';}
function icon(d,cls){return '<svg class="'+(cls||'')+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';}
var ICONS={build:'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',cekirdek:'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',gelistir:'M8 6l-6 6 6 6M16 6l6 6-6 6',klasor:'M3 6h6l2 2h10v11H3z',tarayici:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',oyna:'M7 4l13 8-13 8z',exe:'M12 3l8 4v10l-8 4-8-4V7zM4 7l8 4 8-4M12 11v10',kurulum:'M12 3v12M7 11l5 5 5-5M4 20h16',yorum:'M4 4h16v12H9l-5 4zM8 9h8M8 12h5',zip:'M4 4h16v4H4zM5 8v12h14V8M10 12h4',duzelt:'M4 20L16 8M14 6l4 4M18 3v3M16.5 4.5h3M7 4v4M5 6h4',sunucu:'M4 4h16v7H4zM4 13h16v7H4zM8 7.5h.01M8 16.5h.01',hazirla:'M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4h4V5zM8 15v4h4v-4z',menu:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',belge:'M6 3h9l4 4v14H6zM9 13l2 2 4-4'};
function card(label,big,note,cls,ico,href){return (href?'<a class="card web go" style="text-decoration:none;color:inherit" href="'+esc(href)+'" target="_blank" rel="noopener">':'<div class="card">')+(ico?icon(ICONS[ico],'ico'):'')+'<div class="label">'+esc(label)+'</div><div class="big '+(cls||'')+'">'+esc(big)+'</div><div class="note" title="'+esc(note||'')+'">'+esc(note||'')+'</div>'+(href?'</a>':'</div>');}
function chip(cls,text){return '<div class="chip '+cls+'" title="'+esc(text)+'">'+esc(text)+'</div>';}
function artifact(label,f,empty,ico,key,extra){if(!f)return card(label,'Yok',empty,'muted','klasor').replace('class="card"','class="card go"');return card(label,f.stale?'Eski':'Güncel',size(f.size)+(extra?' · '+extra:'')+' · '+ago(f.mtime),f.stale?'warn':'ok',ico).replace('class="card"','class="card go" data-show="'+key+'"');}
function alerts(d){
var a=[],g=d.git;
if(d.server&&!d.checking)a.push(chip('','Arka plan denetimleri önizleme kapanınca sürer'));
if(d.ts.state==='bad')a.push(chip('bad',d.ts.count+' TypeScript hatası: '+d.ts.first));
if(d.build.state==='bad')a.push(chip('bad','Build başarısız: '+d.build.first));
d.largest.forEach(function(f){if(f.lines>d.limits.max)a.push(chip('bad',f.name+' '+d.limits.max+' satırı geçti'));});
d.game.issues.slice(0,4).forEach(function(t){a.push(chip('warn',t));});
if(d.game.issues.length>4)a.push(chip('warn','+'+(d.game.issues.length-4)+' tutarsızlık daha'));
if(g&&g.files.length)a.push(chip('warn','Commit bekliyor: '+g.files.slice(0,3).map(function(f){return f.path;}).join(', ')+(g.files.length>3?' …':'')));
if(g&&g.unpushed)a.push(chip('warn',g.unpushed+' commit push edilmedi'));
if(d.exe&&d.exe.stale)a.push(chip('warn','Exe son koddan eski'));
if(d.setup&&d.setup.stale)a.push(chip('warn','Kurulum paketi son koddan eski'));
if(d.commentCount)a.push(chip('warn',d.commentCount+' yorum satırı: '+d.commentFiles.join(', ')));
if(!a.length)a.push(chip(d.ts.state==='wait'?'':'ok',d.ts.state==='wait'?'Kontrol ediliyor…':'Her şey yolunda'));
return a.join('');
}
function hexMap(rooms){
var R=24,out='';
rooms.forEach(function(o){
var x=R*Math.sqrt(3)*(o.q+o.r/2),y=R*1.5*o.r,pts=[];
for(var i=0;i<6;i++){var a=Math.PI/6+i*Math.PI/3;pts.push((x+R*Math.cos(a)).toFixed(1)+','+(y+R*Math.sin(a)).toFixed(1));}
out+='<g data-room="'+o.id+'" class="'+(o.built?'built':'')+(o.id===selected?' sel':'')+'"><title>'+o.id+'. '+esc(o.label)+(o.built?' · kurulu':' · boş')+'</title><polygon points="'+pts.join(' ')+'"/><text x="'+x.toFixed(1)+'" y="'+y.toFixed(1)+'">'+o.id+'</text></g>';
});
return '<svg viewBox="-150 -134 300 268">'+out+'</svg>';
}
var ASK={amend:'Son commit zaten yüklenmiş. Üstüne eklersen sonraki Eşitle uzak depodaki commiti değiştirir. Devam?',discardAll:'Commit edilmemiş tüm değişiklikler kaldırılıp son commite dönülecek. Yedeği saklanır. Devam?',discardFile:'Bu dosyadaki değişiklik geri alınsın mı? Yedeği saklanır.',goto:'Proje bu commitin haline getirilecek. Geçmiş silinmez. Emin misin?'};
var lastGit='';
function btn(a,label,attr){return '<button class="mini" data-a="'+a+'" '+(attr||'')+'>'+label+'</button>';}
function renderGit(g){
$('work').className=g?'':'nogit';
if(!g)return;
var key=JSON.stringify(g);if(key===lastGit)return;lastGit=key;
$('chlabel').textContent='Son committen beri · '+g.files.length+' dosya'+(g.unpushed?' · ↑'+g.unpushed:'')+(g.behind?' · ↓'+g.behind:'');
var names={A:'yeni',M:'değişti',D:'silindi',R:'taşındı',C:'çakışma'};
$('changes').innerHTML=g.files.map(function(f){var p=esc(f.path);return '<div class="row '+f.kind+'"><b style="width:52px">'+names[f.kind]+'</b><span class="grow" data-a="diff" data-file="'+p+'" title="'+p+'">'+p+'</span>'+(f.add?'<span class="ok">+'+f.add+'</span><span class="bad">−'+f.del+'</span>':'')+btn('discardFile','↶','data-file="'+p+'" title="Geri al"')+'</div>';}).join('')||'<div class="muted">Değişiklik yok</div>';
$('commits').innerHTML=g.commits.map(function(c,i){var h='data-hash="'+c.hash+'"';return '<div class="row"><code class="muted">'+c.hash.slice(0,7)+'</code><span class="grow" data-a="diff" '+h+' title="'+esc(c.message+' · '+c.author)+'">'+(c.pushed?'':'↑ ')+esc(c.message)+'</span><span class="muted">'+ago(c.time)+'</span>'+btn('goto','Buraya dön',h)+'</div>';}).join('')||'<div class="muted">Henüz commit yok</div>';
$('stashes').innerHTML=g.stashes.length?'<select id="stashsel" title="Geri alınan değişikliklerin yedekleri">'+g.stashes.map(function(s){return '<option value="'+s.hash+'">'+esc(s.text.replace(/^.*Panel yedeği: /,''))+'</option>';}).join('')+'</select>'+btn('restore','Geri getir','data-hash="'+g.stashes[0].hash+'"'):'<span class="pill">Yedek yok</span>';
$('branches').innerHTML=g.branches.map(function(b){return '<option'+(b===g.branch?' selected':'')+'>'+esc(b)+'</option>';}).join('');
$('web').href=g.web;$('web').style.display=g.web?'':'none';$('repo').textContent=g.web.split('/').pop();
}
function show(text){$('out').textContent=text;$('dlg').showModal();}
function gitRun(body){
if(ASK[body.a]&&!body.ok){
var d=$('ask');$('asktext').textContent=ASK[body.a]+(body.info?'\n\n'+body.info:'');d.returnValue='';
d.onclose=function(){if(d.returnValue==='yes'){body.ok=true;gitRun(body);}};
d.showModal();return;}
if(body.a!=='diff'){if(gitBusy||job.running)return;gitBusy=true;lock();toast('Çalışıyor…');}
fetch('/api/git',{method:'POST',headers:{'x-token':TOKEN},body:JSON.stringify(body)}).then(function(r){return r.json();}).then(function(r){
if(body.a!=='diff'){gitBusy=false;lock();}
if(!r.ok||body.a==='diff')show(r.text);else{toast(r.text);if(body.a==='commit'||body.a==='amend')$('msg').value='';}
tick();}).catch(function(){gitBusy=false;lock();toast('İşlem başarısız');});
}
document.addEventListener('click',function(e){
var el=e.target.closest('[data-a]');if(!el)return;
var b={a:el.dataset.a,file:el.dataset.file,hash:el.dataset.hash};
if(b.a==='goto')b.info=el.parentNode.querySelector('code').textContent+'  '+el.parentNode.querySelector('.grow').textContent;
if(b.a==='commit'||b.a==='amend')b.message=$('msg').value;
if(b.a==='amend'){var head=document.querySelector('#commits .grow');if(!head||head.textContent.indexOf('↑ ')===0)b.ok=true;}
gitRun(b);
});
$('msg').addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.isComposing)gitRun({a:'commit',message:this.value});});
$('branches').addEventListener('change',function(){lastGit='';gitRun({a:'switch',name:this.value});});
var selected=0,game=null,files={},lastRoom='';
function md(s){return esc(s).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/\x60([^\x60]+)\x60/g,'<code>$1</code>');}
function has(text){return (String(text).match(/\d+/g)||[]).indexOf(String(selected))>=0;}
function renderRoom(){
var f=files[selected];
$('roomfoot').innerHTML=(f?'<button class="mini" data-open="'+selected+'" title="'+esc(f.file)+'">VS Code’da aç · '+esc(f.file.split('/').pop())+'</button><span title="'+new Date(f.mtime).toLocaleString('tr-TR')+'">Son değiştirme: '+ago(f.mtime)+'</span>':'<span>Bu odanın kod dosyası yok</span>');
var r=game.info[selected],html='';
if(!r)html='<div class="muted">Level.md içinde '+selected+'. oda yok</div>';
else{
html='<h2>'+selected+'. <span class="name">'+esc(r.name)+'</span><span class="tag'+(r.state==='Kurulu'?' on':'')+'">'+r.state+'</span></h2>';
r.fields.forEach(function(x){
html+='<h3>'+esc(x[0])+'</h3>';
if(x[0]==='Kapılar')html+='<div class="doors">'+x[1].split(/, (?=\d+ \()/).map(function(t){var m=/^(\d+) \((.*)\)$/.exec(t);if(!m)return md(t);var n=game.info[m[1]];return '<span data-room="'+m[1]+'"><b>'+m[1]+'</b>'+esc(n?n.name:'')+'<small>'+esc(m[2])+'</small></span>';}).join('')+'</div>';
else html+=x[0]==='Kural'?'<blockquote>'+md(x[1])+'</blockquote>':'<div>'+md(x[1])+'</div>';
});
var list=game.items.filter(function(i){return has(i.at)||has(i.use);});
if(list.length)html+='<h3>Eşyalar</h3><ul>'+list.map(function(i){return '<li><b>'+esc(i.name)+'</b> · '+(has(i.at)?'burada bulunur (şart: '+esc(i.need)+')':'burada kullanılır')+(i.done?'':' <span class="tag">kodda yok</span>')+'</li>';}).join('')+'</ul>';
}
if(html!==lastRoom){lastRoom=html;$('room').innerHTML=html;$('room').scrollTop=0;}
}
document.addEventListener('click',function(e){
var el=e.target.closest('[data-open]');if(!el)return;
fetch('/api/ac?oda='+el.dataset.open,{method:'POST',headers:{'x-token':TOKEN}}).then(function(r){toast(r.ok?'VS Code’da açıldı':'Açılamadı: code komutu bulunamadı');}).catch(function(){toast('Açılamadı');});
});
document.addEventListener('click',function(e){
var el=e.target.closest('[data-room]');if(!el||!game)return;
selected=Number(el.getAttribute('data-room'));$('map').innerHTML=hexMap(game.rooms);renderRoom();
});
function render(d){
renderGit(d.git);
$('alerts').innerHTML=alerts(d);
var g=d.game,built=g.rooms.filter(function(r){return r.built;}).length,git=d.git;
var ts=d.ts.state==='ok'?['Temiz','0 hata','ok']:d.ts.state==='bad'?[d.ts.count+' hata',d.ts.first,'bad']:['…','kontrol ediliyor','muted'];
var bd=d.build.state==='ok'?['Geçti','paket '+size(d.build.size),'ok']:d.build.state==='bad'?['Kaldı',d.build.first,'bad']:['…','kontrol ediliyor','muted'];
$('top').innerHTML=card('Oyun ilerlemesi','%'+Math.round(built/g.rooms.length*100),built+' / '+g.rooms.length+' oda kurulu · '+g.doors+' kapı')+card('TypeScript',ts[0],ts[1],ts[2])+card('Build',bd[0],bd[1],bd[2])+(git?card('Git · '+git.branch,git.files.length?git.files.length+' değişiklik':git.unpushed?git.unpushed+' push bekliyor':'Temiz',git.lastMessage+' · '+ago(git.lastTime),git.files.length||git.unpushed?'warn':'ok'):card('Git','Yok','depo bulunamadı','muted'));
$('maplabel').textContent='Petek haritası · '+built+' / '+g.rooms.length;
game=g;files=d.roomFiles;$('map').innerHTML=hexMap(g.rooms);renderRoom();
$('files').innerHTML=d.largest.map(function(f){var c=f.lines>d.limits.max?'var(--bad)':f.lines>d.limits.warn?'var(--warn)':'var(--accent)';return '<div class="bar"><div class="name" title="'+esc(f.file)+'">'+esc(f.name)+'</div><div class="track"><div class="fill" style="width:'+Math.min(100,f.lines/d.limits.max*100)+'%;background:'+c+'"></div></div><div class="num">'+num(f.lines)+'</div></div>';}).join('');
$('folders').innerHTML=d.folders.map(function(f){return '<span>'+esc(f.name)+' <b>'+num(f.lines)+'</b></span>';}).join('');
$('top').innerHTML+=card('Kod',num(d.lineCount)+' satır',num(d.commentLines)+' yorum · '+num(d.blankLines)+' boş · '+d.fileCount+' dosya',d.commentCount?'warn':'')+artifact('Exe',d.exe,'henüz derlenmedi','klasor','exe')+artifact('Kurulum paketi',d.setup,'henüz üretilmedi','klasor','setup')+artifact('Claude zip',d.zip,'henüz üretilmedi','klasor','zip',d.zipTokens?'~'+(d.zipTokens/1000).toFixed(1)+'k token':'')+card('Önizleme sunucusu',d.server?'Oyunu aç':'Kapalı',d.serverUrl,d.server?'ok':'muted','tarayici',d.server?d.serverUrl:'')+card('Uyum',g.issues.length?g.issues.length+' fark':'Uyumlu','Level.md ↔ kapılar ve odalar',g.issues.length?'warn':'ok','belge');
showJob(d.job);
}
function toast(t){var el=$('toast');el.textContent=t;el.className='show';setTimeout(function(){el.className='';},1800);}
var job={running:false},gitBusy=false,polling=false,asked=true;
function lock(){var off=job.running||gitBusy;document.querySelectorAll('.actions button,[data-a],#branches,#msg,#cmd,#stashsel').forEach(function(el){el.disabled=off&&el.dataset.a!=='diff';if(el.dataset.k==='sunucu'&&job.server)el.disabled=true;});}
function showJob(j){
var was=job.running;job=j;
var names={term:'Terminal · MINGW64','yorum-onay':'Yorum'};ACTIONS.forEach(function(a){names[a[0]]=a[1];});
$('joblabel').textContent=(names[j.key]||names.term)+(j.running?' · çalışıyor…':j.code?' · hata '+j.code:'');
var c=$('console'),end=c.scrollTop+c.clientHeight>=c.scrollHeight-20;if(c.textContent!==j.log){c.textContent=j.log||'';if(end)c.scrollTop=c.scrollHeight;}
$('cmd').title=j.cwd||'';
$('stop').hidden=!j.server&&!j.running;$('stop').textContent=j.running?'Durdur (Ctrl+C)':'Önizlemeyi durdur';lock();
if(was&&!j.running&&j.key==='yorum'&&j.code===0&&!asked){var part=j.log.slice(j.log.lastIndexOf('» yorum'));if(part.indexOf('yorum silinecek')>=0){asked=true;confirmBox('Çıktıda listelenen dosyalar temizlensin mi?',function(){run('yorum-onay');});}}
if(j.running&&!polling){polling=true;setTimeout(poll,document.hidden?3000:400);}
}
function poll(){polling=false;fetch('/api/is',{headers:{'x-token':TOKEN}}).then(function(r){return r.json();}).then(showJob).catch(function(){});}
function confirmBox(text,yes){var d=$('ask');$('asktext').textContent=text;d.returnValue='';d.onclose=function(){if(d.returnValue==='yes')yes();};d.showModal();}
function run(k){if(job.running||gitBusy)return;asked=k!=='yorum';job={running:true,key:k};lock();
fetch('/api/calis?k='+k,{method:'POST',headers:{'x-token':TOKEN}}).then(function(r){return r.json();}).then(function(r){if(r.text)toast(r.text);job={running:true};poll();}).catch(function(){job={running:false};lock();toast('Başlatılamadı');});}
function fit(){var narrow=innerWidth/innerHeight<1.3,w=narrow?1040:1660,h=narrow?1280:990,s=Math.min(innerWidth/w,innerHeight/h),st=$('stage');st.className=narrow?'narrow':'';st.style.width=innerWidth/s+'px';st.style.height=innerHeight/s+'px';st.style.transform='scale('+s+')';}
var history_=[],at=0;
$('cmd').addEventListener('keydown',function(e){
var el=this;
if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();at=Math.max(0,Math.min(history_.length,at+(e.key==='ArrowUp'?-1:1)));el.value=history_[at]||'';return;}
if(e.key!=='Enter'||e.isComposing||job.running||gitBusy)return;
var text=el.value.trim();if(!text)return;
history_.push(text);at=history_.length;el.value='';
if(text==='clear'){$('console').textContent='';fetch('/api/temizle',{method:'POST',headers:{'x-token':TOKEN}}).then(poll);return;}
job={running:true};lock();
fetch('/api/komut',{method:'POST',headers:{'x-token':TOKEN},body:text}).then(function(r){return r.json();}).then(function(r){if(r.text)toast(r.text);job={running:true};poll();}).catch(function(){job={running:false};lock();toast('Komut gönderilemedi');});
});
document.addEventListener('keydown',function(e){if(e.ctrlKey&&e.key==='c'&&job.running&&!String(getSelection()))$('stop').click();});
document.addEventListener('change',function(e){if(e.target.id==='stashsel')e.target.nextElementSibling.dataset.hash=e.target.value;});
addEventListener('resize',fit);fit();
$('stop').addEventListener('click',function(){fetch('/api/durdur',{method:'POST',headers:{'x-token':TOKEN}}).then(tick);});
document.addEventListener('click',function(e){var el=e.target.closest('[data-show]');if(el)fetch('/api/goster?k='+el.dataset.show,{method:'POST',headers:{'x-token':TOKEN}}).then(function(r){if(!r.ok)toast('Dosya bulunamadı');});});
$('actions').innerHTML=GROUPS.map(function(g){return '<div class="group g'+GROUPS.indexOf(g)+'" style="flex:'+g[1].length+'"><div class="label">'+g[0]+'</div><div>'+g[1].map(function(a){return '<button data-k="'+a[0]+'" title="'+a[2]+'" onclick="run(\''+a[0]+'\')">'+icon(ICONS[a[0]]||ICONS.oyna)+'<b>'+a[1]+'</b></button>';}).join('')+'</div></div>';}).join('');
var checkingStatus=false,lastHeartbeat=0;
async function tick(){
  if(document.hidden){if(Date.now()-lastHeartbeat>30000){lastHeartbeat=Date.now();fetch('/api/is',{headers:{'x-token':TOKEN}}).catch(function(){});}return;}
  if(checkingStatus)return;
  checkingStatus=true;
  var response;
  try{
    response=await fetch('/api/durum',{headers:{'x-token':TOKEN}});
    if(!response.ok)throw Error('HTTP '+response.status);
    render(await response.json());
  }catch(error){
    console.error('Panel durumu:',error);
    $('alerts').innerHTML=chip('bad',response?'Panel durumu okunamadı':'Panel bağlantısı koptu');
  }finally{checkingStatus=false;}
}
setInterval(tick,2500);tick();
document.addEventListener('visibilitychange',function(){if(!document.hidden)tick();});
window.addEventListener('pageshow',tick);
window.addEventListener('pagehide',function(){navigator.sendBeacon('/api/kapat?t='+TOKEN);});
</script>
</body>
</html>
`;
