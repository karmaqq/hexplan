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
.a-term{grid-area:term!important;display:flex;flex-direction:column}.a-find{grid-area:find;display:flex;flex-direction:column;gap:6px}
#work,#work.nogit,#stage.narrow #work{grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.6fr);grid-template-rows:minmax(0,1fr) 420px;grid-template-areas:"commit log term" "files find term"}
#top{grid-template-columns:repeat(4,minmax(0,1fr))!important}
#xterm{flex:1;min-height:0;background:#05070a;padding:6px;overflow:hidden}
#hits{flex:1;min-height:0;overflow:auto}#hits .row{cursor:pointer}#hits .sel{background:var(--soft)}
#edit textarea{width:100%;box-sizing:border-box;font:inherit;color:var(--text);background:var(--inset);border:1px solid var(--line);border-radius:8px;padding:6px}
.a-term{margin:0}#jobhead{height:auto;margin-bottom:10px}
#work,#work.nogit,#stage.narrow #work{grid-template-columns:minmax(0,1fr) minmax(0,1.35fr) minmax(0,1.45fr);grid-template-rows:minmax(0,1fr) 500px;grid-template-areas:"commit log top" "files find term"}
#stage.narrow #work{grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr) 340px 420px;grid-template-areas:"commit top" "log top" "files find";grid-auto-rows:320px}
#stage.narrow .a-term{grid-area:auto!important;grid-column:1/-1}
#work.nogit{grid-template-areas:"top top top" "files find term"}
#top{grid-area:top;display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;grid-template-rows:repeat(3,minmax(0,1fr));gap:10px;min-height:0}
#top>*{min-height:0;overflow:hidden;position:relative;padding:10px 14px}
#top>:nth-child(1){grid-area:1/1/3/3}#top>:nth-child(4){grid-column:3/5}#top>:nth-child(5){grid-area:3/1/4/3}#top>:nth-child(6){grid-area:3/3/4/5}
.huge{font-size:44px;font-weight:800;line-height:1.1;color:var(--accent)}
.stack{display:flex;height:10px;border-radius:99px;overflow:hidden;margin:4px 0 6px}
.legend{display:flex;gap:14px;font-size:12px;color:var(--dim);margin-bottom:4px}.legend i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px}
#codecard .bar{margin:2px 0;grid-template-columns:90px 1fr 56px}
.a-find{gap:12px;padding:18px 20px}#q,#cat{padding:10px 12px}
#hits .row{padding:9px 8px;font-size:13px;gap:12px}#edit:empty{display:none}
#edit{border-top:1px solid var(--line);padding-top:12px;line-height:2.4}#edit textarea{line-height:1.45;padding:10px}
.tbtns{display:flex;gap:6px}.tbtns button{padding:4px 12px}
#top{grid-template-columns:repeat(6,minmax(0,1fr))!important;grid-template-rows:minmax(0,1fr) 72px 72px;gap:8px}
#top>.card{grid-area:auto!important;padding:8px 12px;border-radius:12px;box-shadow:none}
#top>:nth-child(1){grid-column:1/-1!important}
#top>:nth-child(n+2):nth-child(-n+4){grid-column:span 2!important}
#top>:nth-child(n+5){grid-column:span 3!important}
#top .label{font-size:10px;margin:0}#top .big{font-size:19px;line-height:1.3;margin:0}#top .note{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#top .ico{width:24px;height:24px;padding:4px;top:8px;right:8px}
#codecard{display:grid;grid-template-columns:1.1fr 1fr;gap:22px;align-items:center}
#codecard .huge{font-size:42px;margin:4px 0}#codecard .legend{gap:10px;flex-wrap:wrap}#codecard .bar{margin:8px 0;grid-template-columns:64px 1fr 52px}
#hits{scrollbar-width:auto;scrollbar-color:auto;padding-right:6px}
#hits::-webkit-scrollbar{width:20px}
#hits::-webkit-scrollbar-track{background:var(--inset);border-radius:10px}
#hits::-webkit-scrollbar-thumb{background:var(--accent);border:4px solid var(--inset);border-radius:10px;min-height:60px}
select,::picker(select){appearance:base-select}
select{cursor:pointer;align-items:center;min-height:0}select:hover{border-color:var(--accent)}
select::picker-icon{color:var(--accent)}
::picker(select){background:var(--card);border:1px solid var(--accent);border-radius:12px;padding:6px;box-shadow:0 14px 40px #000b;max-height:320px}
option{padding:8px 12px;border-radius:8px;color:var(--text);gap:8px}option:hover,option:focus{background:var(--soft)}option:checked{color:var(--accent);font-weight:700}option::checkmark{color:var(--accent)}
</style>
<link rel="stylesheet" href="/term/xterm.css"><script src="/term/xterm.js"></script><script src="/term/fit.js"></script>
</head>
<body>
<div id="stage">
<div id="work">
<div id="top"></div>
<div class="card gitcard a-commit"><div class="label" id="chlabel">Değişiklikler</div><div class="scroll" id="changes"></div>
<input id="msg" placeholder="Commit mesajı (Enter: commit)" autocomplete="off">
<div class="tools"><button class="mini main" data-a="commit">Commit</button><button class="mini" data-a="sync">⇅ Eşitle</button><button class="mini" data-a="amend" title="Son commite ekle (amend). Mesaj boşsa eskisi kalır.">＋ Üstüne ekle</button><button class="mini danger" data-a="discardAll">↶ Son commite dön</button></div></div>
<div class="card gitcard a-log"><div class="label">Son 8 commit</div><div id="commits"></div>
<div class="tools"><select id="branches" title="Dal değiştir"></select><a id="web" target="_blank" rel="noopener" title="Depoyu aç"><img src="https://github.com/favicon.ico" alt="GitHub" onerror="this.remove()"><span id="repo"></span></a><div id="stashes"></div></div></div>
<div class="card a-term"><div id="jobhead"><div class="label" id="joblabel">Terminal</div><span class="tbtns"><button class="mini" id="demo" title="Zararsız örnek çıktılar">Örnek</button><button class="mini" id="wipe" title="Terminal ekranını temizle">Temizle</button><button class="mini danger" id="stop" hidden></button></span></div><div id="xterm"></div></div>
<div class="card a-find"><div class="label" id="findlabel">Prompt ara</div><input id="q" placeholder="metin, kategori, dosya…" autocomplete="off"><select id="cat"></select><div id="hits"></div><div id="edit"></div></div>
<div class="card a-files"><div class="label">En büyük dosyalar · satır</div><div id="files"></div></div>
</div>
<div class="actions" id="actions"></div>
</div>
<div id="toast"></div>
<dialog id="ask"><form method="dialog"><pre id="asktext"></pre><div class="tools"><button class="mini" value="no" autofocus>Vazgeç</button><button class="mini danger" value="yes">Evet, onaylıyorum</button></div></form></dialog>
<dialog id="dlg"><form method="dialog"><button class="mini">Kapat</button></form><pre id="out"></pre></dialog>
<script>
var TOKEN='__TOKEN__';
var GROUPS=[['Çalıştır',[['sunucu','Önizle','Sunucuyu başlat'],['tarayici','Tarayıcı','Oyunu tarayıcıda aç'],['gelistir','Geliştir','Tauri penceresinde canlı geliştirme'],['oyna','Oyna','Exe derle ve aç']]],['Derle',[['build','Build','Web sürümünü dist klasörüne derle'],['cekirdek','Çekirdek','Blood test ve DLL'],['exe','Exe','Yalnız exe derle'],['kurulum','Kur','Derle ve bilgisayara kur']]],['Kod',[['yorum','Yorum','Yorumları temizle'],['duzelt','Import','Import yollarını düzelt'],['zip','Zip','Claude paketi']]]];
var ACTIONS=[].concat.apply([],GROUPS.map(function(g){return g[1];}));
function $(id){return document.getElementById(id);}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function num(n){return Number(n).toLocaleString('tr-TR');}
function size(b){return b>=1048576?(b/1048576).toFixed(1)+' MB':Math.max(1,Math.round(b/1024))+' KB';}
function ago(ms){if(!ms)return '—';var s=Math.round((Date.now()-ms)/1000);if(s<45)return 'az önce';if(s<3600)return Math.round(s/60)+' dk önce';if(s<86400)return Math.round(s/3600)+' sa önce';return Math.round(s/86400)+' gün önce';}
function icon(d,cls){return '<svg class="'+(cls||'')+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';}
var ICONS={build:'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',cekirdek:'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',gelistir:'M8 6l-6 6 6 6M16 6l6 6-6 6',klasor:'M3 6h6l2 2h10v11H3z',tarayici:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',oyna:'M7 4l13 8-13 8z',exe:'M12 3l8 4v10l-8 4-8-4V7zM4 7l8 4 8-4M12 11v10',kurulum:'M12 3v12M7 11l5 5 5-5M4 20h16',yorum:'M4 4h16v12H9l-5 4zM8 9h8M8 12h5',zip:'M4 4h16v4H4zM5 8v12h14V8M10 12h4',duzelt:'M4 20L16 8M14 6l4 4M18 3v3M16.5 4.5h3M7 4v4M5 6h4',sunucu:'M4 4h16v7H4zM4 13h16v7H4zM8 7.5h.01M8 16.5h.01',hazirla:'M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4h4V5zM8 15v4h4v-4z',menu:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',belge:'M6 3h9l4 4v14H6zM9 13l2 2 4-4'};
function card(label,big,note,cls,ico,href){return (href?'<a class="card web go" style="text-decoration:none;color:inherit" href="'+esc(href)+'" target="_blank" rel="noopener">':'<div class="card">')+(ico?icon(ICONS[ico],'ico'):'')+'<div class="label">'+esc(label)+'</div><div class="big '+(cls||'')+'">'+esc(big)+'</div><div class="note" title="'+esc(note||'')+'">'+esc(note||'')+'</div>'+(href?'</a>':'</div>');}
function artifact(label,f,empty,ico,key,extra){if(!f)return card(label,'Yok',empty,'muted','klasor').replace('class="card"','class="card go"');return card(label,f.stale?'Eski':'Güncel',size(f.size)+(extra?' · '+extra:'')+' · '+ago(f.mtime),f.stale?'warn':'ok',ico).replace('class="card"','class="card go" data-show="'+key+'"');}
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
$('commits').innerHTML=g.commits.map(function(c,i){var h='data-hash="'+c.hash+'"';return '<div class="row"><code class="muted">'+c.hash.slice(0,7)+'</code><span class="grow" data-a="diff" '+h+' title="'+esc(c.message+' · '+c.author)+'">'+(c.pushed?'':'↑ ')+esc(c.message)+'</span><span class="muted" data-t="'+c.time+'">'+ago(c.time)+'</span>'+btn('goto','Buraya dön',h)+'</div>';}).join('')||'<div class="muted">Henüz commit yok</div>';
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
function check(label,v){return card(label,v[0],v[1],v[2]).replace('class="card"','class="card go" data-check="1" title="Tıkla: yeniden denetle"');}
function code(d){var t=d.totalLines||1,parts=[['Kod',d.lineCount,'var(--accent)'],['Yorum',d.commentLines,'var(--warn)'],['Boş',d.blankLines,'var(--hover)']],max=d.folders.length?d.folders[0].lines:1;
return '<div class="card" id="codecard"><div><div class="label">Kod satırı · '+d.fileCount+' dosya</div><div class="huge">'+num(d.lineCount)+'</div><div class="stack">'+parts.map(function(p){return '<i style="width:'+(p[1]/t*100)+'%;background:'+p[2]+'"></i>';}).join('')+'</div><div class="legend">'+parts.map(function(p){return '<span><i style="background:'+p[2]+'"></i>'+p[0]+' <b>'+num(p[1])+'</b></span>';}).join('')+'</div></div><div>'+d.folders.slice(0,4).map(function(f){return '<div class="bar"><div class="name">'+esc(f.name)+'</div><div class="track"><div class="fill" style="width:'+(f.lines/max*100)+'%"></div></div><div class="num">'+num(f.lines)+'</div></div>';}).join('')+'</div></div>';}
document.addEventListener('click',function(e){if(e.target.closest('[data-check]'))post('/api/denetle').then(function(){toast('Denetim başlatıldı');tick();});});
function render(d){
renderGit(d.git);
document.querySelectorAll('[data-t]').forEach(function(el){el.textContent=ago(Number(el.dataset.t));});

var ts=d.ts.state==='ok'?['Temiz','0 hata','ok']:d.ts.state==='bad'?[d.ts.count+' hata',d.ts.first,'bad']:['…','kontrol ediliyor','muted'];
var bd=d.build.state==='ok'?['Geçti','paket '+size(d.build.size),'ok']:d.build.state==='bad'?['Kaldı',d.build.first,'bad']:['…','kontrol ediliyor','muted'];
$('files').innerHTML=d.largest.map(function(f){return '<div class="bar" style="grid-template-columns:130px 1fr 110px"><div class="name" title="'+esc(f.file)+'">'+esc(f.name)+'</div><div class="track"><div class="fill" style="width:'+(f.lines/Math.max(1,d.largest[0].lines)*100)+'%"></div></div><div class="num">'+num(f.lines)+' · '+size(f.size)+'</div></div>';}).join('');
$('top').innerHTML=code(d)+check('TypeScript',ts)+check('Build',bd)+card('Sunucu',d.server?'Oyunu aç ↗':'Kapalı',d.server?d.serverUrl:'Önizle ile başlat',d.server?'ok':'muted','tarayici',d.server?d.serverUrl:'')+artifact('Exe',d.exe,'henüz derlenmedi','klasor','exe')+artifact('Kurulum paketi',d.setup,'henüz üretilmedi','klasor','setup');
showJob(d.job);
}
function toast(t){var el=$('toast');el.textContent=t;el.className='show';setTimeout(function(){el.className='';},1800);}
var job={running:false},gitBusy=false,polling=false,asked=true;
function lock(){var off=job.running||gitBusy;document.querySelectorAll('.actions button,[data-a],#branches,#msg,#stashsel').forEach(function(el){el.disabled=off&&el.dataset.a!=='diff';if(el.dataset.k==='sunucu'&&job.server)el.disabled=true;});}
function showJob(j){
var was=job.running;job=j;
var names={'yorum-onay':'Yorum'};ACTIONS.forEach(function(a){names[a[0]]=a[1];});
$('joblabel').textContent=(names[j.key]||'Terminal')+(j.running?' · çalışıyor…':j.code?' · hata '+j.code:'');
$('stop').hidden=!j.server&&!j.running;$('stop').textContent=j.running?'Durdur (Ctrl+C)':'Önizlemeyi durdur';lock();
if(was&&!j.running&&j.key==='yorum'&&j.code===0&&!asked){var part=j.log.slice(j.log.lastIndexOf('» yorum'));if(part.indexOf('yorum silinecek')>=0){asked=true;confirmBox('Çıktıda listelenen dosyalar temizlensin mi?',function(){run('yorum-onay');});}}
if(j.running&&!polling){polling=true;setTimeout(poll,document.hidden?3000:400);}
}
function poll(){polling=false;fetch('/api/is',{headers:{'x-token':TOKEN}}).then(function(r){return r.json();}).then(showJob).catch(function(){});}
function confirmBox(text,yes){var d=$('ask');$('asktext').textContent=text;d.returnValue='';d.onclose=function(){if(d.returnValue==='yes')yes();};d.showModal();}
function run(k){if(job.running||gitBusy)return;asked=k!=='yorum';job={running:true,key:k};lock();
fetch('/api/calis?k='+k,{method:'POST',headers:{'x-token':TOKEN}}).then(function(r){return r.json();}).then(function(r){if(r.text)toast(r.text);job={running:true};poll();}).catch(function(){job={running:false};lock();toast('Başlatılamadı');});}
function fit(){var narrow=innerWidth/innerHeight<1.3,w=narrow?1040:1660,h=narrow?1280:990,s=Math.min(innerWidth/w,innerHeight/h),st=$('stage');st.className=narrow?'narrow':'';st.style.width=innerWidth/s+'px';st.style.height=innerHeight/s+'px';st.style.transform='scale('+s+')';}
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
    toast(response?'Panel durumu okunamadı':'Panel bağlantısı koptu');
  }finally{checkingStatus=false;}
}
setInterval(tick,2500);tick();
function post(url,body){return fetch(url,{method:'POST',headers:{'x-token':TOKEN},body:body});}
if(window.Terminal){
var xt=new Terminal({fontFamily:'Cascadia Mono,Consolas,monospace',fontSize:12,scrollback:5000,theme:{background:'#05070a'}}),fa=new FitAddon.FitAddon(),queue=Promise.resolve();
xt.loadAddon(fa);xt.open($('xterm'));
xt.onData(function(s){queue=queue.then(function(){return post('/api/girdi',s);}).catch(function(){});});
xt.onResize(function(s){post('/api/boyut?c='+s.cols+'&r='+s.rows);});
$('wipe').onclick=function(){xt.reset();post('/api/temizle');xt.focus();};
$('demo').onclick=function(){post('/api/ornek').then(function(){xt.focus();});};
function copy(){navigator.clipboard.writeText(xt.getSelection()).then(function(){toast('Kopyalandı');xt.clearSelection();}).catch(function(){toast('Kopyalanamadı');});}
xt.attachCustomKeyEventHandler(function(e){
if(e.type!=='keydown'||!e.ctrlKey||e.altKey||e.metaKey)return true;
var k=e.key.toLowerCase();
if(k==='c'&&(xt.hasSelection()||e.shiftKey)){e.preventDefault();if(xt.hasSelection())copy();return false;}
if(k==='c'&&job.running){e.preventDefault();$('stop').click();return false;}
if(k==='v')return false;
if(k==='a'){e.preventDefault();xt.selectAll();return false;}
if(k==='l'){e.preventDefault();$('wipe').click();return false;}
return true;
});
$('xterm').addEventListener('contextmenu',function(e){e.preventDefault();if(xt.hasSelection())copy();else navigator.clipboard.readText().then(function(t){xt.paste(t);xt.focus();}).catch(function(){toast('Pano izni verilmedi, Ctrl+V kullan');});});
$('xterm').title='Ctrl+C: seçiliyse kopyala, değilse durdur · Ctrl+V: yapıştır · Ctrl+A: tümünü seç · Ctrl+L: temizle · Sağ tık: kopyala / yapıştır';
new ResizeObserver(function(){fa.fit();}).observe($('xterm'));
new EventSource('/api/akis?t='+TOKEN).onmessage=function(e){xt.write(JSON.parse(e.data));};
}else $('xterm').textContent='xterm kurulu değil: npm i -D node-pty@1.1.0 @xterm/xterm@5.5.0 @xterm/addon-fit@0.10.0';
var prompts=[],picked='';
function loadPrompts(){return fetch('/api/metin',{headers:{'x-token':TOKEN}}).then(function(r){if(!r.ok)return r.text().then(function(t){throw Error(t);});return r.json();}).then(function(list){prompts=list;var v=$('cat').value;
$('cat').innerHTML='<option value="">Tüm kategoriler</option>'+Array.from(new Set(list.map(function(p){return p.category;}))).map(function(c){return '<option>'+esc(c)+'</option>';}).join('');$('cat').value=v;search();}).catch(function(e){toast(e.message);});}
function low(s){return s.toLocaleLowerCase('tr-TR');}
function search(){var q=low($('q').value),c=$('cat').value;
var list=prompts.filter(function(p){return(!c||p.category===c)&&low(p.text+' '+p.context+' '+p.locations.map(function(l){return l.file;}).join(' ')).indexOf(q)>=0;});
$('findlabel').textContent='Prompt ara · '+list.length+' / '+prompts.length;
$('hits').innerHTML=list.map(function(p){return '<div class="row'+(p.key===picked?' sel':'')+'" data-key="'+p.key+'"><span class="pill" style="padding:0 6px">'+esc(p.category)+'</span><span class="grow" title="'+esc(p.text)+'">'+esc(p.text)+'</span></div>';}).join('');}
function edit(key){picked=key;var p=prompts.find(function(x){return x.key===key;});search();if(!p){$('edit').innerHTML='';return;}
$('edit').innerHTML='<div class="muted">'+esc(p.category+' · '+p.context)+'</div><textarea id="val" rows="2">'+esc(p.text)+'</textarea><button class="mini main" id="save">Uygula (Enter)</button> '+p.locations.map(function(l){return '<button class="mini" data-line="'+l.line+'" data-path="'+esc(l.file)+'">'+esc(l.file.split('/').pop())+':'+l.line+'</button>';}).join(' ');}
function save(){var v=$('val').value;post('/api/metin',JSON.stringify({key:picked,value:v})).then(function(r){return r.ok?r.json():r.text().then(function(t){throw Error(t);});}).then(function(r){picked=r.key;toast('Uygulandı');return loadPrompts().then(function(){edit(picked);});}).catch(function(e){toast(e.message);});}
$('q').addEventListener('input',search);$('q').addEventListener('focus',loadPrompts);$('cat').addEventListener('change',search);
$('hits').addEventListener('click',function(e){var el=e.target.closest('[data-key]');if(el)edit(el.dataset.key);});
$('edit').addEventListener('click',function(e){if(e.target.id==='save')save();var l=e.target.dataset;if(l.path)post('/api/ac?dosya='+encodeURIComponent(l.path)+'&satir='+l.line).then(function(r){toast(r.ok?'VS Code’da açıldı':'Açılamadı');});});
$('edit').addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.shiftKey&&e.target.id==='val'){e.preventDefault();save();}});
loadPrompts();
document.addEventListener('visibilitychange',function(){if(!document.hidden)tick();});
window.addEventListener('pageshow',tick);
window.addEventListener('pagehide',function(){navigator.sendBeacon('/api/kapat?t='+TOKEN);});
</script>
</body>
</html>
`;