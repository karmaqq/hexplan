import { ZIP_CSS, ZIP_DIALOG, ZIP_SCRIPT } from './zip-ui.mjs';

export const PANEL_HTML = String.raw`<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<title>Hexplan Panel</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{
  color-scheme:dark;
  --bg:#101113;--card:#181a1d;--inset:#131518;--line:#303337;--hover:#41454b;
  --text:#d4d7dc;--dim:#92979f;--accent:#a6b7ac;--soft:#262e2a;--ink:#101113;
  --warn:#d8b473;--bad:#e18b89;--good:#74b891;--r:5px;
  font-family:"Segoe UI",system-ui,sans-serif;font-size:13px;
}
*{box-sizing:border-box}
html,body{margin:0;width:100%;height:100%;background:var(--bg);color:var(--text)}
body{overflow:hidden}
button,input,select,textarea{font:inherit}
button,input,select,textarea,a{-webkit-tap-highlight-color:transparent}
button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:28px;padding:4px 9px;background:transparent;color:var(--text);border:1px solid transparent;border-radius:var(--r);cursor:pointer;white-space:nowrap}
button:hover{background:#24272b;border-color:var(--line)}
button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,[tabindex]:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
button:disabled{opacity:.4;cursor:not-allowed;pointer-events:none}
input,select,textarea{min-width:0;border:1px solid var(--line);border-radius:var(--r);background:var(--inset);color:var(--text);padding:7px 9px}
input::placeholder,textarea::placeholder{color:var(--dim)}
a{color:inherit;text-decoration:none}
[hidden]{display:none!important}
.ok{color:var(--good)}.warn{color:var(--warn)}.bad{color:var(--bad)}.muted,.sub{color:var(--dim)}
.mini{font-size:12px;min-height:26px;padding:3px 8px}
.main{background:#303d35;border-color:#4b6353;color:#e0e8e2;font-weight:600}
.main:hover{background:#405348;border-color:#6f9279}
.danger{color:var(--bad)}
.danger:hover{background:#352323;border-color:#604041}
.label{font-size:12px;font-weight:600;color:var(--text);margin:0}
.scroll,#hits,#commits,.pane-content,#files,.stats-scroll{overflow:auto;min-height:0;scrollbar-width:thin;scrollbar-color:#45494f transparent}
svg{display:block;width:16px;height:16px;flex:none}
#stage{display:grid;grid-template-rows:auto minmax(0,1fr) auto;height:100%;min-height:0}
#header{display:flex;align-items:center;gap:14px;min-width:0;min-height:45px;padding:7px 13px;background:var(--card);border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:8px;font-weight:700;white-space:nowrap;letter-spacing:.1px}
.brand small{font-size:11px;color:var(--dim);font-weight:400;letter-spacing:0}
#project{font:11px "Cascadia Mono",Consolas,monospace;color:#a8b9ad;background:#242d28;border:1px solid #3b4a40;border-radius:4px;padding:3px 6px;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#branch-indicator{max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dim);font:12px "Cascadia Mono",Consolas,monospace}
.header-divider{width:1px;height:20px;background:var(--line);flex:none}
#top{display:flex;align-items:center;gap:12px;min-width:0;flex:1;overflow:auto;scrollbar-width:none}
.status{display:inline-flex;align-items:center;gap:6px;flex:none;white-space:nowrap;font-size:12px;color:var(--dim);padding:2px 4px;border-radius:3px}
.status .dot{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
.status .status-name{color:var(--text)}
.status .status-value{font-size:11px}
.status.ok{color:var(--good)}.status.bad{color:var(--bad)}.status.warn{color:var(--warn)}
.status[href]:hover,.status[data-check]:hover{background:#292c30;cursor:pointer}
#connection{flex:none;font-size:11px;white-space:nowrap}
#work{display:grid;grid-template-columns:minmax(194px,.55fr) minmax(120px,.45fr) minmax(280px,1.05fr) minmax(290px,1fr);grid-template-rows:minmax(290px,1.2fr) minmax(220px,.9fr);grid-template-areas:"stats stats find git" "usage term term git";gap:9px;padding:9px;min-height:0;min-width:0;overflow:auto}
.a-term{grid-area:term;display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--bg);position:relative;border:1px solid var(--line);border-radius:var(--r);overflow:hidden}
#stats-pane{grid-area:stats}
#find-pane{grid-area:find}
#side{grid-area:git}
#jobhead{min-height:42px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:6px 10px;background:var(--card);border-bottom:1px solid var(--line)}
#joblabel{display:flex;align-items:center;gap:7px;min-width:0;white-space:nowrap;font-size:12px}
#joblabel-text{overflow:hidden;text-overflow:ellipsis}
.tbtns{display:flex;align-items:center;gap:2px;flex-wrap:wrap}
.tbtns button{font-size:12px;padding:4px 7px}
#terminal-body{position:relative;flex:1;min-height:0;min-width:0;display:flex;background:var(--bg)}
#xterm{flex:1;min-height:0;min-width:0;position:relative;padding:0;overflow:hidden;background:var(--bg)}
#xterm .xterm{height:100%;padding:9px 9px 6px 12px}
#xterm .xterm-viewport{scrollbar-width:thin;scrollbar-color:#555960 var(--bg)}
#xterm .xterm-viewport::-webkit-scrollbar{width:11px}
#xterm .xterm-viewport::-webkit-scrollbar-thumb{background:#555960;border:2px solid var(--bg);border-radius:6px}
#zoom{position:absolute;right:19px;bottom:9px;display:grid;grid-template-columns:26px;grid-template-rows:26px 26px;border:1px solid #45494f;border-radius:4px;overflow:hidden;background:transparent;z-index:6}
#zoom button{width:26px;height:26px;min-height:0;padding:0;border:0;border-radius:0;line-height:1;color:var(--dim);font-size:17px;background:transparent}
#zoom button+button{border-top:1px solid #45494f}
#zoom button:hover{background:#ffffff0b;color:var(--text)}
#tail{position:absolute;bottom:9px;right:53px;background:var(--card);border:1px solid var(--hover);z-index:5}
#terminal-draft{position:absolute;left:12px;right:52px;bottom:9px;z-index:6;display:grid;gap:6px;padding:8px;background:var(--card);border:1px solid var(--hover);border-radius:var(--r)}
#terminal-draft[hidden]{display:none}
#terminal-draft textarea{box-sizing:border-box;width:100%;min-height:64px;max-height:150px;resize:vertical;font-family:Consolas,monospace}
#term-menu{position:fixed;min-width:186px;padding:4px;background:#1d2024;border:1px solid var(--hover);border-radius:var(--r);z-index:20}
#term-menu button{display:flex;width:100%;justify-content:space-between;text-align:left}
#term-menu kbd{font:10px "Cascadia Mono",Consolas,monospace;color:var(--dim)}
#term-menu hr{border:0;border-top:1px solid var(--line);margin:4px}
#side{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--card);border:1px solid var(--line);border-radius:var(--r);overflow:hidden}
#git-header{display:flex;align-items:center;justify-content:space-between;gap:5px;padding:0 7px;border-bottom:1px solid var(--line);flex:none;min-width:0}
#tabs{display:flex;gap:2px;padding:5px 0 0;min-width:0;flex:0 1 auto}
#git-meta{margin-left:auto;display:flex;align-items:center;justify-content:flex-end;gap:4px;min-width:0;flex:none}
#tabs button{border-radius:0;border-bottom:2px solid transparent;padding:7px 6px;min-height:31px;color:var(--dim);font-size:12px}
#tabs button[aria-selected=true]{color:var(--text);border-bottom-color:var(--accent);font-weight:600}
#tabs button:hover{border-top-color:transparent;border-left-color:transparent;border-right-color:transparent}
#tabs .tab-count{font-size:11px;font-variant-numeric:tabular-nums;color:var(--dim)}
.pane{flex:1;min-height:0;min-width:0;display:flex;flex-direction:column;gap:9px;padding:12px}
#stats-pane,#find-pane,#usage-pane{background:var(--card);border:1px solid var(--line);border-radius:var(--r);overflow:hidden}
#usage-pane{grid-area:usage;gap:8px}
.usage-switch{display:flex;gap:2px;padding:2px;background:var(--inset);border:1px solid var(--line);border-radius:var(--r);flex:none}
.usage-switch button{flex:1;padding:3px 5px;min-height:27px;font-size:12px;color:var(--dim)}
.usage-switch button[aria-pressed=true]{background:#2b3330;border-color:#45574d;color:var(--text)}
#usage-figure{display:flex;flex-direction:column;gap:9px;min-height:0;margin:0;overflow:auto;scrollbar-width:thin}
#usage-pie{width:clamp(90px,12vh,136px);aspect-ratio:1;flex:none;margin:2px auto 0;border-radius:50%;background:var(--pie,var(--line));box-shadow:inset 0 0 0 1px #ffffff19}
#usage-caption{text-align:center;color:var(--dim);font-size:12px}
#usage-legend{display:grid;gap:4px;list-style:none;margin:0;padding:0}
#usage-legend li{display:grid;grid-template-columns:8px minmax(0,1fr) auto;align-items:center;gap:6px;font-size:13px}
#usage-legend i{width:8px;height:8px;border-radius:50%;background:var(--slice)}
#usage-legend span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#usage-legend b{color:var(--dim);font-variant-numeric:tabular-nums;font-weight:500}
#git-empty{padding:12px;color:var(--dim)}
.git-actions{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:start}
#git-help-open{border-color:#485560;background:#252e38;color:#dbe7f4}
#git-help-open:hover{background:#364456;border-color:#6a819a}
#git-pane,#history-pane{overflow:hidden}
#git-pane .section{flex:1;min-height:0}
#git-pane .tools{flex:none}
.pane-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.pane-head .label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#changes,#commits{flex:1;min-height:0;overflow:auto}
#git-pane .section{min-height:0}
.section{display:flex;flex-direction:column;gap:7px;min-width:0}
.section+.section{padding-top:12px;border-top:1px solid var(--line)}
.row{display:flex;align-items:center;gap:7px;padding:5px 2px;border-bottom:1px solid #292c30;font-size:12px;min-height:29px}
.row:hover{background:#1e2125}
.row .grow{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row .grow[data-a],#hits .row{cursor:pointer}
.row button.grow{display:block;text-align:left;min-height:24px;padding:2px 0;color:inherit}
.row code{font:11px "Cascadia Mono",Consolas,monospace;color:var(--dim)}
.row.A{color:var(--good)}.row.M{color:var(--warn)}.row.D,.row.C{color:var(--bad)}.row.R{color:#9db8d0}
.row .mini{min-height:24px;padding:2px 6px;border:1px solid transparent}
.row .mini:hover{border-color:var(--line)}
.tools{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.tools button{border:1px solid var(--line)}
#msg{width:100%}
#branches{width:86px;max-width:105px;min-width:55px;padding:4px 5px;font-size:11px;border:1px solid var(--line);background:var(--inset)}
#web{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:0;padding:4px 5px;border-radius:var(--r);font-size:11px;color:var(--dim)}
#web:hover{background:#ffffff09;color:var(--text)}
#web svg{width:15px;height:15px}
#repo{max-width:55px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media(max-width:1450px){#repo{display:none}}
.pill{font-size:11px;color:var(--dim);white-space:nowrap}
#q,#cat{width:100%}
#hits{flex:1;min-height:72px}
#hits .row{padding:7px 4px}
#hits .sel{background:#29342e}
#hits .pill{max-width:95px;overflow:hidden;text-overflow:ellipsis}
#edit{padding-top:9px;border-top:1px solid var(--line);line-height:1.8;overflow:auto;max-height:40%;flex:none}
#edit:empty{display:none}
#edit textarea{display:block;width:100%;resize:vertical;margin:6px 0;line-height:1.4}
#edit button{margin:2px 2px 2px 0;border:1px solid var(--line)}
.stats-scroll{display:flex;flex-direction:column;gap:9px;flex:1;overflow:hidden}
.stats-scroll>.section{flex:1;min-height:0;gap:4px}
#files{flex:1;overflow:auto;overflow-x:hidden;scrollbar-gutter:stable;padding:0 3px 1px}
.largest-file{display:grid;grid-template-columns:minmax(0,1fr) auto;row-gap:4px;column-gap:9px;align-items:center;width:100%;min-height:36px;padding:5px;text-align:left;border:0;border-bottom:1px solid var(--line);border-radius:0}
.largest-file:hover,.largest-file:focus-visible{background:#212529}
.largest-file strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px}
.largest-file .file-size{color:var(--dim);font-size:11px;font-variant-numeric:tabular-nums}
.largest-file .file-track{grid-column:1/-1;height:4px;overflow:hidden;background:var(--line);border-radius:3px}
.largest-file .file-track i{display:block;height:100%;background:#82a8c6;border-radius:inherit}
#stats-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;flex:none}
#stats-cards .card{border:1px solid var(--line);padding:8px;border-radius:var(--r);min-width:0;background:var(--inset)}
#stats-cards .card.go{cursor:pointer}
#stats-cards .card.go:hover{border-color:var(--hover)}
#stats-cards .ico{display:none}
#stats-cards .big{font-size:15px;font-weight:600;margin:4px 0}
#stats-cards .note{color:var(--dim);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#tokencard{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px}
#tokencard b{font-size:15px}
#codecard{grid-column:1/-1;display:grid;grid-template-columns:auto minmax(0,1fr);gap:12px;align-items:center}
#codecard .huge{font-size:20px;font-weight:600;margin:3px 0 0;font-variant-numeric:tabular-nums}
.stack{display:flex;height:5px;overflow:hidden;background:var(--line);margin:0 0 5px;border-radius:4px}
.legend{display:flex;flex-wrap:wrap;gap:3px 8px;font-size:10px;color:var(--dim)}
.legend i{display:inline-block;width:7px;height:7px;margin-right:4px}
.file-link{color:inherit;text-align:left;justify-content:flex-start;min-height:0;padding:1px 0;border:0;border-radius:0}
.file-link:hover{color:var(--accent);background:transparent;text-decoration:underline}
#actions{display:flex;align-items:stretch;gap:8px;background:var(--bg);min-width:0;padding:0 9px 9px;overflow:auto;scrollbar-width:thin}
.group{--group:#8ebd9a;--group-tint:#192820;--group-border:#344a3b;display:flex;flex-direction:column;gap:4px;flex:1 0 auto;padding:7px 9px 6px;border:1px solid var(--group-border);background:var(--group-tint);border-radius:var(--r)}
.group.g1{--group:#98b8dc;--group-tint:#1d2633;--group-border:#35465d}
.group.g2{--group:#cfb37f;--group-tint:#2b271e;--group-border:#514632}
.group>.label{font-size:11px;color:var(--group);font-weight:600;margin:0 3px;text-transform:uppercase;text-align:center;letter-spacing:.5px}
.group>div:last-child{display:flex;align-items:center;gap:3px}
.actions b{font-size:12px;font-weight:500}
.actions button{flex:1;padding:5px 8px;gap:6px;border-color:transparent}
.actions button:hover{background:#ffffff0b;border-color:var(--group-border)}
.actions svg{color:var(--group);width:15px;height:15px}
dialog{margin:auto;width:min(90vw,900px);max-height:85vh;overflow:auto;background:var(--card);color:var(--text);border:1px solid var(--hover);border-radius:var(--r);padding:16px}
dialog::backdrop{background:#0009}
#ask{width:min(450px,90vw)}
dialog pre{font:12px/1.6 "Cascadia Mono",Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
#dlg,#tool-dlg,#git-help{width:min(96vw,1380px);height:min(86vh,900px);max-height:86vh;padding:0;overflow:hidden}
#git-help{width:min(92vw,740px);height:auto;max-height:85vh}
.dialog-shell{display:flex;flex-direction:column;height:100%;min-height:0}
.dialog-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-bottom:1px solid var(--line);flex:none;background:var(--card)}
.dialog-head .label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dialog-head form{margin:0}
.dialog-close{width:28px;height:28px;min-height:28px;padding:0;border:1px solid #654042;color:#ff878d;background:#352428;font-size:19px;line-height:1}
.dialog-close:hover{background:#662c33;border-color:#a24851;color:#fff1f2}
#ask .dialog-close{float:right;margin:0 0 5px 10px}
.dialog-body{flex:1;min-height:0;overflow:auto;padding:12px 14px;scrollbar-width:auto;scrollbar-color:#535960 #15171a}
.dialog-body::-webkit-scrollbar{width:16px;height:16px}
.dialog-body::-webkit-scrollbar-thumb{background:#535960;border:3px solid #15171a;border-radius:6px}
.dialog-body::-webkit-scrollbar-track{background:#15171a}
#diff-body{padding:0;background:#111316}
.diff-file{border-bottom:1px solid #383b40;min-width:max-content}
.diff-filehead{display:flex;align-items:center;gap:10px;position:sticky;top:0;left:0;background:#202328;color:var(--text);padding:7px 12px;border-bottom:1px solid #373a40;font:12px "Cascadia Mono",Consolas,monospace;z-index:1}
.diff-table{width:max-content;min-width:100%;border-collapse:collapse;font:12px/1.6 "Cascadia Mono",Consolas,monospace;color:var(--text)}
.diff-table td{padding:0;vertical-align:top;white-space:pre}
.diff-table .ln{width:52px;min-width:52px;text-align:right;padding:0 10px;color:#80868f;background:#171a1e;border-right:1px solid #2c3035;user-select:none}
.diff-table .ln button{font:inherit;color:inherit;padding:0;border:0;min-height:0;display:inline;line-height:1.6}
.diff-table .ln button:hover{color:#fff;text-decoration:underline;background:none}
.diff-table .sign{width:23px;text-align:center;user-select:none}
.diff-table .code{padding:0 14px 0 3px;white-space:pre;tab-size:4;user-select:text}
.diff-table tr.add{background:#193126;color:#b7dfc4}.diff-table tr.add .ln{background:#203c2e;color:#91bc9f}
.diff-table tr.del{background:#382125;color:#ecb4b6}.diff-table tr.del .ln{background:#43282c;color:#c5989a}
.diff-table tr.hunk{background:#24313f;color:#a5c6ed}
.diff-table .meta{color:#969ba3;padding:4px 12px;white-space:pre-wrap}
.diff-table .hunk .meta{color:#a5c6ed}
.diff-meta{padding:10px 12px;color:var(--dim);margin:0}
.help-list{display:flex;flex-direction:column;gap:0;max-height:70vh;overflow:auto}
.help-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center;border-bottom:1px solid var(--line);padding:8px 0}
.help-row code{display:block;color:#b9d3c0;font:12px "Cascadia Mono",Consolas,monospace;overflow-wrap:anywhere}
.help-row small{color:var(--dim);display:block;margin-top:3px}
.help-row .tools{flex-wrap:nowrap}
.tool-options{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;padding:12px 14px;border-bottom:1px solid var(--line)}
.tool-options label{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.tool-options input,.tool-row input{accent-color:#84a88e}
.tool-options .spacer,.tool-footer .spacer{flex:1}
.tool-row{display:grid;grid-template-columns:22px minmax(0,1fr) auto auto;gap:8px;align-items:center;border-bottom:1px solid var(--line);padding:7px 0}
.tool-row .file-link{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
.tool-detail{grid-column:2/-1;color:var(--dim);font:11px/1.6 "Cascadia Mono",Consolas,monospace;overflow-wrap:anywhere}
.tool-detail .old{color:var(--bad)}.tool-detail .new{color:var(--good)}
.tool-warning{color:var(--warn);font-size:12px;border-bottom:1px solid var(--line);padding:6px 0}
.tool-footer{display:flex;align-items:center;gap:8px;border-top:1px solid var(--line);padding:10px 14px;flex:none}
.tool-footer .mini,.help-row .mini,.tool-row .mini{border:1px solid var(--line)}
.project-tools,.map-actions{display:flex;align-items:center;gap:6px}
.project-tools{flex-wrap:wrap;justify-content:flex-end}
#map-dialog{width:min(840px,calc(100% - 24px));height:min(650px,85dvh)}
.map-actions .mini,#map-open{border:1px solid var(--line)}
.map-summary{display:grid;gap:7px;padding:12px 14px;border-bottom:1px solid var(--line)}
#map-count{margin:0}
#map-coverage{width:100%;height:7px;accent-color:var(--good)}
#map-search{flex:1;min-width:140px}
.map-table{width:100%;border-collapse:collapse;text-align:left}
.map-table th,.map-table td{padding:7px 8px;vertical-align:top;border-bottom:1px solid var(--line)}
.map-table th{position:sticky;top:0;background:var(--card)}
.map-table code{overflow-wrap:anywhere}
.map-table td:nth-child(2){white-space:nowrap}
.map-found{color:var(--good)}
.map-missing{color:var(--warn)}

#toast{position:fixed;left:50%;bottom:52px;transform:translateX(-50%);background:#25292e;border:1px solid var(--hover);color:var(--text);padding:8px 12px;border-radius:var(--r);font-size:12px;opacity:0;pointer-events:none;z-index:30;transition:opacity .15s}
#toast.show{opacity:1}
@media(max-width:1050px){#work{grid-template-columns:minmax(185px,.6fr) minmax(110px,.45fr) minmax(250px,1fr);grid-template-rows:325px 275px 330px;grid-template-areas:"stats stats find" "usage term term" "git git git"}#header{gap:9px}#top{gap:6px}}
@media(max-width:700px){body{overflow:auto}#stage{height:auto;min-height:100%;grid-template-rows:auto auto auto}#work{grid-template-columns:minmax(0,1fr);grid-template-rows:330px 330px 240px 300px 350px;grid-template-areas:"stats" "find" "usage" "term" "git";overflow:visible}#branch-indicator,.header-divider{display:none}#header{flex-wrap:wrap}#top{order:3;flex:1 0 100%}#connection{margin-left:auto}#actions{overflow:auto}}
@media(max-height:650px) and (min-width:701px){#stage{min-height:660px}body{overflow:auto}}
${ZIP_CSS}
</style>
<link rel="stylesheet" href="/term/xterm.css"><script src="/term/xterm.js"></script><script src="/term/fit.js"></script>
<style>
#dependency-open {
  color: #c5e8cd;
  border-color: #456952;
  background: #23372b;
}
#dependency-open:hover { background: #324e3d; }

#dependency-dialog {
  width: min(96vw, 1480px);
  height: min(91vh, 960px);
  max-height: 91vh;
  padding: 0;
  background: #111916;
  border-color: #395043;
  overflow: hidden;
}
.dependency-shell { height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr); }
.dependency-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 15px;
  border-bottom: 1px solid #314638;
}
.dependency-header > div { flex: 1; min-width: 0; }
.dependency-header h2 { margin: 0; font-size: 17px; color: #e4f3e8; }
.dependency-header p { margin: 3px 0 0; color: #a9c0b1; font-size: 12px; }
#dependency-refresh { border-color: #41584b; }
.dependency-body { min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(260px, 29%); }
.dependency-visual { display: grid; grid-template-rows: minmax(0, 1fr) auto; min-height: 0; min-width: 0; }
#dependency-stage { position: relative; overflow: hidden; background: #071714; }
#dependency-canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: grab; }
#dependency-canvas.dragging { cursor: grabbing; }
#dependency-controls { position: absolute; right: 12px; top: 12px; display: flex; border: 1px solid #426252; border-radius: 6px; background: #10231eea; }
#dependency-controls button { min-width: 27px; min-height: 28px; color: #d3e8da; }
#dependency-hover, #dependency-status {
  position: absolute;
  left: 12px;
  bottom: 12px;
  font-size: 12px;
  padding: 7px 10px;
  max-width: calc(100% - 24px);
  overflow-wrap: anywhere;
  color: #e4f3e8;
  background: #132822f5;
  border: 1px solid #436450;
  border-radius: 6px;
  pointer-events: none;
}
.dependency-key { display: flex; flex-wrap: wrap; gap: 7px 15px; padding: 8px 12px; color: #bed2c5; border-top: 1px solid #314638; }
.dependency-key span { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; white-space: nowrap; }
.dependency-key span::before { content: ''; display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #97aeb7; }
.dependency-key [data-tier="key"]::before { background: #f6cf79; }
.dependency-key [data-tier="linked"]::before { background: #7fdbac; }
.dependency-key [data-line]::before { height: 2px; width: 15px; border-radius: 0; }
.dependency-key [data-line="out"]::before { background: #63d6d4; }
.dependency-key [data-line="in"]::before { background: #ffaf87; }
.dependency-inspector {
  min-height: 0;
  min-width: 0;
  overflow: auto;
  padding: 12px;
  border-left: 1px solid #314638;
  scrollbar-width: thin;
}
.dependency-filters { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; }
.dependency-filters input, .dependency-filters select { background: #0e1c17; border-color: #395043; color: #e0eee5; }
#dependency-files { display: grid; align-content: start; max-height: 156px; overflow: auto; scrollbar-width: thin; margin: 8px 0 12px; }
#dependency-files button, .dependency-links button { justify-content: space-between; text-align: left; min-width: 0; width: 100%; padding: 4px 6px; }
#dependency-files button[aria-pressed="true"], .dependency-links button:hover { background: #263d30; border-color: #486553; }
#dependency-files button strong, .dependency-links button strong { overflow: hidden; text-overflow: ellipsis; min-width: 0; font-size: 12px; }
#dependency-files button span, .dependency-links button span { color: #afc6b8; font-size: 11px; flex: none; }
#dependency-detail h3 { margin: 0; color: #f4ead0; font-size: 15px; overflow-wrap: anywhere; }
.dependency-path { margin: 4px 0 8px; font: 11px Consolas, monospace; color: #acbcb3; overflow-wrap: anywhere; }
.dependency-score { color: #f6cf79; margin: 8px 0; }
.dependency-metrics { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; margin: 8px 0; }
.dependency-metrics div { padding: 5px 6px; background: #17261e; border: 1px solid #314638; border-radius: 4px; }
.dependency-metrics dt { color: #aac1b2; font-size: 11px; }
.dependency-metrics dd { margin: 2px 0 0; color: #e2f1e7; font-weight: 600; }
.dependency-inspector details { margin: 7px 0; color: #bed2c5; border-top: 1px solid #314638; }
.dependency-inspector summary { padding: 7px 0 2px; cursor: pointer; font-weight: 600; }
.dependency-inspector details p { margin: 5px 0; color: #adc4b5; line-height: 1.5; overflow-wrap: anywhere; }
.dependency-links { display: grid; max-height: 165px; overflow: auto; scrollbar-width: thin; }
.dependency-links button span { max-width: 42%; overflow: hidden; text-overflow: ellipsis; }
.dependency-chain { display: grid; gap: 3px; margin: 5px 0; padding-left: 22px; }
.dependency-chain button { justify-content: start; padding: 2px 5px; white-space: normal; overflow-wrap: anywhere; }
.dependency-chain button[aria-current] { color: #f6cf79; }

@media (max-width: 760px) {
  #dependency-dialog { height: 93dvh; max-height: 93dvh; }
  .dependency-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(220px, 1fr) minmax(120px, .8fr); }
  .dependency-inspector { border-left: 0; border-top: 1px solid #314638; }
  .dependency-key { gap: 5px 8px; padding: 5px; }
}
</style>
</head>
<body>
<div id="stage">
  <header id="header">
    <div class="brand">hexplan <small>/ dev</small></div>
    <span id="project" hidden></span><span class="header-divider"></span>
    <div id="top" aria-label="Proje durumu"></div>
    <span id="connection" class="muted" role="status">Bağlanıyor…</span>
  </header>
  <main id="work">
    <section class="pane" id="stats-pane" aria-label="Proje">
      <div class="pane-head"><div class="label">Proje</div><div class="project-tools"><button type="button" class="mini" id="map-open" aria-haspopup="dialog">Harita</button><button type="button" class="mini" id="dependency-open" aria-haspopup="dialog">Bağımlılık ağacı</button></div></div>
      <div class="stats-scroll"><div id="stats-cards"></div><div class="section"><div class="label" id="files-title">En büyük dosyalar</div><div id="files" aria-labelledby="files-title"></div></div></div>
    </section>
    <section class="pane" id="find-pane" aria-label="Oyun metinleri">
      <div class="label" id="findlabel">Oyun metinleri</div><input id="q" aria-label="Oyun metinlerinde ara" placeholder="Metin, kategori, dosya…" autocomplete="off"><select id="cat" aria-label="Kategori"></select><div id="hits"></div><div id="edit"></div>
    </section>
    <section class="pane" id="usage-pane" aria-label="Proje dağılımı">
      <div class="usage-switch" id="usage-switch" role="group" aria-label="Pasta grafiği türü">
        <button type="button" data-usage="folders" aria-pressed="false">Klasörler</button>
        <button type="button" data-usage="languages" aria-pressed="true">Diller</button>
      </div>
      <figure id="usage-figure" aria-labelledby="usage-caption">
        <div id="usage-pie" aria-hidden="true" hidden></div>
        <figcaption id="usage-caption">Dağılım yükleniyor…</figcaption>
        <ul id="usage-legend"></ul>
      </figure>
    </section>
    <section class="a-term" aria-label="Terminal">
      <div id="jobhead">
        <div id="joblabel" class="label"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="m4 6 6 6-6 6m9 0h7"/></svg><span id="joblabel-text">Terminal</span></div>
        <div class="tbtns">
          <button id="wipe" title="Gönderilmemiş terminal girdisini sil (Ctrl+Shift+L)">Temizle</button>
          <button id="restart" title="Kabuk oturumunu yeniden başlat">Yeniden başlat</button>
          <button id="demo" title="Zararsız örnek çıktı">Örnek</button>
          <button id="stop" class="danger" hidden>Durdur</button>
        </div>
      </div>
      <div id="terminal-body">
        <div id="xterm"></div>
        <form id="terminal-draft" hidden>
          <label for="draft-input">Gönderilmemiş terminal girdisi</label>
          <textarea id="draft-input" rows="4" spellcheck="false"></textarea>
          <div><button class="mini main" id="draft-send" type="submit">Terminale gönder</button></div>
        </form>
        <button id="tail" class="mini" hidden>↓ En sona git</button>
        <div id="zoom" aria-label="Terminal yazı boyutu">
          <button id="font-larger" aria-label="Terminal yazısını büyüt" title="Terminal yazısını büyüt">+</button>
          <button id="font-smaller" aria-label="Terminal yazısını küçült" title="Terminal yazısını küçült">−</button>
        </div>
      </div>
    </section>
    <aside id="side" aria-label="Git">
      <div id="git-header">
        <nav id="tabs" role="tablist" aria-label="Git sekmeleri">
          <button id="tab-git" data-tab="git" role="tab" aria-controls="git-pane" aria-selected="true">Git <span class="tab-count" id="git-count"></span></button>
          <button id="tab-history" data-tab="history" role="tab" aria-controls="history-pane" aria-selected="false">Geçmiş</button>
        </nav>
        <div id="git-meta">
          <select id="branches" title="Dal değiştir" aria-label="Git dalı"></select>
          <a id="web" target="_blank" rel="noopener noreferrer" title="Depoyu aç" aria-label="Git deposunu aç"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.8" y="3.8" width="16.4" height="16.4" rx="1.5" transform="rotate(45 12 12)" fill="#e78162"/><path d="M7.5 7.5 16.5 16.5M10 10v5.5m0-5.5h5.5" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/><circle cx="10" cy="10" r="1.8" fill="#fff"/><circle cx="10" cy="16" r="1.5" fill="#fff"/><circle cx="16" cy="10" r="1.5" fill="#fff"/></svg><span id="repo"></span></a>
        </div>
      </div>
      <div id="git-empty" hidden>Git deposu bulunamadı.</div>
      <section class="pane gitcard" id="git-pane" role="tabpanel" aria-labelledby="tab-git">
        <div class="pane-head"><div class="label" id="chlabel">Değişiklik</div></div>
        <div class="scroll" id="changes"></div>
        <input id="msg" placeholder="Kayıt mesajı" autocomplete="off">
        <div class="git-actions"><div class="tools"><button class="mini main" data-a="commit">Kaydet</button><button class="mini" data-a="sync">Eşitle</button><button class="mini" data-a="amend" title="Son kayda ekle. Mesaj boşsa eskisi kalır.">Üstüne ekle</button><button class="mini danger" data-a="discardAll">Tümünü geri al</button></div><button class="mini" id="git-help-open" title="Sık kullanılan Git komutları">Git komutları</button></div>
      </section>
      <section class="pane gitcard" id="history-pane" role="tabpanel" aria-labelledby="tab-history" hidden>
        <div class="label" id="history-label">Geçmiş</div><div id="commits" aria-labelledby="history-label"></div>
      </section>
    </aside>
  </main>
  <footer class="actions" id="actions"></footer>
</div>
<div id="term-menu" role="menu" aria-label="Terminal işlemleri" hidden>
  <button data-term="copy" role="menuitem">Kopyala <kbd>Ctrl+C</kbd></button>
  <button data-term="paste" role="menuitem">Yapıştır <kbd>Ctrl+V</kbd></button>
  <button data-term="all" role="menuitem">Tümünü seç <kbd>Ctrl+Shift+A</kbd></button>
  <hr>
  <button data-term="tail" role="menuitem">En sona git</button>
  <button data-term="clear" role="menuitem">Girdiyi temizle <kbd>Ctrl+Shift+L</kbd></button>
  <button data-term="restart" role="menuitem" class="danger">Yeniden başlat</button>
</div>
<div id="toast" role="status" aria-live="polite"></div>
<dialog id="ask" aria-labelledby="asktext"><form method="dialog"><button class="dialog-close" value="no" aria-label="Kapat" title="Kapat" autofocus>×</button><pre id="asktext"></pre><div class="tools"><button class="mini danger" value="yes">Evet, onaylıyorum</button></div></form></dialog>
<dialog id="dlg" aria-labelledby="diff-title"><div class="dialog-shell"><header class="dialog-head"><div class="label" id="diff-title">Değişiklikler</div><form method="dialog"><button class="dialog-close" aria-label="Kapat" title="Kapat">×</button></form></header><div id="diff-body" class="dialog-body" hidden></div><div id="plain-body" class="dialog-body"><pre id="out"></pre></div></div></dialog>
<dialog id="git-help" aria-labelledby="git-help-title"><div class="dialog-shell"><header class="dialog-head"><div class="label" id="git-help-title">Git komutları</div><form method="dialog"><button class="dialog-close" aria-label="Kapat" title="Kapat">×</button></form></header><div class="dialog-body help-list" id="git-command-list"></div></div></dialog>
<dialog id="tool-dlg" aria-labelledby="tool-title"><div class="dialog-shell"><header class="dialog-head"><div class="label" id="tool-title">Araç önizleme</div><form method="dialog"><button class="dialog-close" aria-label="Kapat" title="Kapat">×</button></form></header>
 <div class="tool-options" id="tool-options"><label><input type="checkbox" id="scope-src" checked>Src</label><label id="scope-index-label"><input type="checkbox" id="scope-index" checked>index.html</label><label><input type="checkbox" id="scope-dev">dev</label><span class="spacer"></span><label id="option-all-label"><input type="checkbox" id="option-all">Korumalı yorumları da sil</label><label id="option-compact-label"><input type="checkbox" id="option-compact">Boş satırları sıkıştır</label><label id="option-alias-label" hidden><input type="checkbox" id="option-alias" checked>Eski dosya adlarını eşleştir</label><label id="option-normalize-label" hidden><input type="checkbox" id="option-normalize">Geçerli .ts uzantılarını da kaldır</label><button class="mini main" id="tool-scan">Tara</button></div>
 <div class="dialog-body" id="tool-results"></div><footer class="tool-footer"><label><input type="checkbox" id="tool-all" disabled>Tümünü seç</label><span class="spacer"></span><span id="tool-summary" class="muted"></span><button class="mini main" id="tool-apply" disabled>Seçilileri uygula</button></footer>
</div></dialog>
${ZIP_DIALOG}
<dialog id="map-dialog" aria-labelledby="map-title"><div class="dialog-shell">
  <header class="dialog-head"><div class="label" id="map-title">Kaynak haritası</div><div class="map-actions"><button type="button" class="mini" id="map-refresh">Yenile</button><form method="dialog"><button class="dialog-close" aria-label="Kapat">×</button></form></div></header>
  <div class="map-summary" id="map-summary" hidden>
    <p id="map-count"></p><progress id="map-coverage" aria-label="Kılavuz kapsamı"></progress>
  </div>
  <div class="tool-options">
    <input type="search" id="map-search" aria-label="Dosya veya sembol ara" placeholder="Dosya veya sembol ara…" autocomplete="off" autofocus>
    <label><input type="checkbox" id="map-missing-only">Yalnızca eksik dosyalar</label>
  </div>
  <div class="dialog-body">
    <p id="map-status" role="status"></p>
    <table class="map-table" id="map-table" hidden><thead><tr><th scope="col">Dosya</th><th scope="col">Kılavuz</th><th scope="col">Semboller</th></tr></thead><tbody id="map-files"></tbody></table>
  </div>
</div></dialog>
<dialog id="dependency-dialog" aria-labelledby="dependency-title">
  <div class="dependency-shell">
    <header class="dependency-header">
      <div><h2 id="dependency-title">Bağımlılık ağacı</h2><p id="dependency-count" aria-live="polite"></p></div>
      <button type="button" class="mini" id="dependency-refresh">Yenile</button>
      <form method="dialog"><button class="dialog-close" aria-label="Kapat" title="Kapat">×</button></form>
    </header>
    <div class="dependency-body">
      <section class="dependency-visual" aria-label="Bağımlılık grafiği">
        <div id="dependency-stage">
          <canvas id="dependency-canvas" aria-label="Dosya gruplarının dalları ve ortak bileşenlerin kökleri">Dosyaları arama alanından inceleyebilirsin.</canvas>
          <div id="dependency-hover" hidden></div>
          <div id="dependency-controls">
            <button type="button" class="mini" id="dependency-zoom-out" aria-label="Ağacı küçült" title="Küçült">−</button>
            <button type="button" class="mini" id="dependency-fit" aria-label="Ağacı sığdır" title="Sığdır">Sığdır</button>
            <button type="button" class="mini" id="dependency-zoom-in" aria-label="Ağacı büyüt" title="Büyüt">+</button>
          </div>
          <div id="dependency-status" role="status" hidden></div>
        </div>
        <div class="dependency-key" aria-label="Grafik göstergeleri">
          <span data-tier="key">Anahtar</span><span data-tier="linked">Bağlayıcı</span><span data-tier="tip">Uç</span>
          <span data-line="out">Kullandığı</span><span data-line="in">Kullanan</span>
        </div>
      </section>
      <aside class="dependency-inspector" aria-label="Dosya inceleme">
        <div class="dependency-filters"><input id="dependency-search" placeholder="Dosya veya grup ara…" aria-label="Dosya veya grup ara" autocomplete="off"><select id="dependency-zones" aria-label="Ağaç bölgesi"><option value="">Tümü</option><option value="root">Kökler</option><option value="branch">Dallar</option></select></div>
        <div id="dependency-files" aria-label="Eşleşen dosyalar"></div>
        <div id="dependency-detail"></div>
        <details class="dependency-method"><summary>Önem puanı nasıl hesaplanır?</summary><p>Kullanan dosyalar %50, kullanılan dosyalar %22, dolu kaynak satırları %18 ve kullanan grupların çeşitliliği %10. Yalnızca tür bağlantıları daha az ağırlık taşır.</p><p>Dallar dosyaları gruplar. Kökler yerel çekirdeği, proje verisini ve farklı grupların ortak anahtar dosyalarını gösterir. Renkli çizgiler seçilen dosyanın bağlantılarını işaretler.</p><p>Blood bağları ortak paket simgelerinden çıkarılır. Çalışma sırasında üretilen dosya yolları ve harici paketlerin kendi iç bağlantıları ağaçta gösterilmez.</p></details>
      </aside>
    </div>
  </div>
</dialog>
<script>
var TOKEN='__TOKEN__';
var WINDOWS_PTY='__WINDOWS_PTY__';
var GROUPS=[['Çalıştır',[['sunucu','Önizle','Sunucuyu başlat'],['tarayici','Tarayıcı','Oyunu tarayıcıda aç'],['gelistir','Geliştir','Tauri penceresinde canlı geliştirme'],['oyna','Oyna','Uygulamayı derle ve aç']]],['Derle',[['build','Web derle','Web sürümünü dist klasörüne derle'],['cekirdek','Çekirdek','Blood denetimi ve DLL derlemesi'],['exe','Uygulama','Windows uygulamasını derle'],['kurulum','Kur','Derle ve bilgisayara kur']]],['Kod',[['yorum','Yorum','Yorumları temizle'],['duzelt','İçe aktarma','İçe aktarma yollarını düzelt'],['zip','Arşiv','Dosya seçerek proje arşivi oluştur']]]];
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
var ASK={amend:'Son kayıt uzak depoya gönderilmiş. Üstüne ekledikten sonra eşitlemek uzak depodaki kaydı değiştirir. Devam?',discardAll:'Kaydedilmemiş tüm değişiklikler kaldırılıp son kayda dönülecek. Yedeği saklanır. Devam?',discardFile:'Bu dosyadaki değişiklik geri alınsın mı? Yedeği saklanır.',goto:'Proje bu kayıttaki sürüme getirilecek. Geçmiş korunur. Devam?'};
var lastGit='',lastHistory='';
function btn(a,label,attr){return '<button class="mini" data-a="'+a+'" '+(attr||'')+'>'+label+'</button>';}
function renderGit(g){
$('git-count').textContent=g&&g.files.length?g.files.length:'';
$('git-empty').hidden=!!g;$('git-header').hidden=!g;
if(!g){lastGit='';lastHistory='';$('git-pane').hidden=true;$('history-pane').hidden=true;return;}
chooseTab(activeTab);
var key=JSON.stringify(g);if(key===lastGit)return;lastGit=key;
$('chlabel').textContent='Değişiklik · '+g.files.length+' dosya'+(g.unpushed?' · ↑'+g.unpushed:'')+(g.behind?' · ↓'+g.behind:'');
$('history-label').textContent='Geçmiş · '+num(g.commits.length)+' kayıt';
var names={A:'yeni',M:'değişti',D:'silindi',R:'taşındı',C:'çakışma'};
$('changes').innerHTML=g.files.map(function(f){var p=esc(f.path);return '<div class="row '+f.kind+'"><b style="width:52px">'+names[f.kind]+'</b><button class="grow" data-a="diff" data-file="'+p+'" title="'+p+'">'+p+'</button>'+(f.add?'<span class="ok">+'+f.add+'</span><span class="bad">−'+f.del+'</span>':'')+(f.kind==='D'?'':'<button class="mini" data-open-file="'+p+'" title="VS Code’da aç">↗</button>')+btn('discardFile','↶','data-file="'+p+'" title="Geri al"')+'</div>';}).join('')||'<div class="muted">Değişiklik yok</div>';
var historyKey=JSON.stringify(g.commits);
if(historyKey!==lastHistory){
  lastHistory=historyKey;
  var history=$('commits'),historyScroll=history.scrollTop;
  history.innerHTML=g.commits.map(function(c){var h='data-hash="'+c.hash+'"';return '<div class="row"><code class="muted">'+c.hash.slice(0,7)+'</code><button class="grow" data-a="diff" '+h+' title="'+esc(c.message+' · '+c.author)+'">'+(c.pushed?'':'↑ ')+esc(c.message)+'</button><span class="muted" data-t="'+c.time+'">'+ago(c.time)+'</span>'+btn('goto','Buraya dön',h)+'</div>';}).join('')||'<div class="muted">Henüz kayıt yok</div>';
  history.scrollTop=historyScroll;
}
$('branches').innerHTML=(g.branches.includes(g.branch)?g.branches:[g.branch].concat(g.branches)).map(function(b){return '<option'+(b===g.branch?' selected':'')+'>'+esc(b)+'</option>';}).join('');
$('web').href=g.web||'';$('web').hidden=!g.web;$('repo').textContent=(g.web||'').split('/').pop();
}
function show(text){$('diff-title').textContent='İşlem çıktısı';$('diff-body').hidden=true;$('plain-body').hidden=false;$('out').textContent=text;if(!$('dlg').open)$('dlg').showModal();}
function openFile(file,line,column){
  if(!file)return;
  return post('/api/ac?dosya='+encodeURIComponent(file)+'&satir='+(Number(line)||1)+'&sutun='+(Number(column)||1))
    .then(function(r){if(!r.ok)return r.text().then(function(t){throw Error(t||'Dosya açılamadı');});})
    .catch(function(error){toast(error.message);});
}
document.addEventListener('click',function(e){var link=e.target.closest('[data-open-file]');if(link){e.preventDefault();openFile(link.dataset.openFile,link.dataset.openLine,link.dataset.openColumn);}});
function gitPath(value){
  var p=value.split('\t')[0];
  if(p.startsWith('"')&&p.endsWith('"')){try{p=JSON.parse(p);}catch{p=p.slice(1,-1);}}
  if(p==='/dev/null')return '';
  return p.replace(/^[ab]\//,'');
}
function parseUnifiedDiff(text,defaultFile){
  var groups=[],meta=[],file=null,old=0,next=0,inHunk=false;
  function group(){if(!file){file={oldPath:defaultFile||'',path:defaultFile||'',rows:[],added:0,deleted:0};groups.push(file);}return file;}
  for(var raw of text.replace(/\r\n/g,'\n').split('\n')){
    if(raw.startsWith('diff --git ')){file=null;group();inHunk=false;continue;}
    if(!inHunk&&raw.startsWith('--- ')){group().oldPath=gitPath(raw.slice(4));continue;}
    if(!inHunk&&raw.startsWith('+++ ')){group().path=gitPath(raw.slice(4));continue;}
    var h=/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if(h){old=+h[1];next=+h[2];inHunk=true;group().rows.push({kind:'hunk',code:raw});continue;}
    if(inHunk&&raw.startsWith('+')){var g=group();g.added++;g.rows.push({kind:'add',newLine:next++,oldLine:'',sign:'+',code:raw.slice(1)});continue;}
    if(inHunk&&raw.startsWith('-')){var g=group();g.deleted++;g.rows.push({kind:'del',oldLine:old++,newLine:'',sign:'−',code:raw.slice(1)});continue;}
    if(inHunk&&raw.startsWith(' ')){group().rows.push({kind:'context',oldLine:old++,newLine:next++,sign:' ',code:raw.slice(1)});continue;}
    if(!raw)continue;
    if(file)group().rows.push({kind:'meta',code:raw});else meta.push(raw);
  }
  return {groups:groups,meta:meta};
}
function showDiff(text,title,defaultFile){
  var parsed=parseUnifiedDiff(text,defaultFile),body=$('diff-body');
  $('diff-title').textContent=title||'Değişiklikler';$('plain-body').hidden=true;body.hidden=false;
  body.innerHTML=(parsed.meta.length?'<pre class="diff-meta">'+esc(parsed.meta.join('\n'))+'</pre>':'')+parsed.groups.map(function(g){
    var file=g.path||g.oldPath||defaultFile||'Dosya farkı',open=g.path?'<button class="mini file-link" data-open-file="'+esc(g.path)+'" title="VS Code’da aç">↗ Aç</button>':'';
    var head='<div class="diff-filehead"><span>'+esc(file)+'</span><span class="ok">+'+g.added+'</span><span class="bad">−'+g.deleted+'</span>'+open+'</div>';
    var rows=g.rows.map(function(r){
      if(r.kind==='hunk'||r.kind==='meta')return '<tr class="'+r.kind+'"><td colspan="4" class="meta">'+esc(r.code)+'</td></tr>';
      var newLine=r.newLine&&g.path?'<button data-open-file="'+esc(g.path)+'" data-open-line="'+r.newLine+'" title="Bu satırı VS Code’da aç">'+r.newLine+'</button>':(r.newLine||'');
      return '<tr class="'+r.kind+'"><td class="ln">'+(r.oldLine||'')+'</td><td class="ln">'+newLine+'</td><td class="sign">'+r.sign+'</td><td class="code">'+esc(r.code)+'</td></tr>';
    }).join('');
    return '<div class="diff-file">'+head+'<table class="diff-table" aria-label="'+esc(file)+'"><tbody>'+rows+'</tbody></table></div>';
  }).join('');
  if(!$('dlg').open)$('dlg').showModal();body.scrollTop=0;body.scrollLeft=0;
}
var GIT_COMMANDS=[
  ['git status --short','Değişen ve yeni dosyaları listele.'],
  ['git diff','Hazırlanmamış değişiklikleri göster.'],
  ['git diff --staged','Commit için hazırlanmış değişiklikleri göster.'],
  ['git log --oneline','Kayıt geçmişini listele.'],
  ['git branch','Yerel dalları göster.'],
  ['git switch DAL_ADI','DAL_ADI yerine geçilecek dalı yaz.'],
  ['git add "DOSYA_YOLU"','Belirli bir dosyayı kayıt için hazırla.'],
  ['git commit -m "mesaj"','Hazırlanan dosyaları Git geçmişine kaydet.'],
  ['git pull --rebase','Uzak değişiklikleri al ve yerel kayıtları onların üstüne taşı.'],
  ['git push','Yerel kayıtları uzak depoya gönder.'],
  ['git stash list','Panelin geri alma yedekleri dahil tüm stash kayıtlarını göster.'],
  ['git stash show -p "stash@{0}"','Son yedeğin içeriğini incele; 0 yerine ilgili sıra numarası kullanılabilir.'],
  ['git stash apply "stash@{0}"','Yedeği uygula fakat stash kaydını koru.']
];
function copyText(text){
  if(navigator.clipboard&&navigator.clipboard.writeText)return navigator.clipboard.writeText(text).then(function(){toast('Kopyalandı');}).catch(function(){toast('Pano izni yok; metni seçip Ctrl+C kullan.');});
  toast('Pano izni yok; metni seçip Ctrl+C kullan.');
}
$('git-command-list').innerHTML=GIT_COMMANDS.map(function(c,i){return '<div class="help-row"><div><code>'+esc(c[0])+'</code><small>'+esc(c[1])+'</small></div><div class="tools"><button class="mini" data-git-copy="'+i+'">Kopyala</button><button class="mini" data-git-insert="'+i+'" title="Komutu çalıştırmadan terminale yaz">Terminale ekle</button></div></div>';}).join('');
$('git-help-open').onclick=function(){$('git-help').showModal();};
$('git-command-list').addEventListener('click',function(e){
  var b=e.target.closest('[data-git-copy],[data-git-insert]');if(!b)return;
  if(b.dataset.gitCopy!==undefined)copyText(GIT_COMMANDS[Number(b.dataset.gitCopy)][0]);
  else if(typeof xt!=='undefined'&&ready&&terminalState.status==='running'){$('git-help').close();xt.focus();xt.paste(GIT_COMMANDS[Number(b.dataset.gitInsert)][0]);}
  else toast('Terminal henüz hazır değil.');
});
var toolKind='',toolPlan=null,toolSelected=new Set(),toolRevision=0,toolWorking=false,toolApplying=false;
function toolRequest(body){return post('/api/arac-plan',JSON.stringify(body)).then(function(r){if(!r.ok)return r.text().then(function(t){throw Error(t||'Araç işlemi başarısız');});return r.json();});}
function toolOptions(){
  var targets=[];if($('scope-src').checked)targets.push('Src');if(toolKind==='yorum'&&$('scope-index').checked)targets.push('index.html');if($('scope-dev').checked)targets.push('dev');
  return {action:'preview',kind:toolKind,targets:targets,all:$('option-all').checked,compact:$('option-compact').checked,aliases:$('option-alias').checked,normalize:$('option-normalize').checked};
}
function openTool(kind){
  if(toolApplying)return;toolKind=kind;toolPlan=null;toolSelected.clear();toolRevision++;toolWorking=false;
  $('tool-title').textContent=kind==='yorum'?'Yorum temizliği':'İçe aktarma yolları';
  var comment=kind==='yorum';
  $('scope-src').checked=true;$('scope-index').checked=comment;$('scope-dev').checked=!comment;
  $('scope-index-label').hidden=!comment;$('option-all-label').hidden=!comment;$('option-compact-label').hidden=!comment;
  $('option-alias-label').hidden=comment;$('option-normalize-label').hidden=comment;
  $('option-all').checked=false;$('option-compact').checked=false;$('option-alias').checked=true;$('option-normalize').checked=false;
  $('tool-results').textContent='Tarama hazırlanıyor…';$('tool-summary').textContent='';$('tool-dlg').showModal();
  scanTool();
}
function toolSummary(){
  var count=toolPlan?toolPlan.items.length:0;
  $('tool-all').disabled=!count||toolWorking;$('tool-all').checked=!!count&&toolSelected.size===count;$('tool-all').indeterminate=toolSelected.size>0&&toolSelected.size<count;
  $('tool-apply').disabled=!toolPlan||!toolSelected.size||toolWorking;
  $('tool-summary').textContent=toolPlan?toolSelected.size+' / '+count+' dosya seçildi':'';
  $('tool-scan').disabled=toolWorking;
  document.querySelectorAll('#tool-options input,[data-tool-pick]').forEach(function(el){el.disabled=toolApplying;});
}
function renderTool(){
  if(!toolPlan){toolSummary();return;}
  var warnings=toolPlan.warnings||[],items=toolPlan.items||[],total=items.reduce(function(n,x){return n+x.count;},0);
  $('tool-results').innerHTML='<div class="label">'+toolPlan.scanned+' dosya tarandı · '+items.length+' değişen dosya · '+total+' '+(toolKind==='yorum'?'yorum':'import')+(warnings.length?' · '+warnings.length+' uyarı':'')+'</div>'+
  (items.length?items.map(function(item,index){
    return '<div class="tool-row"><input type="checkbox" aria-label="'+esc(item.file)+' seç" data-tool-pick="'+index+'" '+(toolSelected.has(item.file)?'checked':'')+'><button class="file-link" data-open-file="'+esc(item.file)+'" title="'+esc(item.file)+'">'+esc(item.file)+'</button><span class="muted">'+item.count+'</span><button class="mini" data-tool-preview="'+index+'">Farkı gör</button>'+
    (item.details||[]).map(function(d){return '<div class="tool-detail"><button class="file-link" data-open-file="'+esc(item.file)+'" data-open-line="'+d.line+'">Satır '+d.line+'</button> <span class="old">'+esc(d.from)+'</span> → <span class="new">'+esc(d.to)+'</span> <button class="file-link" data-open-file="'+esc(d.target)+'">↗ '+esc(d.target)+'</button></div>';}).join('')+'</div>';
  }).join(''):'<p class="muted">Değişiklik gerektiren dosya bulunamadı.</p>')+
  warnings.map(function(w){return '<div class="tool-warning"><button class="file-link" data-open-file="'+esc(w.file)+'" data-open-line="'+(w.line||1)+'">'+esc(w.file)+(w.line?':'+w.line:'')+'</button> '+esc(w.message)+(w.candidates||[]).map(function(c){return '<div><button class="file-link" data-open-file="'+esc(c)+'">↗ '+esc(c)+'</button></div>';}).join('')+'</div>';}).join('');
  toolSummary();
}
async function scanTool(){
  if(toolWorking)return;var revision=++toolRevision;toolWorking=true;toolPlan=null;toolSelected.clear();toolSummary();$('tool-results').textContent='Dosyalar taranıyor…';
  try{
    var plan=await toolRequest(toolOptions());
    if(revision!==toolRevision)return;toolPlan=plan;toolSelected=new Set(plan.items.map(function(x){return x.file;}));renderTool();
  }catch(error){if(revision===toolRevision)$('tool-results').textContent=error.message;}
  finally{if(revision===toolRevision){toolWorking=false;toolSummary();}}
}
$('tool-scan').onclick=scanTool;
$('tool-options').addEventListener('change',function(){
  if(toolApplying)return;
  toolRevision++;toolWorking=false;toolPlan=null;toolSelected.clear();$('tool-results').textContent='Seçenekler değişti. Tekrar Tara.';toolSummary();
});
$('tool-results').addEventListener('change',function(e){
  if(toolApplying||!toolPlan||e.target.dataset.toolPick===undefined)return;
  var file=toolPlan.items[Number(e.target.dataset.toolPick)].file;
  if(e.target.checked)toolSelected.add(file);else toolSelected.delete(file);toolSummary();
});
$('tool-results').addEventListener('click',function(e){
  var b=e.target.closest('[data-tool-preview]');if(!b||!toolPlan)return;
  var file=toolPlan.items[Number(b.dataset.toolPreview)].file;
  toolRequest({action:'diff',id:toolPlan.id,file:file}).then(function(r){showDiff(r.text,file+' · Önizleme',file);}).catch(function(error){toast(error.message);});
});
$('tool-all').addEventListener('change',function(){if(!toolPlan)return;toolSelected=new Set($('tool-all').checked?toolPlan.items.map(function(x){return x.file;}):[]);renderTool();});
$('tool-apply').onclick=async function(){
  if(!toolPlan||!toolSelected.size||toolWorking)return;
  toolWorking=true;toolApplying=true;toolSummary();
  try{var result=await toolRequest({action:'apply',id:toolPlan.id,files:[...toolSelected]});toolPlan=null;toolSelected.clear();$('tool-results').textContent='✓ '+result.count+' dosya uygulandı. Yeni durumu görmek için tekrar Tara.';toast('Değişiklikler uygulandı');tick();}
  catch(error){toast(error.message);}
  finally{toolWorking=false;toolApplying=false;toolSummary();}
};
function gitRun(body){
if(ASK[body.a]&&!body.ok){
var d=$('ask');$('asktext').textContent=ASK[body.a]+(body.info?'\n\n'+body.info:'');d.returnValue='';
d.onclose=function(){if(d.returnValue==='yes'){body.ok=true;gitRun(body);}};
d.showModal();return;}
if(body.a!=='diff'){if(gitBusy||job.running)return;gitBusy=true;lock();toast('Çalışıyor…');}
fetch('/api/git',{method:'POST',headers:{'x-token':TOKEN},body:JSON.stringify(body)}).then(function(r){return r.json();}).then(function(r){
if(body.a!=='diff'){gitBusy=false;lock();}
if(!r.ok)show(r.text);else if(body.a==='diff')showDiff(r.text,body.file||('Kayıt '+body.hash.slice(0,8)),body.file);else{toast(r.text);if(body.a==='commit'||body.a==='amend')$('msg').value='';}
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
function statusChip(label,value,note,cls,check,href){
  var content='<span class="dot"></span><span class="status-name">'+esc(label)+'</span><span class="status-value">'+esc(value)+'</span>';
  var attrs='class="status '+esc(cls||'')+'" title="'+esc(note||'')+'"';
  if(href)return '<a '+attrs+' href="'+esc(href)+'" target="_blank" rel="noopener">'+content+'</a>';
  if(check)return '<button '+attrs+' data-check="1">'+content+'</button>';
  return '<span '+attrs+'>'+content+'</span>';
}
function code(d){
  var t=d.totalLines||1,parts=[['Kod',d.lineCount,'var(--accent)'],['Yorum',d.commentLines,'var(--warn)'],['Boş',d.blankLines,'var(--hover)']];
  return '<div class="card" id="codecard"><div><div class="label">'+num(d.fileCount)+' dosya</div><div class="huge">'+num(d.lineCount)+'</div></div><div><div class="stack">'+parts.map(function(p){return '<i style="width:'+(p[1]/t*100)+'%;background:'+p[2]+'"></i>';}).join('')+'</div><div class="legend">'+parts.map(function(p){return '<span><i style="background:'+p[2]+'"></i>'+p[0]+' <b>'+num(p[1])+'</b></span>';}).join('')+'</div></div></div>';
}
function largestFile(f,maxBytes){
  return '<button class="largest-file" data-open-file="'+esc(f.file)+'" title="'+esc(f.file+' · '+num(f.size)+' bayt · VS Code’da aç')+'"><strong>'+esc(f.name)+'</strong><span class="file-size">'+num(f.lines)+' satır · '+size(f.size)+'</span><span class="file-track" aria-hidden="true"><i style="width:'+(f.size/maxBytes*100)+'%"></i></span></button>';
}
var usageMode='languages',usageData=null,usageKey='';
var usagePalette=['#418bd0','#f1cc60','#9e73d8','#51c6a7','#ee9379','#f077a8','#77badc'];
var languageColors={TypeScript:'#418bd0',JavaScript:'#f1cc60',CSS:'#9e73d8',Blood:'#e71c1c',Rust:'#ee9379',HTML:'#51c6a7',PowerShell:'#2e444e'};
var percentFormat=new Intl.NumberFormat('tr-TR',{style:'percent',maximumFractionDigits:1});
function renderUsage(){
  if(!usageData)return;
  var items=usageData[usageMode],total=items.reduce(function(sum,item){return sum+item.bytes;},0);
  var shown=items.slice(0,7),remainder=items.slice(7).reduce(function(sum,item){return sum+item.bytes;},0);
  if(remainder)shown.push({name:'Diğer',bytes:remainder});
  var pie=$('usage-pie'),caption=$('usage-caption'),legend=$('usage-legend'),edge=0;
  pie.hidden=!total;
  caption.textContent=total?(usageMode==='languages'?'Kaynak kodu · ':'Klasör · ')+size(total):'Grafik için dosya bulunamadı';
  caption.title=total?num(total)+' bayt':'';
  var stops=[];
  legend.innerHTML=shown.map(function(item,index){
    var fraction=item.bytes/total,stop=index===shown.length-1?100:edge+fraction*100;
    var color=item.name==='Diğer'?'#89919d':(usageMode==='languages'&&languageColors[item.name])||usagePalette[index];
    stops.push(color+' '+edge+'% '+stop+'%');edge=stop;
    var percent=fraction<.001?'<0,1%':percentFormat.format(fraction);
    return '<li title="'+esc(item.name+' · '+num(item.bytes)+' bayt')+'" style="--slice:'+color+'"><i aria-hidden="true"></i><span>'+esc(item.name)+'</span><b>'+esc(percent)+'</b></li>';
  }).join('');
  if(total)pie.style.setProperty('--pie',stops.length===1?stops[0].split(' ')[0]:'conic-gradient('+stops.join(',')+')');
  $('usage-figure').scrollTop=0;
}
$('usage-switch').addEventListener('click',function(e){
  var button=e.target.closest('[data-usage]');
  if(!button||usageMode===button.dataset.usage)return;
  usageMode=button.dataset.usage;
  $('usage-switch').querySelectorAll('button').forEach(function(item){item.setAttribute('aria-pressed',String(item===button));});
  renderUsage();
});
document.addEventListener('click',function(e){if(e.target.closest('[data-check]'))post('/api/denetle').then(function(r){if(!r.ok)throw Error();toast('Denetim başlatıldı');tick();}).catch(function(){toast('Denetim başlatılamadı');});});
var lastStats='',lastLargest='',lastTop='';
function render(d){
renderGit(d.git);
document.querySelectorAll('[data-t]').forEach(function(el){el.textContent=ago(Number(el.dataset.t));});

var ts=d.ts.state==='ok'?['Temiz','0 hata','ok']:d.ts.state==='bad'?[d.ts.count+' hata',d.ts.first,'bad']:['…','kontrol ediliyor','muted'];
var bd=d.build.state==='ok'?['Geçti','paket '+size(d.build.size),'ok']:d.build.state==='bad'?['Kaldı',d.build.first,'bad']:['…','kontrol ediliyor','muted'];
var tag=d.git&&d.git.tag;
$('project').hidden=!tag;
$('project').textContent=tag?tag+(d.git.tagAhead?' +'+d.git.tagAhead:''):'';
$('project').title=tag?(d.git.tagAhead?'Son Git etiketi · '+d.git.tagAhead+' kayıt ileride':'Etkin kaydın Git etiketi'):'';
var fn=d.functions||{total:0,src:0,dev:0,hex_core:0};
var topKey=JSON.stringify([ts,bd,d.server,d.serverUrl,fn.total,fn.src,fn.dev,fn.hex_core]);
if(topKey!==lastTop){lastTop=topKey;$('top').innerHTML=statusChip('TypeScript',ts[0],ts[1],ts[2],true)+statusChip('Derleme',bd[0],bd[1],bd[2],true)+statusChip('Sunucu',d.server?'Açık':'Kapalı',d.server?d.serverUrl:'Önizle ile başlat',d.server?'ok':'muted',false,d.server?d.serverUrl:'')+statusChip('Fonksiyon',num(fn.total),'Src: '+num(fn.src)+' · dev: '+num(fn.dev)+' · hex_core: '+num(fn.hex_core),'ok');}
var nextUsage=JSON.stringify(d.usage);
if(nextUsage!==usageKey){usageKey=nextUsage;usageData=d.usage;renderUsage();}
var largestKey=JSON.stringify(d.largest);
if(largestKey!==lastLargest){
  lastLargest=largestKey;
  var largestScroll=$('files').scrollTop;
  var maxBytes=Math.max(1,d.largest[0]?.size||0);
  $('files').innerHTML=d.largest.map(function(file){return largestFile(file,maxBytes);}).join('')||'<div class="muted">Dosya bulunamadı</div>';
  $('files').scrollTop=largestScroll;
}
var statsKey=JSON.stringify([d.lineCount,d.fileCount,d.totalLines,d.commentLines,d.blankLines,d.exe,d.setup,d.zip,d.zipTokens,d.projectTokens]);
if(statsKey!==lastStats){lastStats=statsKey;
$('stats-cards').innerHTML=code(d)+artifact('Uygulama',d.exe,'henüz derlenmedi','klasor','exe')+artifact('Kurulum',d.setup,'henüz üretilmedi','klasor','setup')+artifact('Arşiv',d.zip,'henüz üretilmedi','zip','zip')+'<div class="card" id="tokencard"><span>Zip toplam token</span><b>~'+num(d.projectTokens)+'</b><span class="muted">'+(d.zipTokens?'son arşiv ~'+num(d.zipTokens):'')+'</span></div>';}
showJob(d.job);
}
var toastTimer;function toast(t){var el=$('toast');el.textContent=t;el.className='show';clearTimeout(toastTimer);toastTimer=setTimeout(function(){el.className='';},2200);}
var job={running:false},gitBusy=false,polling=false;
function lock(){var off=job.running||gitBusy;document.querySelectorAll('.actions button,[data-a],#branches,#msg').forEach(function(el){el.disabled=off&&el.dataset.a!=='diff';if(el.dataset.k==='sunucu'&&job.server)el.disabled=true;});}
function showJob(j){
job=j;
var names={};ACTIONS.forEach(function(a){names[a[0]]=a[1];});
$('joblabel-text').textContent=(names[j.key]||'Terminal')+(j.running?' · çalışıyor…':j.code?' · hata '+j.code:'');
$('stop').hidden=!j.server&&!j.running;$('stop').textContent=j.running?'İşi durdur':'Önizlemeyi durdur';lock();
if(j.running&&!polling){polling=true;setTimeout(poll,document.hidden?3000:400);}
}
function poll(){polling=false;fetch('/api/is',{headers:{'x-token':TOKEN}}).then(function(r){return r.json();}).then(showJob).catch(function(){});}
function confirmBox(text,yes){var d=$('ask');$('asktext').textContent=text;d.returnValue='';d.onclose=function(){if(d.returnValue==='yes')yes();};d.showModal();}
function run(k){if(job.running||gitBusy||toolApplying)return;if(k==='yorum'||k==='duzelt'){openTool(k);return;}if(k==='zip'){openZip();return;}job={running:true,key:k};lock();
fetch('/api/calis?k='+k,{method:'POST',headers:{'x-token':TOKEN}}).then(function(r){return r.json();}).then(function(r){if(r.text)toast(r.text);job={running:true};poll();}).catch(function(){job={running:false};lock();toast('Başlatılamadı');});}
var activeTab='git';
function chooseTab(name){
  if(name!=='git'&&name!=='history')return;
  activeTab=name;
  document.querySelectorAll('[data-tab]').forEach(function(b){var selected=b.dataset.tab===name;b.setAttribute('aria-selected',String(selected));b.tabIndex=selected?0:-1;});
  ['git','history'].forEach(function(n){$(n+'-pane').hidden=n!==name;});
}
$('tabs').onclick=function(e){var b=e.target.closest('[data-tab]');if(b)chooseTab(b.dataset.tab);};
$('tabs').addEventListener('keydown',function(e){if(!e.target.closest('[data-tab]'))return;if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;var tabs=Array.from(document.querySelectorAll('[data-tab]')).filter(function(b){return b.offsetWidth>0;});if(!tabs.length)return;var i=tabs.findIndex(function(b){return b.dataset.tab===activeTab;});var n=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length;e.preventDefault();chooseTab(tabs[n].dataset.tab);tabs[n].focus();});

$('stop').addEventListener('click',function(){fetch('/api/durdur',{method:'POST',headers:{'x-token':TOKEN}}).then(tick);});
document.addEventListener('click',function(e){var el=e.target.closest('[data-show]');if(el)fetch('/api/goster?k='+el.dataset.show,{method:'POST',headers:{'x-token':TOKEN}}).then(function(r){if(!r.ok)toast('Dosya bulunamadı');});});
$('actions').innerHTML=GROUPS.map(function(g){return '<div class="group g'+GROUPS.indexOf(g)+'" ><div class="label">'+g[0]+'</div><div>'+g[1].map(function(a){return '<button data-k="'+a[0]+'" title="'+a[2]+'" onclick="run(\''+a[0]+'\')">'+icon(ICONS[a[0]]||ICONS.oyna)+'<b>'+a[1]+'</b></button>';}).join('')+'</div></div>';}).join('');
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
const createDependencyView = (function(){
  'use strict';

  const WIDTH = 1180;
  const HEIGHT = 720;
  const SOIL = 468;
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
  const number = new Intl.NumberFormat('tr-TR');
  const collator = new Intl.Collator('tr', { numeric: true });
  const tierColor = { key: '#f6cf79', linked: '#7fdbac', tip: '#a1bbc1' };
  const tierName = { key: 'Anahtar dosya', linked: 'Bağlayıcı dosya', tip: 'Uç dosya' };
  const labels = { Core: 'Çekirdek', Player: 'Oyuncu', Rooms: 'Odalar', UI: 'Arayüz', Story: 'Hikâye' };
  const canopyOrder = ['Rooms', 'Player', 'Core', 'UI', 'Story', 'Oyun araçları', 'Panel araçları', 'Proje girişi'];
  const trunkPoints = { 'index.html': [590, 432], 'Src/Core/App.ts': [590, 337] };
  const groupName = name => labels[name] ?? name;
  const bound = (value, lower, upper) => Math.min(upper, Math.max(lower, value));
  const fold = value => value.toLocaleLowerCase('tr-TR').replaceAll('ı', 'i');

  function positionTree(nodes) {
    const points = new Map();
    const groups = new Map();
    for (const node of nodes) {
      const trunk = trunkPoints[node.id];
      if (trunk) {
        points.set(node.id, { x: trunk[0], y: trunk[1], node });
        continue;
      }
      const key = node.zone + '/' + node.group;
      const group = groups.get(key) ?? { zone: node.zone, label: node.group, nodes: [] };
      group.nodes.push(node);
      groups.set(key, group);
    }
    const order = label => {
      const index = canopyOrder.indexOf(label);
      return index < 0 ? canopyOrder.length : index;
    };
    const branches = [...groups.values()].filter(group => group.zone === 'branch')
      .sort((a, b) => order(a.label) - order(b.label) || collator.compare(a.label, b.label));
    const roots = [...groups.values()].filter(group => group.zone === 'root')
      .sort((a, b) => collator.compare(a.label, b.label));
    const topCount = Math.ceil(branches.length / 2);
    const rows = [branches.slice(0, topCount), branches.slice(topCount), roots];
    rows.forEach((row, rowIndex) => row.forEach((group, i) => {
      const span = WIDTH - 138;
      const cell = span / row.length;
      const x = 69 + cell * (i + .5);
      const arch = Math.abs(x - WIDTH / 2) * .085;
      const y = rowIndex === 0 ? 133 + arch : rowIndex === 1 ? 268 + arch : 560 + arch * .77;
      const rx = Math.min(cell * .42, 34 + Math.sqrt(group.nodes.length) * 16);
      const ry = Math.min(rowIndex === 2 ? 35 : 49, 20 + Math.sqrt(group.nodes.length) * 7);
      Object.assign(group, { x, y, rx, ry, anchor: rowIndex === 2 ? y - ry : y + 26 });
      group.nodes.sort((a, b) => b.score - a.score || collator.compare(a.id, b.id));
      group.nodes.forEach((node, n) => {
        const r = Math.sqrt(n / group.nodes.length);
        const angle = n * GOLDEN_ANGLE + i * .54;
        points.set(node.id, { x: x + Math.cos(angle) * r * rx, y: y + Math.sin(angle) * r * ry, node, group });
      });
    }));
    return { points, groups: [...branches, ...roots] };
  }

  function curve(ctx, x, y, cx1, cy1, cx2, cy2, endX, endY, color, width) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(cx1, cy1, cx2, cy2, endX, endY);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function backdrop(ctx, groups, points) {
    const sky = ctx.createRadialGradient(590, 245, 38, 590, 245, 650);
    sky.addColorStop(0, '#234034');
    sky.addColorStop(.65, '#11271f');
    sky.addColorStop(1, '#0b1b18');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const ground = ctx.createLinearGradient(0, SOIL, 0, HEIGHT);
    ground.addColorStop(0, '#302a20');
    ground.addColorStop(1, '#181a17');
    ctx.beginPath();
    ctx.moveTo(0, SOIL);
    ctx.bezierCurveTo(294, SOIL + 6, 740, SOIL - 16, WIDTH, SOIL);
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.lineTo(0, HEIGHT);
    ctx.closePath();
    ctx.fillStyle = ground;
    ctx.fill();
    curve(ctx, 0, SOIL, 294, SOIL + 6, 740, SOIL - 16, WIDTH, SOIL, '#719374', 1.3);
    ctx.lineCap = 'round';
    for (let i = 0; i < 66; i++) {
      const x = (i * 137.9) % WIDTH;
      const y = SOIL + 15 + (i * 61.3) % 230;
      curve(ctx, x, y, x + 2, y - 2, x + 5, y + 1, x + 6 + i % 8, y - 2, '#9b845438', .9);
    }

    curve(ctx, 590, SOIL + 24, 566, 414, 608, 339, 590, 289, '#604d38', 34);
    curve(ctx, 585, SOIL + 18, 569, 409, 603, 334, 584, 278, '#a182544c', 6);
    for (const group of groups) {
      const { zone, x, y, rx, ry, anchor, nodes } = group;
      const root = zone === 'root';
      const tint = root ? '#a88352' : '#88bd90';
      ctx.beginPath();
      ctx.ellipse(x, y, rx + 16, ry + 12, 0, 0, Math.PI * 2);
      ctx.fillStyle = root ? '#a8835211' : '#748f6b17';
      ctx.fill();
      curve(ctx, 590, root ? SOIL : 330 + Math.abs(x - 590) * .12,
        590 + (x - 590) * .18, root ? SOIL + 60 : 302,
        x, root ? SOIL + 22 : anchor + 60, x, anchor, tint + '75', 2 + Math.sqrt(nodes.length) * 1.35);
      for (const node of nodes) {
        const point = points.get(node.id);
        curve(ctx, x, anchor, x, (anchor + point.y) / 2, point.x, (anchor + point.y) / 2,
          point.x, point.y, tint + '60', node.tier === 'key' ? 1.6 : .8);
      }
    }
    ctx.textBaseline = 'middle';
    ctx.font = '600 11px Segoe UI, sans-serif';
    ctx.fillStyle = '#b0c5ae';
    ctx.textAlign = 'left';
    ctx.fillText('DALLAR', 21, SOIL - 13);
    ctx.fillStyle = '#d1b487';
    ctx.fillText('KÖKLER', 21, SOIL + 16);
  }

  function marker(ctx, point, active, highlighted, visible) {
    const { x, y, node } = point;
    const color = tierColor[node.tier];
    const radius = active ? 9 : node.tier === 'key' ? 6.4 : node.tier === 'linked' ? 4.8 : 3.5;
    ctx.save();
    ctx.globalAlpha = visible || active || highlighted ? 1 : .17;
    ctx.beginPath();
    if (active || highlighted) {
      ctx.arc(x, y, radius + 4, 0, 2 * Math.PI);
      ctx.fillStyle = '#deeed631';
      ctx.fill();
      ctx.beginPath();
    }
    if (node.tier === 'key') {
      ctx.moveTo(x, y - radius);
      ctx.lineTo(x + radius, y);
      ctx.lineTo(x, y + radius);
      ctx.lineTo(x - radius, y);
      ctx.closePath();
    } else {
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
    }
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  function element(tag, text, className) {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    if (className) item.className = className;
    return item;
  }

  function createDependencyView(dialog, { load, openFile }) {
    const get = id => dialog.querySelector('#dependency-' + id);
    const canvas = get('canvas');
    const ctx = canvas.getContext('2d');
    const stage = get('stage');
    const tooltip = get('hover');
    const status = get('status');
    const search = get('search');
    const zones = get('zones');
    const list = get('files');
    const detail = get('detail');
    let data, signature = '', tree, selected = null, hover = null, working = null, touchStart;
    let byId = new Map(), connected = [], matches = new Set();
    let zoom = 1, panX = 0, panY = 0, frame = 0, transform = { x: 0, y: 0, scale: 1 };
    let timer;

    function draw() {
      frame = 0;
      if (!dialog.open || !tree || !ctx) return;
      const { width, height } = canvas.getBoundingClientRect();
      if (!width || !height) return;
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      const rw = Math.round(width * dpr), rh = Math.round(height * dpr);
      if (canvas.width !== rw || canvas.height !== rh) {
        canvas.width = rw;
        canvas.height = rh;
      }
      const base = Math.min(width / WIDTH, height / HEIGHT);
      transform = {
        x: (width - WIDTH * base * zoom) / 2 + panX,
        y: (height - HEIGHT * base * zoom) / 2 + panY,
        scale: base * zoom,
      };
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.translate(transform.x, transform.y);
      ctx.scale(transform.scale, transform.scale);
      backdrop(ctx, tree.groups, tree.points);
      const highlighted = new Set();
      for (const edge of connected) {
        const outgoing = edge.from === selected;
        const id = outgoing ? edge.to : edge.from;
        const start = tree.points.get(edge.from), end = tree.points.get(edge.to);
        if (!start || !end) continue;
        highlighted.add(id);
        const middle = (start.y + end.y) * .5;
        curve(ctx, start.x, start.y, start.x, middle, end.x, middle, end.x, end.y,
          outgoing ? '#63d6d47b' : '#ffaf8794', edge.kinds.every(kind => kind === 'Tür') ? .9 : 1.45);
      }
      for (const [id, point] of tree.points) marker(ctx, point, selected === id, highlighted.has(id) || hover === id, matches.has(id));
      ctx.font = '600 13px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      for (const group of tree.groups) {
        ctx.fillStyle = group.zone === 'root' ? '#e3c89e' : '#d0ead6';
        const y = group.zone === 'root' ? group.y + group.ry + 13 : group.y - group.ry - 10;
        ctx.fillText(groupName(group.label) + ' · ' + group.nodes.length, group.x, y);
      }
      const app = tree.points.get('Src/Core/App.ts');
      const entry = tree.points.get('index.html');
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f4e4bf';
      if (app) ctx.fillText('App.ts', app.x + 15, app.y);
      if (entry) ctx.fillText('index.html', entry.x + 15, entry.y);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(draw);
    }

    function choose(id, showInList = true) {
      if (!byId.has(id)) return;
      selected = id;
      connected = data.edges.filter(edge => edge.from === id || edge.to === id);
      updateList();
      if (showInList) list.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
      updateDetails();
      schedule();
    }

    function updateList() {
      const words = fold(search.value.trim()).split(/\s+/).filter(Boolean);
      const zone = zones.value;
      const files = data.nodes.filter(node => {
        const title = fold([node.id, node.group, groupName(node.group), tierName[node.tier], node.zone === 'root' ? 'kök' : 'dal'].join(' '));
        return (!zone || node.zone === zone) && words.every(word => title.includes(word));
      }).sort((a, b) => b.score - a.score || collator.compare(a.id, b.id));
      matches = new Set(files.map(file => file.id));
      const scroll = list.scrollTop;
      const focused = list.contains(document.activeElement) ? document.activeElement.dataset.node : null;
      const buttons = files.map(node => {
        const button = element('button');
        button.type = 'button';
        button.title = node.id;
        button.dataset.node = node.id;
        button.setAttribute('aria-pressed', String(node.id === selected));
        button.append(element('strong', node.name), element('span', number.format(node.score)));
        return button;
      });
      list.replaceChildren(...(buttons.length ? buttons : [element('p', 'Eşleşen dosya yok.', 'muted')]));
      list.scrollTop = scroll;
      if (focused) buttons.find(button => button.dataset.node === focused)?.focus({ preventScroll: true });
    }

    function relations(title, edges, target) {
      const section = element('details');
      section.open = true;
      section.append(element('summary', title + ' · ' + number.format(edges.length)));
      const rows = element('div', undefined, 'dependency-links');
      for (const edge of edges) {
        const node = byId.get(edge[target]);
        const kind = edge.kinds.join(', ');
        const button = element('button');
        button.type = 'button';
        button.dataset.node = node.id;
        button.title = node.id + ' · ' + kind;
        button.append(element('strong', node.name), element('span', kind));
        rows.append(button);
      }
      if (!edges.length) rows.append(element('p', 'Yerel dosya bağlantısı yok.'));
      section.append(rows);
      return section;
    }

    function updateDetails() {
      const node = byId.get(selected);
      detail.replaceChildren();
      if (!node) return;
      const metrics = element('dl', undefined, 'dependency-metrics');
      for (const [key, value] of [['Kaynak satırı', node.lines], ['Kullandığı', node.outgoing], ['Kullanan', node.incoming],
        ['Girişten uzaklık', node.depth ?? '—']]) {
        const cell = element('div');
        cell.append(element('dt', key), element('dd', typeof value === 'number' ? number.format(value) : value));
        metrics.append(cell);
      }
      const open = element('button', 'VS Code’da aç', 'mini main');
      open.type = 'button';
      open.addEventListener('click', () => openFile(node.id));
      detail.append(element('h3', node.name), element('p', node.id, 'dependency-path'),
        element('p', tierName[node.tier] + ' · ' + number.format(node.score) + '/100', 'dependency-score'), open, metrics,
        relations('Kullandığı dosyalar', connected.filter(edge => edge.from === node.id), 'to'),
        relations('Kullanan dosyalar', connected.filter(edge => edge.to === node.id), 'from'));
      if (node.chain.length > 1) {
        const chain = element('details');
        const steps = element('ol', undefined, 'dependency-chain');
        for (const file of node.chain) {
          const item = element('li');
          const button = element('button', byId.get(file).name, 'mini');
          button.type = 'button';
          button.dataset.node = file;
          button.title = file;
          if (file === node.id) button.setAttribute('aria-current', 'true');
          item.append(button);
          steps.append(item);
        }
        chain.append(element('summary', 'Girişten gelen zincir'), steps);
        detail.append(chain);
      }
      if (node.external.length) {
        const packages = element('details');
        packages.append(element('summary', 'Harici paketler · ' + number.format(node.external.length)), element('p', node.external.join(', ')));
        detail.append(packages);
      }
      if (node.partial) detail.append(element('p', 'Bu dosya tam çözümlenemedi.', 'warn'));
      if (node.unresolved.length) {
        const paths = element('details');
        paths.append(element('summary', 'Çözümlenemeyen yollar · ' + number.format(node.unresolved.length)),
          element('p', node.unresolved.join(', ')));
        detail.append(paths);
      }
      if (node.dynamic) detail.append(element('p', number.format(node.dynamic) + ' dinamik yol çalışma sırasında belirleniyor.', 'muted'));
    }

    function hit(event) {
      if (!tree) return null;
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left - transform.x) / transform.scale;
      const y = (event.clientY - rect.top - transform.y) / transform.scale;
      let closest = null, distance = Math.max(8, 11 / transform.scale);
      for (const [id, point] of tree.points) {
        if (!matches.has(id)) continue;
        const d = Math.hypot(point.x - x, point.y - y);
        if (d < distance) { closest = point.node; distance = d; }
      }
      return closest;
    }

    function adjustZoom(multiplier, x, y) {
      const next = bound(zoom * multiplier, .8, 4);
      if (x !== undefined) {
        const cx = canvas.clientWidth / 2, cy = canvas.clientHeight / 2;
        panX = x - cx + (panX + cx - x) * next / zoom;
        panY = y - cy + (panY + cy - y) * next / zoom;
      }
      zoom = next;
      schedule();
    }

    function fit() {
      zoom = 1;
      panX = panY = 0;
      schedule();
    }

    function refresh(silent = false) {
      if (working) return working;
      if (!silent) {
        get('refresh').disabled = true;
        status.hidden = false;
        status.textContent = 'Bağımlılıklar taranıyor…';
      }
      working = (async () => {
        try {
          const next = await load();
          const version = JSON.stringify(next);
          if (signature !== version) {
            signature = version;
            data = next;
            byId = new Map(data.nodes.map(node => [node.id, node]));
            tree = positionTree(data.nodes);
            get('count').textContent = number.format(data.nodes.length) + ' dosya · ' + number.format(data.edges.length) + ' yerel bağ';
            if (data.issues.length) get('count').textContent += ' · ' + number.format(data.issues.length) + ' kısmi çözümleme';
            const nextId = byId.has(selected) ? selected : data.entries[0] ?? data.nodes[0]?.id;
            if (nextId) choose(nextId, false);
            else { selected = null; connected = []; updateList(); updateDetails(); }
          }
          status.hidden = data.nodes.length > 0;
          if (!status.hidden) status.textContent = 'Ağaçta gösterilecek kaynak dosya bulunamadı.';
          schedule();
        } catch (error) {
          status.hidden = false;
          status.textContent = error.message || 'Bağımlılıklar okunamadı.';
        } finally {
          get('refresh').disabled = false;
          working = null;
          if (dialog.open && !timer) timer = setInterval(() => refresh(true), 8000);
        }
      })();
      return working;
    }

    dialog.addEventListener('close', () => {
      clearInterval(timer);
      timer = null;
      hover = null;
      tooltip.hidden = true;
    });
    get('refresh').addEventListener('click', () => refresh());
    get('fit').addEventListener('click', fit);
    get('zoom-out').addEventListener('click', () => adjustZoom(.82));
    get('zoom-in').addEventListener('click', () => adjustZoom(1.22));
    dialog.addEventListener('click', event => {
      const button = event.target.closest('[data-node]');
      if (button) choose(button.dataset.node);
    });
    function applySearch() { if (data) { updateList(); schedule(); } }
    search.addEventListener('input', applySearch);
    zones.addEventListener('change', applySearch);
    search.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      const first = list.querySelector('button');
      if (first) { event.preventDefault(); choose(first.dataset.node); }
    });
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      touchStart = { x: event.clientX, y: event.clientY, panX, panY, moved: false };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', event => {
      if (touchStart) {
        const dx = event.clientX - touchStart.x, dy = event.clientY - touchStart.y;
        touchStart.moved ||= Math.hypot(dx, dy) > 4;
        if (touchStart.moved) {
          panX = touchStart.panX + dx;
          panY = touchStart.panY + dy;
          canvas.classList.add('dragging');
          tooltip.hidden = true;
          schedule();
        }
        return;
      }
      const node = hit(event);
      hover = node?.id ?? null;
      tooltip.hidden = !node;
      if (node) tooltip.textContent = node.id + ' · ' + tierName[node.tier] + ' · ' + node.score + '/100';
      canvas.style.cursor = node ? 'pointer' : 'grab';
      schedule();
    });
    canvas.addEventListener('pointerup', event => {
      if (touchStart && !touchStart.moved) {
        const node = hit(event);
        if (node) choose(node.id);
      }
      touchStart = null;
      canvas.classList.remove('dragging');
    });
    canvas.addEventListener('pointercancel', () => { touchStart = null; canvas.classList.remove('dragging'); });
    canvas.addEventListener('pointerleave', () => { hover = null; tooltip.hidden = true; schedule(); });
    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      adjustZoom(event.deltaY < 0 ? 1.12 : .89, event.clientX - rect.left, event.clientY - rect.top);
    }, { passive: false });
    new ResizeObserver(schedule).observe(stage);
    return { refresh };
  }

  return createDependencyView;
})();

var mapFiles=null;
function renderSourceMap(){
  if(!mapFiles)return;
  var query=$('map-search').value.trim().toLowerCase();
  var missingOnly=$('map-missing-only').checked;
  var matches=mapFiles.filter(function(entry){
    return (!missingOnly||!entry.documented)&&(!query||entry.file.toLowerCase().includes(query)||entry.symbols.some(function(symbol){return symbol.toLowerCase().includes(query);}));
  });
  var rows=document.createDocumentFragment();
  for(var entry of matches){
    var row=document.createElement('tr');
    var file=row.insertCell().appendChild(document.createElement('code'));
    file.textContent=entry.file;
    var coverage=row.insertCell();
    coverage.className=entry.documented?'map-found':'map-missing';
    coverage.textContent=entry.documented?'Haritada':'Eksik';
    row.insertCell().appendChild(document.createElement('code')).textContent=entry.symbols.join(', ')||'—';
    rows.appendChild(row);
  }
  $('map-files').replaceChildren(rows);
  $('map-table').hidden=!matches.length;
  $('map-status').textContent=matches.length?matches.length+' dosya gösteriliyor.':missingOnly&&!query?'Kılavuzda eksik dosya yok.':'Eşleşen dosya bulunamadı.';
}
async function refreshSourceMap(){
  var refresh=$('map-refresh');
  if(refresh.disabled)return;
  refresh.disabled=true;
  mapFiles=null;
  $('map-summary').hidden=true;
  $('map-table').hidden=true;
  $('map-status').textContent='Kaynak haritası yükleniyor…';
  try{
    var response=await fetch('/api/harita',{headers:{'x-token':TOKEN},cache:'no-store'});
    if(!response.ok)throw new Error(await response.text());
    var files=await response.json();
    var documented=files.filter(function(entry){return entry.documented;}).length;
    $('map-count').textContent=documented+' / '+files.length+' dosya haritada · '+(files.length-documented)+' eksik';
    $('map-coverage').max=files.length||1;
    $('map-coverage').value=documented;
    mapFiles=files;
    $('map-summary').hidden=false;
    renderSourceMap();
  }catch(error){
    $('map-status').textContent=error.message||'Kaynak haritası yüklenemedi.';
  }finally{
    refresh.disabled=false;
  }
}
$('map-open').addEventListener('click',function(){
  $('map-dialog').showModal();
  refreshSourceMap();
});
$('map-refresh').addEventListener('click',refreshSourceMap);
$('map-search').addEventListener('input',renderSourceMap);
$('map-missing-only').addEventListener('change',renderSourceMap);
var dependencyView=null;
$('dependency-open').addEventListener('click',async function(){
  var dialog=$('dependency-dialog');
  if(dialog.open)return;
  dialog.showModal();
  var state=$('dependency-status');
  state.hidden=false;state.textContent='Bağımlılıklar taranıyor…';
  try{
    if(!dependencyView){
      dependencyView=createDependencyView(dialog,{
        load:function(){return fetch('/api/bagimlilik',{headers:{'x-token':TOKEN},cache:'no-store'}).then(async function(r){
          if(!r.ok)throw new Error(await r.text());
          return r.json();
        });},
        openFile:openFile
      });
    }
    if(dialog.open)await dependencyView.refresh();
  }catch(error){state.hidden=false;state.textContent=error.message||'Bağımlılık ağacı açılamadı.';}
});
function fileLinkValue(value){
  value=value.trim();
  var line=1,column=1,m=/\((\d+),\s*(\d+)\)$/.exec(value)||/:(\d+)(?::(\d+))?$/.exec(value);
  if(m){line=Number(m[1]);column=Number(m[2]||1);value=value.slice(0,m.index);}
  value=value.replace(/^["']|["']$/g,'');
  if(!value||/https?:\/\//i.test(value)||/[<>|?*]/.test(value))return null;
  var looksFile=/\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|css|html?|json|md|rs|blood|toml|lock|txt|xml|yml|yaml|glsl|vert|frag|wgsl|py|sh|ps1|bat|cmd|log|svg|png|jpe?g|webp|ico|sql|csv|ini|cfg|env|gitignore)$/i.test(value);
  if(!looksFile&&!(/[\\/]/.test(value)&&/\.[a-z0-9_-]{1,12}$/i.test(value)))return null;
  return {file:value,line:line,column:column};
}
function terminalLinks(text){
  var links=[];
  function add(start,end,kind,data){
    if(end<=start||links.some(function(l){return start<l.end&&end>l.start;}))return;
    links.push(Object.assign({start:start,end:end,kind:kind,text:text.slice(start,end)},data));
  }
  for(var m of text.matchAll(/https?:\/\/[^\s<>"']+/gi)){
    var url=m[0].replace(/[.,;:!?]+$/,'');
    while(url.endsWith(')')&&(url.match(/\)/g)||[]).length>(url.match(/\(/g)||[]).length)url=url.slice(0,-1);
    while(url.endsWith(']')&&(url.match(/\]/g)||[]).length>(url.match(/\[/g)||[]).length)url=url.slice(0,-1);
    try{if(['http:','https:'].includes(new URL(url).protocol))add(m.index,m.index+url.length,'url',{url:url});}catch{}
  }
  for(var m of text.matchAll(/(["'])([^"'\r\n]+)\1(?::\d+(?::\d+)?|\(\d+,\s*\d+\))?/g)){
    var tail=m[0].slice(m[2].length+2),f=fileLinkValue(m[2]+tail);
    if(f)add(m.index,m.index+m[0].length,'file',f);
  }
  for(var m of text.matchAll(/[a-z]:[\\/][^<>"|?*\r\n;]*?\.[a-z0-9_-]{1,12}(?::\d+(?::\d+)?|\(\d+,\s*\d+\))?(?=$|[\s,;:)\]])/gi)){
    var f=fileLinkValue(m[0]);if(f)add(m.index,m.index+m[0].length,'file',f);
  }
  for(var m of text.matchAll(/[^\s"'<>|,;()[\]{}=]+(?:\(\d+,\s*\d+\))?/gu)){
    var word=m[0].replace(/[.,;!]+$/,'').replace(/:$/,'');
    var f=fileLinkValue(word);
    if(f)add(m.index,m.index+word.length,'file',f);
  }
  return links.sort(function(a,b){return a.start-b.start;});
}
function terminalBufferLinks(buffer,cols,y){
  var row=y-1,first=row,last=row;
  if(row<0||row>=buffer.length)return [];
  while(first>0&&row-first<24&&buffer.getLine(first)?.isWrapped)first--;
  while(last+1<buffer.length&&last-first<40&&buffer.getLine(last+1)?.isWrapped)last++;
  var text='',positions=[];
  for(var n=first;n<=last;n++){
    var line=buffer.getLine(n);if(!line)continue;
    for(var c=0;c<cols;c++){
      var cell=line.getCell(c),width=cell?.getWidth()||0;if(width===0)continue;
      var chars=cell.getChars()||' ';text+=chars;
      for(var k=0;k<chars.length;k++)positions.push({x:c+1,endX:c+width,y:n+1});
    }
  }
  return terminalLinks(text).map(function(link){
    var start=positions[link.start],end=positions[link.end-1];
    return Object.assign(link,{range:{start:{x:start.x,y:start.y},end:{x:end.endX,y:end.y}}});
  }).filter(function(link){return link.range.start.y<=y&&link.range.end.y>=y;});
}
function openWeb(url){
  try{var parsed=new URL(url);if(!['http:','https:'].includes(parsed.protocol))return;window.open(parsed.href,'_blank','noopener,noreferrer');}catch{}
}
function currentShellLine(buffer,cols){
  if(buffer.type!=='normal')return null;
  var currentRow=buffer.baseY+buffer.cursorY,first=currentRow,last=currentRow;
  while(first>0&&buffer.getLine(first)?.isWrapped)first--;
  while(last+1<buffer.length&&buffer.getLine(last+1)?.isWrapped)last++;
  var text='';
  for(var n=first;n<=currentRow;n++)text+=buffer.getLine(n)?.translateToString(false)||'';
  var prefix=/^\s*[$#] /.exec(text)||/^PS [^>\r\n]*> ?/i.exec(text)||/^[a-z]:\\[^>\r\n]*> ?/i.exec(text)||/^[^\s@]+@[^\s]+[^\r\n]*?[$#] /.exec(text);
  if(!prefix)return null;
  var promptEnd=0,chars=0;
  while(promptEnd<(currentRow-first)*cols+cols&&chars<prefix[0].length){
    var cell=buffer.getLine(first+Math.floor(promptEnd/cols))?.getCell(promptEnd%cols);
    chars+=(cell?.getChars()||' ').length;
    promptEnd+=Math.max(1,cell?.getWidth()||1);
  }
  return {currentRow:currentRow,first:first,last:last,promptEnd:promptEnd};
}
function cursorMove(buffer,cols,row,col){
  if(buffer.viewportY!==buffer.baseY)return 0;
  var line=currentShellLine(buffer,cols);
  if(!line||row<line.first||row>line.last)return 0;
  var first=line.first,last=line.last,promptEnd=line.promptEnd;
  var cursor=(line.currentRow-first)*cols+buffer.cursorX;
  if(cursor<promptEnd)return 0;
  var end=(last-first)*cols,lastLine=buffer.getLine(last);
  for(var i=cols-1;i>=0;i--){
    var cell=lastLine?.getCell(i);
    if(cell?.getChars()){end+=i+Math.max(1,cell.getWidth());break;}
  }
  end=Math.max(end,cursor);
  var target=(row-first)*cols+Math.max(0,Math.min(cols,col));
  if(target<promptEnd)return 0;
  target=Math.min(target,end);
  function at(pos){return buffer.getLine(first+Math.floor(pos/cols))?.getCell(pos%cols);}
  if(target<end&&at(target)?.getWidth()===0)target--;
  var from=Math.min(cursor,target),to=Math.max(cursor,target),steps=0;
  for(var pos=from;pos<to;pos++){
    var c=at(pos);
    if(!c||c.getWidth()!==0)steps++;
  }
  return (target<cursor?-1:1)*steps;
}
if(window.Terminal&&window.FitAddon){
  var xt=new Terminal({
    fontFamily:'"Cascadia Mono",Consolas,monospace',fontSize:13,lineHeight:1.12,scrollback:20000,
    windowsPty:WINDOWS_PTY||undefined,
    cursorBlink:true,cursorStyle:'bar',allowTransparency:false,scrollOnUserInput:true,altClickMovesCursor:true,linkHandler:{activate:function(event,url){openWeb(url);},allowNonHttpProtocols:false},
    theme:{background:'#101113',foreground:'#d4d7dc',cursor:'#d4d7dc',cursorAccent:'#101113',selectionBackground:'#40566c',selectionInactiveBackground:'#35404c',black:'#25282c',red:'#e18b89',green:'#74b891',yellow:'#d8b473',blue:'#8eacd1',magenta:'#c3a2cc',cyan:'#9bbfc1',white:'#d4d7dc',brightBlack:'#818791',brightRed:'#f1a29f',brightGreen:'#9bd5ac',brightYellow:'#ebc98a',brightBlue:'#a9c7ed',brightMagenta:'#ddbce7',brightCyan:'#b6dbdd',brightWhite:'#f0f1f3'}
  }),fa=new FitAddon.FitAddon();
  xt.loadAddon(fa);xt.open($('xterm'));
  if(typeof xt.registerLinkProvider==='function')xt.registerLinkProvider({provideLinks:function(y,callback){
    try{callback(terminalBufferLinks(xt.buffer.active,xt.cols,y).map(function(link){
      return {text:link.text,range:link.range,activate:function(){if(link.kind==='url')openWeb(link.url);else openFile(link.file,link.line,link.column);}};
    }));}catch{callback([]);}
  }});
  var terminalState={status:'idle'},ready=false,connectionEpoch=0,renderQueue=Promise.resolve(),requestQueue=Promise.resolve(),fitFrame=0,resizeTimer=0,terminalAction=false,inputRevision=0;
  function terminalReady(value,message){
    ready=value;$('connection').textContent=message;$('connection').className=value?'ok':'warn';
    $('wipe').disabled=!value||terminalAction;$('restart').disabled=!value||terminalAction;$('demo').disabled=!value;
  }
  function stateView(state){
    if(terminalState.session!==undefined&&state.session!==terminalState.session)discardDraft();
    terminalState=state;
    var labels={idle:'Kabuk bekleniyor',starting:'Kabuk başlatılıyor…',stopping:'Eski kabuk kapatılıyor…',running:state.name||'Kabuk açık',exited:'Kabuk kapandı · Enter ile aç',error:'Kabuk açılamadı · Enter ile dene'};
    $('joblabel').title=labels[state.status]||'Terminal';
  }
  function enqueue(url,body,epoch){
    var task=requestQueue.then(function(){
      if(epoch!==undefined&&(!ready||epoch!==connectionEpoch))throw Error('Terminal bağlantısı yok');
      return post(url,body).then(async function(r){if(!r.ok)throw Error((await r.text())||(r.status===409?'Kabuk kapalı; Enter ile aç':'HTTP '+r.status));});
    });
    requestQueue=task.catch(function(){});
    return task;
  }
  function writeTerm(text){return new Promise(function(resolve){xt.write(text,resolve);});}
  function scrollView(){$('tail').hidden=xt.buffer.active.viewportY>=xt.buffer.active.baseY;}
  function selectionView(){var has=xt.hasSelection();$('term-menu').querySelector('[data-term="copy"]').disabled=!has;}
  function applyEvent(event){
    if(event.type==='output')return writeTerm(event.text);
    if(event.type==='reset'){
      inputRevision++;
      xt.reset();xt.clear();xt.clearSelection();
      xt.scrollToBottom();
      discardDraft();
    }
    if(event.type==='state')stateView(event);
    scrollView();selectionView();
    return Promise.resolve();
  }
  function connect(){
    var source=new EventSource('/api/akis?t='+TOKEN);
    source.onopen=function(){terminalReady(false,'Eşitleniyor…');};
    source.onerror=function(){connectionEpoch++;terminalReady(false,'Bağlantı kesildi');};
    source.onmessage=function(e){
      var event;try{event=JSON.parse(e.data);}catch{return;}
      var epoch=connectionEpoch;
      renderQueue=renderQueue.then(async function(){
        if(epoch!==connectionEpoch)return;
        if(event.type==='snapshot'){
          terminalReady(false,'Eşitleniyor…');
          xt.reset();xt.clear();xt.clearSelection();
          var block='';
          for(var item of event.events){
            if(epoch!==connectionEpoch)return;
            if(item.type==='output'){block+=item.text;if(block.length>=65536){await writeTerm(block);block='';}}
            else{if(block){await writeTerm(block);block='';}await applyEvent(item);}
          }
          if(block)await writeTerm(block);
          if(epoch!==connectionEpoch)return;
          stateView(event.state);terminalReady(true,'● Bağlı');xt.scrollToBottom();scrollView();
        }else await applyEvent(event);
      }).catch(function(){terminalReady(false,'Terminal verisi okunamadı');});
    };
  }
  terminalReady(false,'Bağlanıyor…');
  xt.onData(function(data){
    if(!ready||terminalState.status==='stopping')return;
    if(terminalState.status!=='running'&&!/^[\r\n]+$/.test(data))return;
    inputRevision++;
    enqueue('/api/girdi',data,connectionEpoch).catch(function(e){toast(e.message);});
  });
  function sendSize(){
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(function(){enqueue('/api/boyut?c='+xt.cols+'&r='+xt.rows).catch(function(){});},70);
  }
  xt.onResize(sendSize);
  var zoomAnchor=null;
  function fitTerm(){
    if(fitFrame)return;
    fitFrame=requestAnimationFrame(function(){
      fitFrame=0;
      var anchor=zoomAnchor;zoomAnchor=null;
      try{
        if($('xterm').clientHeight<25||$('xterm').clientWidth<25)return;
        fa.fit();
        if(anchor&&!anchor.isDisposed)xt.scrollToLine(anchor.line);
        scrollView();
      }catch(e){console.error('Terminal boyutu:',e);}
      finally{anchor?.dispose();}
    });
  }
  new ResizeObserver(fitTerm).observe($('xterm'));
  try{fa.fit();}catch(e){console.error('İlk terminal boyutu:',e);}
  clearTimeout(resizeTimer);
  enqueue('/api/boyut?c='+xt.cols+'&r='+xt.rows).catch(function(){}).then(connect);
  if(document.fonts)document.fonts.ready.then(fitTerm);
  function changeFont(delta){
    var buffer=xt.buffer.active;
    if(!zoomAnchor&&buffer.type==='normal'&&buffer.viewportY<buffer.baseY){
      zoomAnchor=xt.registerMarker(buffer.viewportY-buffer.baseY-buffer.cursorY);
    }
    xt.options.fontSize=Math.max(10,Math.min(22,xt.options.fontSize+delta));
    $('font-smaller').disabled=xt.options.fontSize<=10;$('font-larger').disabled=xt.options.fontSize>=22;
    fitTerm();xt.focus();
  }
  $('font-smaller').onclick=function(){changeFont(-1);};
  $('font-larger').onclick=function(){changeFont(1);};
  xt.onScroll(scrollView);xt.onSelectionChange(selectionView);
  $('tail').onclick=function(){xt.scrollToBottom();xt.focus();scrollView();};
  async function copy(){
    if(!xt.hasSelection())return;
    var text=xt.getSelection();
    try{
      if(!navigator.clipboard)throw Error('Pano yok');
      await navigator.clipboard.writeText(text);
      toast('Kopyalandı');
    }catch{
      var field=document.createElement('textarea');field.value=text;field.style.position='fixed';field.style.opacity='0';document.body.appendChild(field);field.select();
      try{if(!document.execCommand('copy'))throw Error();toast('Kopyalandı');}catch{toast('Kopyalanamadı; Ctrl+C kullan');}finally{field.remove();}
    }
    xt.focus();
  }
  var draft=$('terminal-draft'),draftInput=$('draft-input');
  function discardDraft(){draftInput.value='';draft.hidden=true;}
  function pasteText(text){
    if(!text||!ready||terminalAction)return;
    if(/[\r\n]/.test(text)){
      draft.hidden=false;
      draftInput.setRangeText(text,draftInput.selectionStart,draftInput.selectionEnd,'end');
      draftInput.focus();
    }else{xt.focus();xt.paste(text);}
  }
  draft.addEventListener('submit',function(e){
    e.preventDefault();
    if(!ready||terminalAction||terminalState.status!=='running'){toast('Önce kabuğu aç');return;}
    var text=draftInput.value;
    discardDraft();xt.focus();xt.paste(text);
  });
  draftInput.addEventListener('keydown',function(e){
    if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='l'){e.preventDefault();clearTerminal();}
  });
  async function paste(){
    try{pasteText(await navigator.clipboard.readText());}catch{toast('Pano erişimi yok; Ctrl+V ile yapıştır');xt.focus();}
  }
  async function terminalCommand(url){
    if(!ready||terminalAction)return;
    terminalAction=true;inputRevision++;$('wipe').disabled=true;$('restart').disabled=true;
    try{await enqueue(url,undefined,connectionEpoch);}catch(e){toast(e.message);}
    finally{terminalAction=false;$('wipe').disabled=!ready;$('restart').disabled=!ready;xt.focus();}
  }
  function clearTerminal(){
    var hadDraft=!draft.hidden;
    if(hadDraft){discardDraft();xt.focus();}
    if(terminalState.status!=='running'||!terminalState.clearable||!currentShellLine(xt.buffer.active,xt.cols)){
      if(!hadDraft)toast('Temizlenecek açık kabuk girdisi yok');
      return;
    }
    terminalCommand('/api/temizle');
  }
  function restartTerminal(){terminalCommand('/api/yeniden-baslat');}
  $('wipe').onclick=clearTerminal;$('restart').onclick=restartTerminal;
  $('demo').onclick=function(){enqueue('/api/ornek',undefined,connectionEpoch).catch(function(e){toast(e.message);});xt.focus();};
  $('xterm').addEventListener('paste',function(e){
    if(!e.clipboardData)return;
    e.preventDefault();e.stopImmediatePropagation();pasteText(e.clipboardData.getData('text/plain'));
  },true);
  var clickStart=null,clickTimer=0;
  $('xterm').addEventListener('pointerdown',function(e){
    clearTimeout(clickTimer);
    clickStart=e.button===0&&!e.shiftKey&&!e.altKey&&!e.ctrlKey&&!e.metaKey?{x:e.clientX,y:e.clientY,drag:false}:null;
  },true);
  $('xterm').addEventListener('pointermove',function(e){
    if(clickStart&&Math.hypot(e.clientX-clickStart.x,e.clientY-clickStart.y)>4)clickStart.drag=true;
  },true);
  $('xterm').addEventListener('pointercancel',function(){clickStart=null;},true);
  $('xterm').addEventListener('click',function(e){
    var start=clickStart;clickStart=null;
    if(!start||start.drag||e.detail!==1||!ready||terminalState.status!=='running'||terminalAction)return;
    if(xt.modes.mouseTrackingMode!=='none'||xt.buffer.active.type!=='normal')return;
    var screen=$('xterm').querySelector('.xterm-screen');
    if(!screen)return;
    var rect=screen.getBoundingClientRect();
    if(!rect.width||!rect.height||e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>=rect.bottom)return;
    var buffer=xt.buffer.active,revision=inputRevision,epoch=connectionEpoch;
    var cursorPosition=[buffer.baseY,buffer.viewportY,buffer.cursorY,buffer.cursorX].join(':');
    var row=buffer.viewportY+Math.floor((e.clientY-rect.top)*xt.rows/rect.height),
      col=Math.round((e.clientX-rect.left)*xt.cols/rect.width);
    var linkCol=Math.floor((e.clientX-rect.left)*xt.cols/rect.width)+1,linkRow=row+1;
    if(terminalBufferLinks(buffer,xt.cols,linkRow).some(function(link){
      var a=link.range.start,b=link.range.end;
      return (linkRow>a.y||linkCol>=a.x)&&(linkRow<b.y||linkCol<=b.x);
    }))return;
    clickTimer=setTimeout(function(){
      var live=xt.buffer.active;
      if(!ready||epoch!==connectionEpoch||inputRevision!==revision||xt.hasSelection()||live.type!=='normal'||xt.modes.mouseTrackingMode!=='none')return;
      if([live.baseY,live.viewportY,live.cursorY,live.cursorX].join(':')!==cursorPosition)return;
      var steps=cursorMove(live,xt.cols,row,col);
      if(!steps)return;
      var key=xt.modes.applicationCursorKeysMode?'\x1bO':'\x1b[';
      inputRevision++;
      enqueue('/api/girdi',(key+(steps<0?'D':'C')).repeat(Math.min(1000,Math.abs(steps))),epoch).catch(function(error){toast(error.message);});
      xt.focus();
    },170);
  },true);
  xt.attachCustomKeyEventHandler(function(e){
    if(e.type!=='keydown')return true;
    if(e.key==='Escape'&&xt.hasSelection()){xt.clearSelection();return false;}
    if(terminalAction){e.preventDefault();return false;}
    if(!(e.ctrlKey||e.metaKey)||e.altKey)return true;
    var k=e.key.toLowerCase();
    if(k==='c'&&(xt.hasSelection()||e.shiftKey||e.metaKey)){e.preventDefault();copy();return false;}
    if(k==='v'){
      if(e.shiftKey){e.preventDefault();paste();}
      return false;
    }
    if(e.shiftKey&&k==='a'){e.preventDefault();xt.selectAll();return false;}
    if(e.shiftKey&&k==='l'){e.preventDefault();clearTerminal();return false;}
    return true;
  });
  var menu=$('term-menu');
  function hideMenu(){menu.hidden=true;}
  $('xterm').addEventListener('contextmenu',function(e){
    e.preventDefault();e.stopPropagation();menu.hidden=false;selectionView();
    menu.querySelector('[data-term="paste"]').disabled=!ready;
    menu.querySelector('[data-term="clear"]').disabled=!ready;
    menu.querySelector('[data-term="restart"]').disabled=!ready;
    menu.style.left=Math.max(4,Math.min(e.clientX,innerWidth-menu.offsetWidth-4))+'px';
    menu.style.top=Math.max(4,Math.min(e.clientY,innerHeight-menu.offsetHeight-4))+'px';
    var first=menu.querySelector('button:not(:disabled)');if(first)first.focus();
  },true);
  menu.addEventListener('click',function(e){
    var button=e.target.closest('[data-term]');if(!button)return;
    hideMenu();
    var actions={copy:copy,paste:paste,all:function(){xt.selectAll();xt.focus();},tail:function(){xt.scrollToBottom();xt.focus();},clear:clearTerminal,restart:restartTerminal};
    actions[button.dataset.term]();
  });
  menu.addEventListener('keydown',function(e){
    if(e.key==='Escape'){hideMenu();xt.focus();return;}
    if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
    var buttons=Array.from(menu.querySelectorAll('button:not(:disabled)')),i=buttons.indexOf(document.activeElement);
    e.preventDefault();buttons[(i+(e.key==='ArrowDown'?1:buttons.length-1))%buttons.length].focus();
  });
  document.addEventListener('pointerdown',function(e){if(!menu.hidden&&!menu.contains(e.target))hideMenu();});
  window.addEventListener('resize',hideMenu);
  xt.focus();
}else{
  $('xterm').textContent='Terminal bileşenleri kurulu değil. npm i -D node-pty@1.1.0 @xterm/xterm@5.5.0 @xterm/addon-fit@0.10.0';
  $('connection').textContent='Terminal kullanılamıyor';
  ['wipe','restart','demo','font-smaller','font-larger'].forEach(function(id){$(id).disabled=true;});
}
var prompts=[],picked='',promptRequest=null,promptVersion='';
function loadPrompts(force){
  if(promptRequest)return force?promptRequest.then(function(){return loadPrompts(true);}):promptRequest;
  promptRequest=fetch('/api/metin',{headers:{'x-token':TOKEN},cache:'no-store'}).then(function(r){
    if(!r.ok)return r.text().then(function(t){throw Error(t);});
    return r.text();
  }).then(function(version){
    if(version===promptVersion)return;
    prompts=JSON.parse(version);promptVersion=version;
    var selected=$('cat').value,categories=Array.from(new Set(prompts.map(function(p){return p.category;})));
    $('cat').replaceChildren(new Option('Tüm kategoriler',''),...categories.map(function(c){return new Option(c,c);}));
    $('cat').value=categories.includes(selected)?selected:'';
    search();
  }).catch(function(e){if(force||!promptVersion)toast(e.message);}).finally(function(){promptRequest=null;});
  return promptRequest;
}
function low(s){return s.toLocaleLowerCase('tr-TR');}
function search(){var q=low($('q').value),c=$('cat').value;
var list=prompts.filter(function(p){return(!c||p.category===c)&&low(p.text+' '+p.category+' '+p.context+' '+p.locations.map(function(l){return l.file;}).join(' ')).indexOf(q)>=0;});
$('findlabel').textContent='Oyun metinleri · '+list.length+' / '+prompts.length;
$('hits').innerHTML=list.map(function(p){return '<div class="row'+(p.key===picked?' sel':'')+'" data-key="'+p.key+'"><span class="pill" style="padding:0 6px">'+esc(p.category)+'</span><span class="grow" title="'+esc(p.text)+'">'+esc(p.text)+'</span></div>';}).join('');}
function edit(key){picked=key;var p=prompts.find(function(x){return x.key===key;});search();if(!p){$('edit').innerHTML='';return;}
$('edit').innerHTML='<div class="muted">'+esc(p.category+' · '+p.context)+'</div><textarea id="val" aria-label="Oyun metni" rows="2">'+esc(p.text)+'</textarea>'+
  (p.dynamic?'<div class="muted">Köşeli parantez içindeki değer yerlerini sırayla ve birer kez kullan.</div>':'')+
  (p.core?'<div class="muted">Bu metni oyunda görmek için düzenledikten sonra Çekirdek düğmesiyle derle.</div>':'')+
  '<button class="mini main" id="save">Uygula</button> '+p.locations.map(function(l){return '<button class="mini" data-line="'+l.line+'" data-path="'+esc(l.file)+'">'+esc(l.file.split('/').pop())+':'+l.line+'</button>';}).join(' ');}
function save(){
  var button=$('save'),key=picked;
  if(button.disabled)return;
  button.disabled=true;
  post('/api/metin',JSON.stringify({key:key,value:$('val').value})).then(function(r){return r.ok?r.json():r.text().then(function(t){throw Error(t);});}).then(function(r){
    toast('Uygulandı');return loadPrompts(true).then(function(){if(picked===key)edit(r.key);});
  }).catch(function(e){toast(e.message);}).finally(function(){button.disabled=false;});
}
$('q').addEventListener('input',search);$('q').addEventListener('focus',function(){loadPrompts();});$('cat').addEventListener('change',search);
$('hits').addEventListener('click',function(e){var el=e.target.closest('[data-key]');if(el)edit(el.dataset.key);});
$('edit').addEventListener('click',function(e){if(e.target.id==='save')save();var l=e.target.dataset;if(l.path)openFile(l.path,l.line);});
$('edit').addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.shiftKey&&e.target.id==='val'){e.preventDefault();save();}});
document.addEventListener('visibilitychange',function(){if(!document.hidden){tick();loadPrompts();}});
window.addEventListener('pageshow',tick);
chooseTab('git');
loadPrompts();
setInterval(function(){if(!document.hidden)loadPrompts();},5000);
${ZIP_SCRIPT}
window.moveTo(screen.availLeft||0,screen.availTop||0);window.resizeTo(screen.availWidth,screen.availHeight);
window.addEventListener('pagehide',function(){navigator.sendBeacon('/api/kapat?t='+TOKEN);});
</script>
</body>
</html>
`;
