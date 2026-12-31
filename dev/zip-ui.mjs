export const ZIP_CSS = String.raw`
#zip-dlg{width:min(96vw,1000px);height:min(86vh,800px);max-height:86vh;padding:0;overflow:hidden}
#zip-query{flex:1;min-width:220px}
#zip-dlg .tool-row{grid-template-columns:22px minmax(0,1.3fr) minmax(0,1fr) 70px}
#zip-dlg .tool-row span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
#zip-dlg .tool-footer{flex-wrap:wrap}
#zip-dlg button.mini{border-color:var(--line)}
.zip-syms{grid-column:2/-1;display:flex;flex-wrap:wrap;gap:4px;font-size:11px;color:var(--dim)}
.zip-syms summary{cursor:pointer}
.zip-sym{font:11px "Cascadia Mono",Consolas,monospace;min-height:20px;padding:1px 6px;margin:2px;border-color:var(--line)}
.zip-sym.hit{border-color:#6f9279;background:#242d28;color:#e0e8e2}
#zip-pop{position:fixed;z-index:30;width:min(640px,92vw);max-height:60vh;overflow:auto;padding:10px;background:#1e1e1e;border:1px solid var(--hover);border-radius:var(--r);box-shadow:0 8px 30px #000a;font-size:12px}
#zip-pop pre{margin:8px 0;white-space:pre;overflow:auto;color:#d4d4d4;font:12px/1.55 "Cascadia Mono",Consolas,monospace}
#zip-pop .c{color:#6a9955}#zip-pop .s{color:#ce9178}#zip-pop .n{color:#b5cea8}#zip-pop .k{color:#569cd6}#zip-pop .t{color:#4ec9b0}#zip-pop .f{color:#dcdcaa}
#zip-pop [data-sym]{cursor:pointer;text-decoration:underline dotted}
#zip-pop .ref{padding:3px 0;border-top:1px solid var(--line);overflow-wrap:anywhere}`;

export const ZIP_DIALOG = String.raw`<dialog id="zip-dlg" aria-labelledby="zip-title"><div class="dialog-shell">
<header class="dialog-head"><div class="label" id="zip-title">Arşiv oluştur</div><form method="dialog"><button class="dialog-close" aria-label="Kapat" title="Kapat">×</button></form></header>
<div class="tool-options"><input type="search" id="zip-query" maxlength="500" placeholder="Neyi değiştireceksin? Örn: oda 5 kapı sesi, dev" aria-label="Dosya ara"><label><input type="checkbox" id="zip-deps" checked>Bağımlılıkları seç</label><label><input type="checkbox" id="zip-extra">İsteğe bağlı dosyaları göster</label></div>
<div class="dialog-body" id="zip-list"></div>
<footer class="tool-footer"><button type="button" class="mini" id="zip-all">Tümünü seç</button><button type="button" class="mini" id="zip-none">Seçimi temizle</button><button type="button" class="mini" id="zip-default">Varsayılan</button><span class="spacer"></span><span id="zip-summary" class="muted" aria-live="polite"></span><button type="button" class="main" id="zip-build" disabled>Zip oluştur</button></footer>
</div><div id="zip-pop" hidden></div></dialog>`;

export const ZIP_SCRIPT = String.raw`
var zipFiles=[],zipPicked=new Set(),zipRevision=0,zipTimer,zipLoading=false;
function zipRequest(body){return post('/api/zip',JSON.stringify(body)).then(function(r){if(!r.ok)return r.text().then(function(t){throw Error(t||'Zip işlemi başarısız');});return r.json();});}
function zipSearching(){return !!$('zip-query').value.trim();}
function zipShown(){
  var extra=$('zip-extra').checked,found=zipSearching();
  return zipFiles.filter(function(f){return found?!!f.level:f.standard||extra||zipPicked.has(f.file);})
    .sort(function(a,b){return (a.level==='dep')-(b.level==='dep')||a.file.localeCompare(b.file,'tr');});
}
function zipSelect(){
  var deps=$('zip-deps').checked,found=zipSearching();
  zipPicked=new Set(zipFiles.filter(function(f){return found?f.level==='match'||(deps&&f.level==='dep'):f.standard;}).map(function(f){return f.file;}));
}
function zipSummary(){
  var tokens=0;zipFiles.forEach(function(f){if(zipPicked.has(f.file))tokens+=f.tokens;});
  $('zip-summary').textContent=zipPicked.size+' dosya · yaklaşık '+(tokens/1000).toFixed(1)+'k token';
  $('zip-build').disabled=zipLoading||!zipPicked.size;
}
function zipRender(){
  var shown=zipShown();
  $('zip-list').innerHTML=shown.map(function(f){return '<label class="tool-row"><input type="checkbox" value="'+esc(f.file)+'"'+(zipPicked.has(f.file)?' checked':'')+'><span title="'+esc(f.file)+'">'+esc(f.file)+'</span><span class="muted" title="'+esc(f.reason||'')+'">'+esc(f.reason||(f.standard?'':'isteğe bağlı'))+'</span><span class="muted">'+(f.tokens/1000).toFixed(1)+'k</span></label>'+zipSymbols(f);}).join('')||'<p class="muted">Eşleşen dosya yok.</p>';
  zipSummary();
}
async function zipLoad(){
  var revision=++zipRevision;zipLoading=true;zipSummary();
  try{
    var data=await zipRequest({action:'list',query:$('zip-query').value});
    if(revision!==zipRevision)return;
    zipFiles=data.files;zipLoading=false;zipSelect();zipRender();
  }catch(error){if(revision===zipRevision){zipFiles=[];zipPicked.clear();zipLoading=false;$('zip-list').textContent=error.message;$('zip-summary').textContent='';}}
}
function openZip(){$('zip-query').value='';$('zip-list').textContent='Dosyalar taranıyor…';$('zip-dlg').showModal();zipLoad();}
$('zip-query').oninput=function(){clearTimeout(zipTimer);zipRevision++;zipLoading=true;zipSummary();zipTimer=setTimeout(zipLoad,300);};
$('zip-deps').onchange=function(){zipSelect();zipRender();};
$('zip-extra').onchange=zipRender;
$('zip-list').onchange=function(e){if(e.target.type!=='checkbox')return;if(e.target.checked)zipPicked.add(e.target.value);else zipPicked.delete(e.target.value);zipSummary();};
$('zip-all').onclick=function(){zipShown().forEach(function(f){zipPicked.add(f.file);});zipRender();};
$('zip-none').onclick=function(){zipPicked.clear();zipRender();};
$('zip-default').onclick=function(){$('zip-query').value='';zipLoad();};
$('zip-build').onclick=async function(){
  zipLoading=true;zipSummary();
  try{var result=await zipRequest({action:'build',files:[...zipPicked],query:$('zip-query').value});$('zip-dlg').close();toast('Zip hazır: '+result.count+' dosya');tick();}
  catch(error){toast(error.message);}
  finally{zipLoading=false;zipSummary();}
};
function zipChip(s){return '<button type="button" class="zip-sym'+(s.hit?' hit':'')+'" data-sym="'+esc(s.id)+'">'+esc(s.name)+'</button>';}
function zipSymbols(f){
  if(!f.symbols.length)return '';
  var hit=f.symbols.filter(function(s){return s.hit;}),rest=f.symbols.filter(function(s){return !s.hit;});
  return '<div class="tool-row"><div class="zip-syms">'+hit.map(zipChip).join('')+(rest.length?'<details><summary>'+rest.length+' sembol</summary>'+rest.map(zipChip).join('')+'</details>':'')+'</div></div>';
}
function zipColor(code,links){
  var words=/^(const|let|var|function|return|if|else|for|while|of|in|new|class|extends|import|export|from|default|type|interface|enum|async|await|this|null|undefined|true|false|switch|case|break|continue|throw|try|catch|typeof|as|readonly|private|public|fn|pub|struct|match|mut|use|mod|impl|static)$/;
  return code.split(/(\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\.|[^\x60\\])*\x60|\b\d[\w.]*|[A-Za-z_$][\w$]*)/).map(function(part,i,all){
    if(!(i%2))return esc(part);
    var cls=/^\/[\/*]/.test(part)?'c':/^["'\x60]/.test(part)?'s':/^\d/.test(part)?'n':words.test(part)?'k':/^[A-Z]/.test(part)?'t':/^\s*\(/.test(all[i+1])?'f':'';
    return '<span class="'+cls+'"'+(links.has(part)&&!/(^|[^.])\.$/.test(all[i-1])?' data-sym="'+esc(links.get(part))+'"':'')+'>'+esc(part)+'</span>';
  }).join('');
}
var zipHover,zipLeave,zipShownId='';
function zipHide(){clearTimeout(zipHover);$('zip-pop').hidden=true;zipShownId='';}
async function zipPeek(id,anchor){
  zipShownId=id;
  try{
    var d=await zipRequest({action:'symbol',id:id});
    if(zipShownId!==id)return;
    var pop=$('zip-pop'),links=new Map(d.uses.map(function(u){return [u.name.split('.').pop(),u.id];}));
    var row=function(x,label){return '<div class="ref"><span data-sym="'+esc(x.id)+'">'+label+esc(x.name)+'</span> <button type="button" class="file-link muted" data-open-file="'+esc(x.file)+'" data-open-line="'+x.line+'">'+esc(x.file)+':'+x.line+'</button>'+(x.text?'<pre>'+zipColor(x.text,new Map())+'</pre>':'')+'</div>';};
    pop.innerHTML='<b>'+esc(d.name)+'</b> <span class="muted">'+esc(d.kind)+' · </span><button type="button" class="file-link" data-open-file="'+esc(d.file)+'" data-open-line="'+d.line+'">'+esc(d.file)+':'+d.line+'-'+d.end+'</button><pre>'+zipColor(d.code,links)+(d.end-d.line>59?'\n…':'')+'</pre>'+
      d.uses.map(function(u){return row(u,u.type?'Tür: ':'Kullanır: ');}).join('')+d.refs.map(function(r){return row(r,'Başvuran: ');}).join('');
    var at=anchor&&anchor.getBoundingClientRect();
    pop.hidden=false;pop.scrollTop=0;
    if(at){pop.style.left=Math.max(8,Math.min(at.left,innerWidth-pop.offsetWidth-8))+'px';pop.style.top=(at.bottom+pop.offsetHeight<innerHeight?at.bottom+2:Math.max(8,at.top-pop.offsetHeight-2))+'px';}
  }catch(error){toast(error.message);}
}
$('zip-list').addEventListener('mouseover',function(e){var el=e.target.closest('[data-sym]');if(!el)return;clearTimeout(zipLeave);clearTimeout(zipHover);zipHover=setTimeout(function(){zipPeek(el.dataset.sym,el);},250);});
$('zip-list').addEventListener('mouseout',function(e){if(!e.target.closest('[data-sym]'))return;clearTimeout(zipHover);zipLeave=setTimeout(zipHide,350);});
$('zip-list').addEventListener('click',function(e){var el=e.target.closest('[data-sym]');if(el)zipPeek(el.dataset.sym,el);});
$('zip-pop').onmouseenter=function(){clearTimeout(zipLeave);};
$('zip-pop').onmouseleave=function(){zipLeave=setTimeout(zipHide,350);};
$('zip-pop').onclick=function(e){var el=e.target.closest('[data-sym]');if(el)zipPeek(el.dataset.sym);};
$('zip-dlg').addEventListener('close',zipHide);`;
