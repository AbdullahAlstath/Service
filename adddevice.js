/* ServicePal — devices added with the "Add device" button.
   Everything for this feature lives in this one file. To undo it: delete this
   file, its <script> tag and the two "adddevice" hook lines in index.html.

   Data (in the repo):
     devices/index.json            list of added devices (shown on the home page)
     devices/<slug>/device.json    one device: parts, manuals, official PM form + tick positions
     devices/<slug>/...            its photo, manuals, part photos, PM form PDF
   New devices reuse the app's generic device code (dgFilterParts, chkInit, …),
   so they look and work like the built-in generic devices. */
(function(){
'use strict';
var REPO = {owner:'AbdullahAlstath', repo:'Service', branch:'main'};
var TOKEN_KEY = 'sp_admin_gh';
var ADD = window.ADD_DEV = {};          // 'SLUG' -> index entry
var listLoaded = false, waiters = [];

function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function plain(s){ // English-only text (the PDF stamping fonts cannot draw other scripts)
  return String(s==null?'':s).replace(/[\u2018\u2019]/g,"'").replace(/[\u201C\u201D]/g,'"').replace(/[\u2013\u2014]/g,'-')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7E]/g,' ').replace(/\s+/g,' ').trim();
}
function slugify(s){ return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,'').slice(0,24); }
function token(){ try{ return localStorage.getItem(TOKEN_KEY)||''; }catch(e){ return ''; } }

/* ═══════════════ 1. Loader: show added devices ═══════════════ */
function homeSections(){ return Array.prototype.slice.call(document.querySelectorAll('#viewHome .hg-mfr')); }
function findMaker(name){
  var n=(name||'').trim().toLowerCase();
  return homeSections().filter(function(s){ var e=s.querySelector('.hg-nm'); return e && e.textContent.trim().toLowerCase()===n; })[0] || null;
}
function makerNames(){ return homeSections().map(function(s){ var e=s.querySelector('.hg-nm'); return e?e.textContent.trim():''; }).filter(Boolean); }
function countDevices(sec){ var n=sec.querySelectorAll('.hg-dev').length, c=sec.querySelector('.hg-count'); if(c) c.textContent=n+(n===1?' device':' devices'); }

function addHomeCard(m){
  var sec = findMaker(m.maker);
  if (!sec){
    var last = homeSections().pop(); if (!last) return;
    var acc = m.makerAcc || m.acc || '#2a417b';
    sec = document.createElement('section'); sec.className='hg-mfr'; sec.setAttribute('data-added','1');
    sec.style.cssText='--acc:'+acc+';--soft:'+acc+'1f;--glow:'+acc+'55';
    sec.innerHTML='<div class="hg-head" onclick="this.parentNode.classList.toggle(\'closed\')"><div class="hg-badge">'+
      (m.makerLogo?'<img src="'+esc(m.makerLogo)+'" alt="'+esc(m.maker)+'">':'<span style="font-weight:800;font-size:15px;color:'+acc+'">'+esc((m.maker||'?').slice(0,2).toUpperCase())+'</span>')+
      '</div><div class="hg-t"><div class="hg-nm">'+esc(m.maker)+'</div><div class="hg-sub">'+esc(m.makerSub||'')+'</div></div><div class="hg-count"></div><div class="hg-chev">&#9662;</div></div>'+
      '<div class="hg-pane"><div class="hg-in"><div class="hg-grid"></div></div></div>';
    last.parentNode.insertBefore(sec, last.nextSibling);
  }
  var grid = sec.querySelector('.hg-grid'); if (!grid) return;
  var old = grid.querySelector('[data-dev="'+m.id+'"]'); if (old) old.remove();
  var d=document.createElement('div'); d.className='hg-dev'; d.setAttribute('role','button'); d.tabIndex=0; d.setAttribute('data-dev',m.id);
  d.onclick=function(){ openDevice(m.id); };
  d.onkeydown=function(e){ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); openDevice(m.id); } };
  d.innerHTML='<div class="hg-circ">'+(m.image?'<img src="'+esc(m.image)+'" alt="'+esc(m.label)+'" loading="lazy">':'<span style="font-size:30px">🧪</span>')+'</div><div class="hg-dnm">'+esc(m.label)+'</div><div class="hg-dmd">'+esc(m.sub||m.model||'')+'</div>';
  grid.appendChild(d); countDevices(sec);
}

function viewHtml(m){
  var s=m.slug, acc=m.acc||'#2a417b', ini=esc((m.label||'?').replace(/[^A-Za-z0-9]/g,'').slice(0,2).toUpperCase());
  return '<div class="chrome-bar"><button class="chrome-home" onclick="goHome()" aria-label="Back to all devices">⌂ Home</button><span class="chrome-fill"></span><span class="chrome-btns"><button class="chrome-toggle" onclick="toggleChrome(this)" aria-label="Collapse or expand the menu">▲ Hide menu</button></span></div>'+
  '<div class="ws-hdr"><div class="ws-brand"><span class="home-link" role="button" tabindex="0" aria-label="Back to device picker" onclick="goHome()">←</span>'+
    '<div class="ws-logo" style="background:'+acc+'">'+ini+'</div><div><div class="ws-title">'+esc(m.label)+' Service Tool</div><div class="ws-sub">'+esc([m.maker,m.model,m.sub].filter(Boolean).join(' · '))+'</div></div></div>'+
    '<div class="ws-pills"><div class="ws-pill"><span id="'+s+'PillParts">–</span> parts</div><div class="ws-pill"><span id="'+s+'PillMan">–</span> manuals</div></div></div>'+
  '<div class="ws-device-banner" style="background:linear-gradient(90deg,#0f1b33 0%,#0f1b33 55%,rgba(0,0,0,0) 100%),radial-gradient(circle at 78% 40%,'+acc+' 0,#0f1b33 70%)">'+
    '<div class="wdb-overlay"><div class="wdb-title">'+esc(m.label)+'<sup>'+esc(m.maker)+'</sup></div><div class="wdb-tech">'+esc([m.model,m.sub].filter(Boolean).join(' · '))+'</div></div></div>'+
  '<div id="tabs"><button class="tab active" data-tab="parts" onclick="dgSwitchTab(\''+s+'\',\'parts\')">📋 Spare Parts</button>'+
    '<button class="tab" data-tab="manual" onclick="dgSwitchTab(\''+s+'\',\'manual\')">📖 Manuals &amp; Procedures</button>'+
    '<button class="tab" data-tab="chat" id="'+s+'TabChat" style="display:none" onclick="dgSwitchTab(\''+s+'\',\'chat\')">💬 Ask AI</button>'+
    '<button class="tab" data-tab="ppm" onclick="dgSwitchTab(\''+s+'\',\'ppm\')">✅ PPM Checklist</button></div>'+
  '<div class="ws-body">'+
    '<div id="'+s+'PanelParts" class="panel active docs-layout"><div class="pLeft" style="width:100%;border-right:none"><div class="toolbar">'+
      '<div class="search-wrap"><span class="sico">🔍</span><input type="text" id="'+s+'SearchIn" placeholder="Search part name or P/N…" oninput="dbFilter(function(){dgFilterParts(\''+s+'\');},\''+s+'\')"></div>'+
      '<div class="filter-row"><select id="'+s+'TypeFilter" onchange="dgFilterParts(\''+s+'\')"><option value="">All modules</option></select></div>'+
      '<div class="filter-row"><button class="filter-toggle bm-filter-btn" id="'+s+'FtBm" onclick="toggleBmFilter(\''+s+'\',\''+s+'FtBm\',function(){dgFilterParts(\''+s+'\');})">★ Bookmarked</button>'+
        '<button class="filter-toggle bm-filter-btn" id="'+s+'FtRv" onclick="toggleRvFilter(\''+s+'\',\''+s+'FtRv\',function(){dgFilterParts(\''+s+'\');})">⏱ Recent</button></div>'+
      '<div class="filter-meta"><span class="filter-count" id="'+s+'FilterCount"></span></div></div>'+
      '<div class="pList" id="'+s+'PList"><div style="padding:30px;text-align:center;color:var(--t3,#888)">Loading…</div></div>'+
      '<button class="scroll-top-btn" id="'+s+'ScrollTop" aria-label="Scroll to top" onclick="document.getElementById(\''+s+'PList\').scrollTo({top:0,behavior:\'smooth\'})">↑</button></div></div>'+
    '<div id="'+s+'PanelManual" class="panel"><div class="pdf-newtab-wrap" id="'+s+'Manuals" style="display:flex;gap:16px;flex-wrap:wrap;justify-content:center"></div></div>'+
    '<div id="'+s+'PanelChat" class="panel docs-layout"><div class="ai-hero"><div class="ai-brain">🧠</div><div class="ai-title">'+esc(m.label)+' · Ask AI</div>'+
      '<div class="ai-desc">Grounded AI Q&amp;A across the '+esc(m.label)+' manuals.</div><a class="ai-open-btn" id="'+s+'AiLink" href="#" target="_blank" rel="noopener">🧠 Open NotebookLM ↗</a></div></div>'+
    '<div id="'+s+'PanelPpm" class="panel chkPanel"><div class="ppm-wrap" id="'+s+'PpmWrap"></div></div>'+
  '</div>';
}
function addView(m){
  var id='view'+m.id; var old=document.getElementById(id); if (old) old.remove();
  var ref=document.getElementById('viewHome'); if (!ref) return;
  var v=document.createElement('div'); v.id=id; v.className='view'; v.setAttribute('data-added','1'); v.innerHTML=viewHtml(m);
  ref.parentNode.appendChild(v);
}
function register(m){
  m.id = m.slug.toUpperCase();
  if (document.getElementById('view'+m.id) && !ADD[m.id]) return;      // never shadow a built-in device
  ADD[m.id]=m;
  try{ STATE[m.slug]={inited:false}; }catch(e){}
  try{ dgState[m.slug]={filtered:[],ppm:{fields:{},done:{}}}; }catch(e){}
  addHomeCard(m); addView(m);
}

async function loadList(){
  try{
    var r=await fetch('devices/index.json?v='+Date.now(),{cache:'no-store'});
    if (r.ok){ var list=await r.json(); (list||[]).forEach(function(m){ try{ if(m&&m.slug) register(m); }catch(e){ console.warn('add device',e); } }); }
  }catch(e){ /* no added devices yet */ }
  listLoaded=true; var w=waiters; waiters=[]; w.forEach(function(f){ try{f();}catch(e){} });
  adminButton();
}
/* openDevice() for a device whose page is not built yet (e.g. opened before the list loaded) */
window.spAddDevWait=function(device, fromPop){
  if (listLoaded){ if (document.getElementById('view'+device)) openDevice(device, fromPop); else goHome(true); return; }
  waiters.push(function(){ if (document.getElementById('view'+device)) openDevice(device, fromPop); });
};

window.spAddDevInit=async function(id){
  var m=ADD[id]; if (!m || m._init) return; m._init=true;
  var s=m.slug;
  try{
    var r=await fetch('devices/'+s+'/device.json?v='+Date.now(),{cache:'no-store'}); if(!r.ok) throw new Error('device file missing');
    var D=await r.json();
    var parts=(D.parts||[]).map(function(p){ return {code:p.code||'', description:p.description||'', type:p.type||'General', section:p.type||'General', image:p.image||''}; });
    DG_REG[s]={label:D.label, maker:D.maker, model:D.model||'', manual:(D.manuals&&D.manuals[0]&&D.manuals[0].url)||'', parts:parts, added:true};
    // module filter
    var sel=document.getElementById(s+'TypeFilter'), types={};
    parts.forEach(function(p){ types[p.type]=1; });
    Object.keys(types).sort().forEach(function(t){ var o=document.createElement('option'); o.value=t; o.textContent=t; sel.appendChild(o); });
    document.getElementById(s+'PillParts').textContent=parts.length;
    document.getElementById(s+'PillMan').textContent=(D.manuals||[]).length;
    // manuals
    var mh=(D.manuals||[]).map(function(x){ return '<div class="pdf-newtab-card"><div class="pdf-newtab-glow"></div><div class="pdf-newtab-icon">'+esc(x.icon||'📘')+'</div><div class="pdf-newtab-title">'+esc(x.title)+'</div><div class="pdf-newtab-meta">'+esc(x.meta||D.maker)+'</div><a class="pdf-newtab-btn" href="'+esc(x.url)+'" target="_blank" rel="noopener">Open ↗</a></div>'; }).join('');
    document.getElementById(s+'Manuals').innerHTML = mh || '<div style="padding:30px;color:var(--t3,#888)">No manuals added yet.</div>';
    if (D.notebook){ document.getElementById(s+'TabChat').style.display=''; document.getElementById(s+'AiLink').href=D.notebook; }
    // parts list
    dgState[s].filtered=parts.slice(); dgFilterParts(s);
    var tb=document.querySelector('#view'+id+' .toolbar'); if (tb && typeof spToolbarA==='function'){ try{ spToolbarA(tb); }catch(e){} }
    // PPM: the manufacturer's official form, stamped at the saved tick positions
    var wrap=document.getElementById(s+'PpmWrap');
    if (D.ppm && D.ppm.url && D.ppm.rows && D.ppm.rows.length){
      CHK_REG[s+'_ppm']={device:D.label, title:D.ppm.title||'Preventive Maintenance', acc:m.acc||'#2a417b', fields:D.ppm.fields||[], sections:D.ppm.sections};
      CHK_COORDS[s+'_ppm']={url:D.ppm.url, pw:D.ppm.pw, ph:D.ppm.ph, cs:D.ppm.cs||10, rows:D.ppm.rows, fields:D.ppm.fieldCoords||[]};
      chkInit(s+'_ppm', s+'PpmWrap');
    } else {
      var man=D.manuals&&D.manuals[0];
      wrap.innerHTML='<div class="pdf-newtab-wrap" style="display:flex;justify-content:center"><div class="pdf-newtab-card"><div class="pdf-newtab-glow"></div><div class="pdf-newtab-icon">📋</div>'+
        '<div class="pdf-newtab-title">Official PM checklist not added yet</div><div class="pdf-newtab-meta">'+esc(D.maker)+' · '+esc(D.label)+'</div>'+
        (man?'<a class="pdf-newtab-btn" href="'+esc(man.url)+'" target="_blank" rel="noopener">Open service manual ↗</a>':'')+
        '<div class="pdf-newtab-hint">Use the maintenance section of the service manual until the PM form is added</div></div></div>';
    }
    STATE[s].inited=true;
    if (typeof initScrollTopBtns==='function') try{ initScrollTopBtns(); }catch(e){}
  }catch(e){
    m._init=false;
    var pl=document.getElementById(s+'PList'); if (pl) pl.innerHTML='<div style="padding:30px;text-align:center;color:#c0392b">Could not load this device ('+esc(e.message)+'). Check your connection and reopen it.</div>';
  }
};

/* ═══════════════ 2. GitHub (publishing) ═══════════════ */
async function gh(path, opt){
  opt=opt||{};
  var r=await fetch('https://api.github.com/repos/'+REPO.owner+'/'+REPO.repo+path, {method:opt.method||'GET',
    headers:{'Authorization':'Bearer '+token(),'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},
    body:opt.body?JSON.stringify(opt.body):undefined});
  if (opt.allow404 && r.status===404) return null;
  if (!r.ok){ var t=''; try{ t=(await r.json()).message||''; }catch(e){} throw new Error('GitHub '+r.status+(t?': '+t:'')); }
  return r.status===204?null:r.json();
}
function b64FromBuf(buf){ var u=new Uint8Array(buf), s='', CH=0x8000; for (var i=0;i<u.length;i+=CH) s+=String.fromCharCode.apply(null,u.subarray(i,i+CH)); return btoa(s); }
function b64FromText(t){ return b64FromBuf(new TextEncoder().encode(t)); }
async function readIndex(){
  var f=await gh('/contents/devices/index.json?ref='+REPO.branch,{allow404:true});
  if (!f) return [];
  try{ return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\s/g,'')),function(c){return c.charCodeAt(0);}))); }catch(e){ return []; }
}
/* files: [{path, b64}] -> one commit on the branch */
async function commitFiles(files, message, onStep){
  var ref=await gh('/git/ref/heads/'+REPO.branch), head=ref.object.sha;
  var cm=await gh('/git/commits/'+head), tree=[];
  for (var i=0;i<files.length;i++){
    onStep && onStep('Uploading '+(i+1)+' of '+files.length+': '+files[i].path.split('/').pop());
    var b=await gh('/git/blobs',{method:'POST',body:{content:files[i].b64,encoding:'base64'}});
    tree.push({path:files[i].path, mode:'100644', type:'blob', sha:b.sha});
  }
  onStep && onStep('Saving…');
  var t=await gh('/git/trees',{method:'POST',body:{base_tree:cm.tree.sha, tree:tree}});
  var c=await gh('/git/commits',{method:'POST',body:{message:message, tree:t.sha, parents:[head]}});
  await gh('/git/refs/heads/'+REPO.branch,{method:'PATCH',body:{sha:c.sha}});
  return c.sha;
}

/* ═══════════════ 3. Helpers: libraries, images ═══════════════ */
var libs={};
function loadLib(url, test){
  if (test()) return Promise.resolve();
  if (!libs[url]) libs[url]=new Promise(function(res,rej){ var s=document.createElement('script'); s.src=url; s.onload=function(){res();}; s.onerror=function(){ delete libs[url]; rej(new Error('Could not load '+url.split('/').pop()+' (check internet)')); }; document.head.appendChild(s); });
  return libs[url];
}
var needXLSX=function(){ return loadLib('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',function(){return !!window.XLSX;}); };
var needZip=function(){ return loadLib('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',function(){return !!window.JSZip;}); };
function blobToImg(blob){ return new Promise(function(res,rej){ var u=URL.createObjectURL(blob), im=new Image(); im.onload=function(){ res(im); setTimeout(function(){URL.revokeObjectURL(u);},1000); }; im.onerror=function(){ URL.revokeObjectURL(u); rej(new Error('bad image')); }; im.src=u; }); }
/* any image -> JPEG (max side px) as base64, white background */
async function toJpegB64(blob, max){
  var im=await blobToImg(blob), w=im.naturalWidth, h=im.naturalHeight, k=Math.min(1,(max||900)/Math.max(w,h));
  var c=document.createElement('canvas'); c.width=Math.max(1,Math.round(w*k)); c.height=Math.max(1,Math.round(h*k));
  var g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,c.width,c.height); g.drawImage(im,0,0,c.width,c.height);
  return c.toDataURL('image/jpeg',0.86).split(',')[1];
}
async function toPngB64(blob, max){
  var im=await blobToImg(blob), w=im.naturalWidth, h=im.naturalHeight, k=Math.min(1,(max||300)/Math.max(w,h));
  var c=document.createElement('canvas'); c.width=Math.max(1,Math.round(w*k)); c.height=Math.max(1,Math.round(h*k));
  c.getContext('2d').drawImage(im,0,0,c.width,c.height); return c.toDataURL('image/png').split(',')[1];
}
function fileBuf(f){ return f.arrayBuffer(); }

/* ═══════════════ 4. Parts from Excel / CSV ═══════════════ */
var GUESS = {
  code:/^(part\s*(no|number|#|code)|p\/?n|code|sap|item\s*(no|code|number)|material|article|ref|catalog|cat\.?\s*no|order\s*(no|code))/i,
  description:/(desc|name|part\s*name|item\s*name|designation|title)/i,
  type:/(category|module|type|group|section|assembly|class)/i
};
async function readSheet(file){
  await needXLSX();
  var buf=await fileBuf(file), wb=XLSX.read(buf,{type:'array'}), sh=wb.Sheets[wb.SheetNames[0]];
  var rows=XLSX.utils.sheet_to_json(sh,{header:1,raw:false,defval:'',blankrows:true});
  var r0=sh['!ref'] ? XLSX.utils.decode_range(sh['!ref']).s.r : 0;
  // header row = first row with at least 2 non-empty cells within the first 15 rows, preferring one matching our guesses
  var hi=0, best=-1;
  for (var i=0;i<Math.min(15,rows.length);i++){
    var cells=rows[i].map(function(c){return String(c).trim();}), filled=cells.filter(Boolean).length;
    var score=filled>=2 ? (cells.some(function(c){return GUESS.code.test(c);})?5:0)+(cells.some(function(c){return GUESS.description.test(c);})?5:0)+filled*0.1 : -1;
    if (score>best){ best=score; hi=i; }
  }
  var head=rows[hi].map(function(c,i){ return String(c).trim()||('Column '+(i+1)); });
  var images={};
  if (/\.xlsx$/i.test(file.name)){ try{ images=await xlsxImages(buf, wb.SheetNames[0]); }catch(e){ console.warn('xlsx images',e); } }
  return {head:head, headerRow:hi, rows:rows.slice(hi+1).map(function(r,k){ return {cells:r, sheetRow:r0+hi+1+k}; }), images:images};
}
/* resolve a relationship target ("../media/a.png", "/xl/media/a.png", "media/a.png") against the folder of the part that uses it */
function zpath(baseDir, target){
  if (target.charAt(0)==='/') return target.slice(1);
  var parts=baseDir.split('/').filter(Boolean);
  target.split('/').forEach(function(t){ if (t==='..') parts.pop(); else if (t && t!=='.') parts.push(t); });
  return parts.join('/');
}
/* pictures placed in the sheet -> {sheetRowIndex(0-based): Blob} */
async function xlsxImages(buf, sheetName){
  await needZip();
  var z=await JSZip.loadAsync(buf), P=new DOMParser(), out={};
  var wbx=P.parseFromString(await z.file('xl/workbook.xml').async('string'),'application/xml');
  var wrels=P.parseFromString(await z.file('xl/_rels/workbook.xml.rels').async('string'),'application/xml');
  var sheetEl=Array.prototype.filter.call(wbx.getElementsByTagName('sheet'),function(s){ return s.getAttribute('name')===sheetName; })[0];
  var rid=sheetEl && (sheetEl.getAttribute('r:id')||sheetEl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id'));
  var target=null; Array.prototype.forEach.call(wrels.getElementsByTagName('Relationship'),function(r){ if(r.getAttribute('Id')===rid) target=r.getAttribute('Target'); });
  if (!target) return out;
  var sheetPath=zpath('xl', target), sp=sheetPath.split('/'), sheetFile=sp.pop();
  var srelsF=z.file(sp.join('/')+'/_rels/'+sheetFile+'.rels'); if (!srelsF) return out;
  var srels=P.parseFromString(await srelsF.async('string'),'application/xml');
  var drawings=[]; Array.prototype.forEach.call(srels.getElementsByTagName('Relationship'),function(r){ if(/drawing$/.test(r.getAttribute('Type'))) drawings.push(r.getAttribute('Target')); });
  for (var d=0; d<drawings.length; d++){
    var dp=zpath(sp.join('/'), drawings[d]), dps=dp.split('/'), df=dps.pop();
    var dx=P.parseFromString(await z.file(dp).async('string'),'application/xml');
    var drF=z.file(dps.join('/')+'/_rels/'+df+'.rels'); if (!drF) continue;
    var dr=P.parseFromString(await drF.async('string'),'application/xml'), media={};
    Array.prototype.forEach.call(dr.getElementsByTagName('Relationship'),function(r){ media[r.getAttribute('Id')]=zpath(dps.join('/'), r.getAttribute('Target')); });
    var anchors=[].concat(Array.prototype.slice.call(dx.getElementsByTagNameNS('*','twoCellAnchor')), Array.prototype.slice.call(dx.getElementsByTagNameNS('*','oneCellAnchor')));
    for (var a=0;a<anchors.length;a++){
      var from=anchors[a].getElementsByTagNameNS('*','from')[0], blip=anchors[a].getElementsByTagNameNS('*','blip')[0];
      if (!from || !blip) continue;
      var row=parseInt(from.getElementsByTagNameNS('*','row')[0].textContent,10);
      var emb=blip.getAttribute('r:embed')||blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','embed');
      var mf=media[emb] && z.file(media[emb]); if (!mf || out[row]) continue;
      var ext=(media[emb].split('.').pop()||'png').toLowerCase(); if (!/^(png|jpe?g|gif|bmp|webp)$/.test(ext)) continue;
      out[row]=new Blob([await mf.async('arraybuffer')],{type:'image/'+(ext==='jpg'?'jpeg':ext)});
    }
  }
  return out;
}
/* zip of photos named by part code -> {normalisedCode: Blob} */
async function zipPhotos(file){
  await needZip(); var z=await JSZip.loadAsync(await fileBuf(file)), out={}, names=Object.keys(z.files);
  for (var i=0;i<names.length;i++){ var n=names[i]; if (z.files[n].dir || !/\.(png|jpe?g|webp|gif|bmp)$/i.test(n)) continue;
    var base=n.split('/').pop().replace(/\.[^.]+$/,''); var ext=n.split('.').pop().toLowerCase();
    out[normCode(base)]=new Blob([await z.files[n].async('arraybuffer')],{type:'image/'+(ext==='jpg'?'jpeg':ext)}); }
  return out;
}
function normCode(s){ return String(s||'').toLowerCase().replace(/[^a-z0-9]/g,''); }

/* ═══════════════ 5. Official PM form: find the checkboxes ═══════════════ */
async function pdfDoc(buf){ return pdfjsLib.getDocument({data:new Uint8Array(buf.slice?buf.slice(0):buf)}).promise; }
function mul(m,n){ return [m[0]*n[0]+m[2]*n[1], m[1]*n[0]+m[3]*n[1], m[0]*n[2]+m[2]*n[3], m[1]*n[2]+m[3]*n[3], m[0]*n[4]+m[2]*n[5]+m[4], m[1]*n[4]+m[3]*n[5]+m[5]]; }
function apply(m,x,y){ return [m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5]]; }
/* vector forms: small squares drawn as rectangles or 4-line paths */
async function vectorBoxes(page){
  var ops=await page.getOperatorList(), O=pdfjsLib.OPS, ctm=[1,0,0,1,0,0], stack=[], out=[], pend=[];
  var STROKE=[O.stroke,O.closeStroke,O.fillStroke,O.eoFillStroke,O.closeFillStroke,O.closeEOFillStroke];
  var PAINT=STROKE.concat([O.fill,O.eoFill,O.endPath]);
  function addBox(x0,y0,x1,y1){
    var a=apply(ctm,x0,y0), b=apply(ctm,x1,y1), w=Math.abs(b[0]-a[0]), h=Math.abs(b[1]-a[1]);
    if (w>=4 && w<=22 && h>=4 && h<=22 && Math.abs(w-h)<=Math.max(1.5,w*0.18)) pend.push({x:(a[0]+b[0])/2, y:(a[1]+b[1])/2, s:(w+h)/2});
  }
  for (var i=0;i<ops.fnArray.length;i++){
    var fn=ops.fnArray[i], ar=ops.argsArray[i];
    if (PAINT.indexOf(fn)>=0){ if (STROKE.indexOf(fn)>=0) out=out.concat(pend); pend=[]; continue; }
    if (fn===O.save) stack.push(ctm.slice());
    else if (fn===O.restore) ctm=stack.pop()||[1,0,0,1,0,0];
    else if (fn===O.transform) ctm=mul(ctm,ar);
    else if (fn===O.rectangle) addBox(ar[0],ar[1],ar[0]+ar[2],ar[1]+ar[3]);
    else if (fn===O.constructPath){
      var sub=ar[0], co=ar[1], k=0, pts=[];
      for (var j=0;j<sub.length;j++){
        var op=sub[j];
        if (op===O.rectangle){ addBox(co[k],co[k+1],co[k]+co[k+2],co[k+1]+co[k+3]); k+=4; }
        else if (op===O.moveTo){ pts=[[co[k],co[k+1]]]; k+=2; }
        else if (op===O.lineTo){ pts.push([co[k],co[k+1]]); k+=2;
          if (pts.length===5 || pts.length===4){ var xs=pts.map(function(p){return p[0];}), ys=pts.map(function(p){return p[1];});
            var axis=pts.every(function(p,q){ if(!q) return true; var pr=pts[q-1]; return Math.abs(p[0]-pr[0])<0.6||Math.abs(p[1]-pr[1])<0.6; });
            if (axis && (pts.length===5 ? (Math.abs(pts[4][0]-pts[0][0])<0.6&&Math.abs(pts[4][1]-pts[0][1])<0.6) : true))
              addBox(Math.min.apply(null,xs),Math.min.apply(null,ys),Math.max.apply(null,xs),Math.max.apply(null,ys)); } }
        else if (op===O.curveTo){ k+=6; } else if (op===O.curveTo2||op===O.curveTo3){ k+=4; }
        else if (op===O.closePath){ if (pts.length===4){ var xs2=pts.map(function(p){return p[0];}), ys2=pts.map(function(p){return p[1];}); addBox(Math.min.apply(null,xs2),Math.min.apply(null,ys2),Math.max.apply(null,xs2),Math.max.apply(null,ys2)); } pts=[]; }
      }
    }
  }
  return columnsOnly(dedupe(out));
}
/* scanned forms: hollow dark squares on the rendered page */
function inkMap(canvas, thr){
  var W=canvas.width, H=canvas.height, d=canvas.getContext('2d').getImageData(0,0,W,H).data, ink=new Uint8Array(W*H);
  for (var i=0;i<W*H;i++){ var p=i*4; ink[i]=(0.299*d[p]+0.587*d[p+1]+0.114*d[p+2])<thr?1:0; }
  return ink;
}
/* long straight lines (table rules) on a rendered page: [{y,x0,x1}] and [{x,y0,y1}] in canvas px */
function ruleLines(ink, W, H, L){
  var hs=[], vs=[], x, y, s, last, G=3;
  // a line pixel is thin: not ink on both sides (so shaded header bands are not mistaken for lines)
  for (y=0;y<H;y++){ s=-1; last=-1; for (x=0;x<=W;x++){ var on=x<W&&ink[y*W+x]&&!(y>=4&&y<H-4&&ink[(y-4)*W+x]&&ink[(y+4)*W+x]); if (on){ if(s<0)s=x; last=x; } else if (s>=0&&(x>=W||x-last>G)){ if (last-s+1>=L) hs.push({y:y,x0:s,x1:last}); s=-1; } } }
  for (x=0;x<W;x++){ s=-1; last=-1; for (y=0;y<=H;y++){ var on2=y<H&&ink[y*W+x]&&!(x>=4&&x<W-4&&ink[y*W+x-4]&&ink[y*W+x+4]); if (on2){ if(s<0)s=y; last=y; } else if (s>=0&&(y>=H||y-last>G)){ if (last-s+1>=L) vs.push({x:x,y0:s,y1:last}); s=-1; } } }
  // merge the rows/columns of one thick line
  function merge(a, k, lo, hi){ a.sort(function(p,q){ return p[k]-q[k] || p[lo]-q[lo]; }); var out=[];
    a.forEach(function(l){ var m=out.filter(function(o){ return l[k]-o.e<=2 && l[lo]<=o[hi]+6 && l[hi]>=o[lo]-6; })[0];
      if (m){ m.e=l[k]; m[lo]=Math.min(m[lo],l[lo]); m[hi]=Math.max(m[hi],l[hi]); m.c=(m.b+m.e)/2; } else { var n={b:l[k],e:l[k],c:l[k]}; n[lo]=l[lo]; n[hi]=l[hi]; out.push(n); } });
    return out; }
  return {h:merge(hs,'y','x0','x1').map(function(o){ return {y:o.c,x0:o.x0,x1:o.x1,t:o.e-o.b+1}; }), v:merge(vs,'x','y0','y1').map(function(o){ return {x:o.c,y0:o.y0,y1:o.y1,t:o.e-o.b+1}; })};
}
function imageBoxes(canvas, vp){
  var W=canvas.width, H=canvas.height, ink=inkMap(canvas,215), i;   // scanned box lines are often light grey
  // erase table rules so a box touching a rule is still a separate shape
  var R=ruleLines(ink, W, H, Math.round(30*vp.scale));
  R.h.forEach(function(l){ for (var y=Math.round(l.y-l.t/2-1);y<=Math.round(l.y+l.t/2+1);y++) if (y>=0&&y<H) for (var x=l.x0;x<=l.x1;x++) ink[y*W+x]=0; });
  R.v.forEach(function(l){ for (var x=Math.round(l.x-l.t/2-1);x<=Math.round(l.x+l.t/2+1);x++) if (x>=0&&x<W) for (var y=l.y0;y<=l.y1;y++) ink[y*W+x]=0; });
  var seen=new Uint8Array(W*H), out=[], stk=[], minS=Math.round(4*vp.scale), maxS=Math.round(22*vp.scale);
  for (var y0=0;y0<H;y0++) for (var x0=0;x0<W;x0++){
    var idx=y0*W+x0; if (!ink[idx]||seen[idx]) continue;
    var x1=x0,x2=x0,y1=y0,y2=y0,n=0; stk.length=0; stk.push(idx); seen[idx]=1;
    while (stk.length){ var c=stk.pop(), cx=c%W, cy=(c-cx)/W; n++;
      if (cx<x1)x1=cx; if (cx>x2)x2=cx; if (cy<y1)y1=cy; if (cy>y2)y2=cy;
      if (n>maxS*maxS*2) break;
      var nb=[c-1,c+1,c-W,c+W]; for (var q=0;q<4;q++){ var e=nb[q]; if (e>=0&&e<W*H&&ink[e]&&!seen[e]&&Math.abs((e%W)-cx)<=1){ seen[e]=1; stk.push(e); } } }
    var w=x2-x1+1, h=y2-y1+1;
    if (w<minS||h<minS||w>maxS||h>maxS||Math.abs(w-h)>Math.max(3,w*0.2)) continue;
    var fill=n/(w*h); if (fill>0.55||fill<0.12) continue;                         // hollow outline, not a letter blob
    var inner=0, tot=0; for (var yy=y1+Math.round(h*0.3); yy<=y2-Math.round(h*0.3); yy++) for (var xx=x1+Math.round(w*0.3); xx<=x2-Math.round(w*0.3); xx++){ tot++; inner+=ink[yy*W+xx]; }
    if (tot && inner/tot>0.15) continue;                                         // must be empty inside
    var side=function(x0,y0,x1,y1){ var n2=0,t2=0; for (var yy2=y0;yy2<=y1;yy2++) for (var xx2=x0;xx2<=x1;xx2++){ t2++; n2+=ink[yy2*W+xx2]; } return t2?n2/t2:0; };
    // four straight sides (letters like o, n, D fail this): the best line near each edge is mostly ink, corners included
    var edge=function(horiz, from, to){ var best=0; for (var k=from;k<=to;k++){ var n2=0,t2=0;
        if (horiz) for (var xx2=x1+1;xx2<x2;xx2++){ t2++; n2+=ink[k*W+xx2]; } else for (var yy2=y1+1;yy2<y2;yy2++){ t2++; n2+=ink[yy2*W+k]; }
        if (t2 && n2/t2>best) best=n2/t2; } return best; };
    var e2=Math.max(1,Math.round(w*0.15));
    if (edge(true,y1,y1+e2)<0.75 || edge(true,y2-e2,y2)<0.75 || edge(false,x1,x1+e2)<0.75 || edge(false,x2-e2,x2)<0.75) continue;
    var a=vp.convertToPdfPoint(x1,y1), b=vp.convertToPdfPoint(x2+1,y2+1);
    out.push({x:(a[0]+b[0])/2, y:(a[1]+b[1])/2, s:Math.abs(b[0]-a[0])});
  }
  return columnsOnly(dedupe(out));
}
/* real tick boxes line up in columns and share one size; stray letters do not */
function columnsOnly(b){
  var groups=[];
  b.forEach(function(q){ var g=groups.filter(function(g){ return Math.abs(g.x-q.x)<3; })[0]; if (g){ g.m.push(q); } else groups.push({x:q.x, m:[q]}); });
  var out=[];
  groups.forEach(function(g){ if (g.m.length<3) return; var ss=g.m.map(function(q){return q.s;}).sort(function(a,c){return a-c;}), med=ss[Math.floor(ss.length/2)];
    g.m.forEach(function(q){ if (Math.abs(q.s-med)<=Math.max(1.2,med*0.3)) out.push(q); }); });
  return out;
}
/* Table forms (tick goes in a "Check" column, no boxes): from a point inside the
   column's header cell, every cell below it in that column, until the table ends. */
async function pageAnalysis(page){
  var vp=page.getViewport({scale:2}), c=document.createElement('canvas'); c.width=Math.round(vp.width); c.height=Math.round(vp.height);
  var g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,c.width,c.height); await page.render({canvasContext:g, viewport:vp}).promise;
  var ink=inkMap(c,215), R=ruleLines(ink, c.width, c.height, Math.round(14*vp.scale));   // thin grey table lines count too
  return {vp:vp, canvas:c, h:R.h, v:R.v};
}
function columnCells(A, pdfX, pdfY){
  var q=A.vp.convertToViewportPoint(pdfX,pdfY), tx=q[0], ty=q[1], tol=4, below=24*A.vp.scale;
  var spans=function(l,y){ return l.y0-below<=y && l.y1+tol>=y; };   // a shaded header can hide the top of the column lines
  var left=A.v.filter(function(l){ return l.x<tx && spans(l,ty); }).sort(function(a,b){ return b.x-a.x; })[0];
  var right=A.v.filter(function(l){ return l.x>tx && spans(l,ty); }).sort(function(a,b){ return a.x-b.x; })[0];
  if (!left || !right) return [];
  var xL=left.x, xR=right.x, yEnd=Math.min(left.y1,right.y1)+tol;
  var hl=A.h.filter(function(l){ return l.x0<=xL+tol*2 && l.x1>=xR-tol*2 && l.y<=yEnd; }).map(function(l){ return l.y; }).sort(function(a,b){ return a-b; });
  var ys=[]; hl.forEach(function(y){ if (!ys.length || y-ys[ys.length-1]>6) ys.push(y); });
  var start=ys.filter(function(y){ return y>ty; })[0]; if (start==null) return [];
  var out=[], i=ys.indexOf(start), minH=8*A.vp.scale/2;
  for (; i<ys.length-1; i++){
    var a=ys[i], b=ys[i+1]; if (b-a<minH) continue;
    if (b>yEnd) break;
    var p=A.vp.convertToPdfPoint((xL+xR)/2,(a+b)/2), p2=A.vp.convertToPdfPoint(xL,a), p3=A.vp.convertToPdfPoint(xR,b);
    out.push({x:+p[0].toFixed(1), y:+p[1].toFixed(1), s:Math.min(Math.abs(p3[1]-p2[1]), Math.abs(p3[0]-p2[0])), cell:{x0:Math.min(p2[0],p3[0]), x1:Math.max(p2[0],p3[0]), y0:Math.min(p2[1],p3[1]), y1:Math.max(p2[1],p3[1])}});
  }
  return out;
}
/* row label for a table cell: the text in the same row, left of the column */
function rowLabel(cell, items){
  var row=items.filter(function(t){ return t.y>cell.cell.y0-1 && t.y<cell.cell.y1+1 && t.x+t.w<=cell.cell.x0+2; }).sort(function(a,b){ return Math.abs(b.y-a.y)>3 ? b.y-a.y : a.x-b.x; });
  var txt=row.map(function(t){ return t.s; }).join(' ').replace(/^\s*\d+\s*[.)]?\s+/,'');
  return plain(txt).slice(0,160);
}
var HEADER_RE=/^(check(ed)?(\s*\/\s*done)?|done|action|ok|pass|result|tick|status|\u2713)$/i;
function dedupe(b){ var out=[]; b.forEach(function(q){ if (!out.some(function(o){ return Math.abs(o.x-q.x)<2.5 && Math.abs(o.y-q.y)<2.5; })) out.push(q); }); return out; }
/* text to the right of a box on the same line = its label */
function labelFor(box, items){
  var line=items.filter(function(t){ return Math.abs(t.y-box.y) < Math.max(5,box.s*0.8); });
  var right=line.filter(function(t){ return t.x > box.x + box.s*0.3; }).sort(function(a,b){return a.x-b.x;});
  var take=[], lastX=null;
  right.forEach(function(t){ if (lastX!==null && t.x-lastX>60) return; if (take.length && t.x-lastX>60) return; take.push(t.s); lastX=t.x+t.w; });
  if (!take.length){ var left=line.filter(function(t){ return t.x+t.w < box.x; }).sort(function(a,b){return b.x-a.x;}); var lx=null;
    left.forEach(function(t){ if (lx!==null && lx-(t.x+t.w)>40) return; take.unshift(t.s); lx=t.x; }); }
  return plain(take.join(' ')).slice(0,160);
}

/* ═══════════════ 6. The wizard ═══════════════ */
var W=null; // wizard state
var STEPS=['Device','Manuals','Spare parts','PPM form','Publish'];
function newState(){ return {step:0, slug:'', edit:false, label:'', maker:'', makerNew:false, makerSub:'', makerAcc:'#2a417b', makerLogo:null, model:'', sub:'', acc:'#2a417b',
  photo:null, photoUrl:'', notebook:'', manuals:[], parts:[], sheet:null, map:{code:-1,description:-1,type:-1}, ppm:{file:null, url:'', title:'Preventive Maintenance', boxes:[], labels:[], secStart:{}, fields:[], cs:10, pages:0, pw:0, ph:0, none:false}}; }

function css(){
  if (document.getElementById('adwzCss')) return;
  var s=document.createElement('style'); s.id='adwzCss';
  s.textContent='#adwz{position:fixed;inset:0;z-index:99990;background:rgba(10,15,30,.55);display:flex;align-items:center;justify-content:center;padding:12px}'+
  '#adwz .wz{background:var(--bg2,#fff);color:var(--t1,#111);width:min(980px,100%);max-height:96vh;border-radius:16px;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.35);overflow:hidden;font-size:14px}'+
  '#adwz .wz-h{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--b1,#e5e7eb)}#adwz .wz-h b{font-size:16px;flex:1}'+
  '#adwz .wz-x{border:0;background:transparent;font-size:22px;cursor:pointer;color:inherit}'+
  '#adwz .wz-steps{display:flex;gap:6px;padding:10px 18px;overflow-x:auto;border-bottom:1px solid var(--b1,#e5e7eb)}#adwz .wz-steps span{padding:5px 11px;border-radius:999px;background:var(--bg3,#f1f3f7);font-size:12px;white-space:nowrap;color:var(--t3,#666)}#adwz .wz-steps span.on{background:var(--blue,#2563eb);color:#fff}#adwz .wz-steps span.ok{color:var(--t1,#111)}'+
  '#adwz .wz-b{padding:16px 18px;overflow:auto;flex:1}#adwz .wz-f{display:flex;gap:8px;justify-content:space-between;padding:12px 18px;border-top:1px solid var(--b1,#e5e7eb)}'+
  '#adwz label{display:block;font-size:12px;font-weight:600;color:var(--t2,#444);margin:10px 0 4px}#adwz input[type=text],#adwz input[type=password],#adwz input[type=url],#adwz select,#adwz textarea{width:100%;box-sizing:border-box;padding:9px 10px;border:1px solid var(--b3,#cfd4dc);border-radius:9px;background:var(--bg1,#fff);color:inherit;font:inherit}'+
  '#adwz .row2{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media(max-width:640px){#adwz .row2{grid-template-columns:1fr}}'+
  '#adwz .btn{padding:9px 16px;border-radius:9px;border:1px solid var(--b3,#cfd4dc);background:var(--bg3,#f4f5f8);color:inherit;cursor:pointer;font:inherit;font-weight:600}#adwz .btn.pri{background:var(--blue,#2563eb);border-color:var(--blue,#2563eb);color:#fff}#adwz .btn:disabled{opacity:.5;cursor:default}#adwz .btn.sm{padding:5px 10px;font-size:12px}#adwz .btn.red{color:#c0392b}'+
  '#adwz .note{font-size:12px;color:var(--t3,#666);margin-top:6px;line-height:1.45}#adwz .warn{background:#fff7e6;color:#8a5a00;border:1px solid #f3d49b;padding:9px 11px;border-radius:9px;margin:10px 0;font-size:13px}#adwz .err{background:#fdecea;color:#a1271b;border:1px solid #f5c2bd;padding:9px 11px;border-radius:9px;margin:10px 0;font-size:13px}#adwz .okb{background:#e8f7ee;color:#17663a;border:1px solid #b9e4c9;padding:9px 11px;border-radius:9px;margin:10px 0;font-size:13px}'+
  '#adwz table{width:100%;border-collapse:collapse;font-size:12.5px}#adwz td,#adwz th{border-bottom:1px solid var(--b1,#eceef2);padding:5px 6px;text-align:left;vertical-align:middle}#adwz td input{padding:5px 6px!important;font-size:12.5px!important}#adwz .thumb{width:40px;height:40px;object-fit:cover;border-radius:6px;background:var(--bg3,#eee);display:block}'+
  '#adwz .pg{position:relative;display:inline-block;max-width:100%;border:1px solid var(--b1,#ddd);border-radius:6px;overflow:hidden;cursor:crosshair}#adwz .pg canvas{display:block;max-width:100%;height:auto}#adwz .mk{position:absolute;border:2px solid #16a34a;background:rgba(22,163,74,.18);border-radius:3px;transform:translate(-50%,-50%);pointer-events:none}#adwz .fk{position:absolute;transform:translate(0,-100%);background:#2563eb;color:#fff;font-size:10px;padding:1px 4px;border-radius:3px;pointer-events:none;white-space:nowrap}'+
  '#adwz .seg{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}#adwz .seg .btn.on{background:var(--blue,#2563eb);color:#fff;border-color:var(--blue,#2563eb)}#adwz .list-dev{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--b1,#eee)}#adwz .list-dev b{flex:1}';
  document.head.appendChild(s);
}
function shell(){
  css(); var o=document.getElementById('adwz'); if (o) o.remove();
  o=document.createElement('div'); o.id='adwz';
  o.innerHTML='<div class="wz" role="dialog" aria-label="Add device"><div class="wz-h"><b id="wzTitle">Add device</b><button class="wz-x" aria-label="Close" id="wzClose">×</button></div><div class="wz-steps" id="wzSteps"></div><div class="wz-b" id="wzBody"></div><div class="wz-f" id="wzFoot"></div></div>';
  document.body.appendChild(o);
  o.querySelector('#wzClose').onclick=function(){ if (!W || confirm('Close the form? Anything not published will be lost.')) closeWz(); };
  return o;
}
function closeWz(){ var o=document.getElementById('adwz'); if (o) o.remove(); W=null; if (location.hash==='#add-device') history.replaceState(null,'',location.pathname+location.search); }
function $(id){ return document.getElementById(id); }
function body(h){ $('wzBody').innerHTML=h; $('wzBody').scrollTop=0; }
function foot(left, right){ $('wzFoot').innerHTML='<div>'+(left||'')+'</div><div style="display:flex;gap:8px">'+(right||'')+'</div>'; }
function steps(){ $('wzSteps').innerHTML=STEPS.map(function(s,i){ return '<span class="'+(i===W.step?'on':i<W.step?'ok':'')+'">'+(i+1)+'. '+s+'</span>'; }).join(''); $('wzSteps').style.display=''; }

window.spAddDevState=function(){ return W; };   // for troubleshooting
window.spAddDevFns={pageAnalysis:pageAnalysis, columnCells:columnCells, imageBoxes:imageBoxes, vectorBoxes:vectorBoxes, pdfDoc:pdfDoc};
window.spAddDeviceOpen=function(){ shell(); if (!token()) return showToken(); showStart(); };

function showToken(err){
  $('wzTitle').textContent='Add device — connect GitHub'; $('wzSteps').style.display='none';
  body((err?'<div class="err">'+esc(err)+'</div>':'')+
    '<p>New devices are saved straight into your ServicePal repository (<b>'+REPO.owner+'/'+REPO.repo+'</b>). Paste a GitHub access key once; it is kept only on this phone or computer.</p>'+
    '<label>GitHub access key</label><input type="password" id="wzTok" autocomplete="off" placeholder="github_pat_…">'+
    '<div class="note">How to get one: GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token. Repository access: only <b>'+REPO.repo+'</b>. Permissions: <b>Contents: Read and write</b>.</div>');
  foot('', '<button class="btn pri" id="wzTokOk">Connect</button>');
  $('wzTokOk').onclick=async function(){
    var t=$('wzTok').value.trim(); if (!t) return;
    try{ localStorage.setItem(TOKEN_KEY,t); }catch(e){}
    this.disabled=true; this.textContent='Checking…';
    try{ var r=await gh(''); if (!r.permissions || !r.permissions.push) throw new Error('This key cannot save to the repository (needs Contents: Read and write).'); adminButton(); showStart(); }
    catch(e){ try{ localStorage.removeItem(TOKEN_KEY); }catch(x){} showToken(e.message); }
  };
}

async function showStart(){
  $('wzTitle').textContent='Add device'; $('wzSteps').style.display='none';
  body('<p>Add a new device, or change one you added before. Your built-in devices are not affected.</p><div id="wzList" class="note">Loading your added devices…</div>');
  foot('<button class="btn sm" id="wzDisc">Disconnect GitHub</button>', '<button class="btn pri" id="wzNew">＋ New device</button>');
  $('wzNew').onclick=function(){ W=newState(); stepDevice(); };
  $('wzDisc').onclick=function(){ if (confirm('Remove the GitHub key from this device? The Add device button will be hidden here.')){ try{ localStorage.removeItem(TOKEN_KEY); }catch(e){} adminButton(); closeWz(); } };
  try{
    var list=await readIndex();
    $('wzList').innerHTML = list.length ? '<label>Devices you added</label>'+list.map(function(m){ return '<div class="list-dev"><b>'+esc(m.label)+'</b><span class="note" style="margin:0">'+esc(m.maker)+'</span><button class="btn sm" data-ed="'+esc(m.slug)+'">Edit</button><button class="btn sm red" data-rm="'+esc(m.slug)+'">Remove</button></div>'; }).join('') : 'No devices added yet.';
    Array.prototype.forEach.call($('wzList').querySelectorAll('[data-ed]'),function(b){ b.onclick=function(){ editDevice(b.getAttribute('data-ed')); }; });
    Array.prototype.forEach.call($('wzList').querySelectorAll('[data-rm]'),function(b){ b.onclick=function(){ removeDevice(b.getAttribute('data-rm')); }; });
  }catch(e){ $('wzList').innerHTML='<div class="err">'+esc(e.message)+'</div>'; }
}

async function removeDevice(slug){
  if (!confirm('Remove this device from ServicePal for everyone? (Its files stay in the repository, so it can be restored.)')) return;
  try{
    var list=(await readIndex()).filter(function(m){ return m.slug!==slug; });
    await commitFiles([{path:'devices/index.json', b64:b64FromText(JSON.stringify(list,null,1))}], 'Remove added device '+slug);
    alert('Removed. It disappears from the app within about 2 minutes.'); showStart();
  }catch(e){ alert('Could not remove: '+e.message); }
}

async function editDevice(slug){
  body('<div class="note">Loading…</div>');
  try{
    var r=await fetch('devices/'+slug+'/device.json?v='+Date.now(),{cache:'no-store'}); if(!r.ok) throw new Error('device file not found on the site yet (wait a minute after publishing)');
    var D=await r.json(), list=await readIndex(), m=list.filter(function(x){return x.slug===slug;})[0]||{};
    W=newState(); W.edit=true; W.slug=slug; W.label=D.label; W.maker=D.maker; W.model=D.model||''; W.sub=m.sub||''; W.acc=m.acc||W.acc; W.photoUrl=m.image||''; W.notebook=D.notebook||'';
    W.makerLogo=null; W.makerLogoUrl=m.makerLogo||''; W.makerSub=m.makerSub||''; W.makerAcc=m.makerAcc||W.acc;
    W.manuals=(D.manuals||[]).map(function(x){ return {url:x.url, title:x.title, meta:x.meta||'', icon:x.icon||'📘'}; });
    W.parts=(D.parts||[]).map(function(p){ return {code:p.code, description:p.description, type:p.type, imageUrl:p.image||''}; });
    if (D.ppm && D.ppm.url){
      W.ppm.url=D.ppm.url; W.ppm.title=D.ppm.title||W.ppm.title; W.ppm.cs=D.ppm.cs||10;
      var ri=0; W.ppm.labels=[]; W.ppm.secStart={};
      (D.ppm.sections||[]).forEach(function(s,si){ (s.rows||[]).forEach(function(row,k){ if (k===0 && (si>0 || s.name!==W.ppm.title)) W.ppm.secStart[ri]=s.name; W.ppm.labels.push(typeof row==='string'?row:row.l); ri++; }); });
      W.ppm.boxes=(D.ppm.rows||[]).map(function(c){ return {p:c[0], x:c[1], y:c[2], s:D.ppm.cs||10}; });
      W.ppm.fields=(D.ppm.fieldCoords||[]).map(function(f){ var l=((D.ppm.fields||[]).filter(function(x){return x.k===f.k;})[0]||{}).l||f.k; return {k:f.k, l:l, p:f.p, x:f.x, y:f.y}; });
    } else W.ppm.none=!!(D.ppm && D.ppm.none);
    stepDevice();
  }catch(e){ body('<div class="err">'+esc(e.message)+'</div>'); foot('<button class="btn" id="wzBk">Back</button>',''); $('wzBk').onclick=showStart; }
}

/* ── step 1: device ── */
function stepDevice(){
  W.step=0; steps(); $('wzTitle').textContent=W.edit?'Edit '+W.label:'Add device';
  var makers=makerNames();
  body('<div class="row2"><div><label>Device name *</label><input type="text" id="wzLabel" value="'+esc(W.label)+'" placeholder="e.g. LIAISON XS"></div>'+
    '<div><label>Model</label><input type="text" id="wzModel" value="'+esc(W.model)+'" placeholder="e.g. XS-2000"></div></div>'+
    '<label>Maker *</label><select id="wzMaker">'+makers.map(function(n){ return '<option'+(n===W.maker?' selected':'')+'>'+esc(n)+'</option>'; }).join('')+'<option value="__new"'+(W.makerNew||(W.maker&&makers.indexOf(W.maker)<0)?' selected':'')+'>＋ New maker…</option></select>'+
    '<div id="wzNewMaker" style="display:none"><div class="row2"><div><label>New maker name *</label><input type="text" id="wzMakerName" value="'+esc(makers.indexOf(W.maker)<0?W.maker:'')+'"></div><div><label>Short description</label><input type="text" id="wzMakerSub" value="'+esc(W.makerSub)+'" placeholder="e.g. Molecular diagnostics"></div></div>'+
      '<div class="row2"><div><label>Maker logo (image)</label><input type="file" id="wzMakerLogo" accept="image/*"></div><div><label>Maker colour</label><input type="color" id="wzMakerAcc" value="'+esc(W.makerAcc)+'"></div></div></div>'+
    '<label>Short description (shown under the name)</label><input type="text" id="wzSub" value="'+esc(W.sub)+'" placeholder="e.g. Immunoassay analyzer">'+
    '<div class="row2"><div><label>Product photo</label><input type="file" id="wzPhoto" accept="image/*">'+(W.photo||W.photoUrl?'<div class="note">✓ photo '+(W.photo?'selected':'saved')+'</div>':'')+'</div>'+
    '<div><label>Device colour</label><input type="color" id="wzAcc" value="'+esc(W.acc)+'"></div></div>'+
    '<label>NotebookLM link (optional, for “Ask AI”)</label><input type="url" id="wzNb" value="'+esc(W.notebook)+'" placeholder="https://notebooklm.google.com/notebook/…">'+
    '<div class="note">Text must be in English (the PDF forms cannot print other scripts).</div><div id="wzErr"></div>');
  function tog(){ $('wzNewMaker').style.display=$('wzMaker').value==='__new'?'':'none'; } $('wzMaker').onchange=tog; tog();
  foot('<button class="btn" id="wzCancel">Cancel</button>','<button class="btn pri" id="wzNext">Next: Manuals →</button>');
  $('wzCancel').onclick=function(){ if (confirm('Cancel? Nothing will be saved.')) closeWz(); };
  $('wzNext').onclick=function(){
    var lab=plain($('wzLabel').value), mk=$('wzMaker').value, err='';
    W.makerNew=(mk==='__new'); W.maker=W.makerNew?plain($('wzMakerName').value):mk;
    if (!lab) err='Enter the device name.'; else if (!W.maker) err='Choose or enter the maker.';
    if (!W.edit && !err){
      var sl=slugify(lab); if (!sl) err='The device name needs some English letters or numbers.';
      else { var base=sl, n=2; while ((typeof DG_REG!=='undefined' && DG_REG[sl] && !(ADD[sl.toUpperCase()])) || document.getElementById('view'+sl.toUpperCase()) || (typeof STATE!=='undefined' && STATE[sl] && !ADD[sl.toUpperCase()])) { sl=base+n; n++; }
        if (ADD[sl.toUpperCase()]) err='A device with this name was already added. Use Edit on it instead (from the first screen).'; W.slug=sl; }
    }
    if (err){ $('wzErr').innerHTML='<div class="err">'+esc(err)+'</div>'; return; }
    W.label=lab; W.model=plain($('wzModel').value); W.sub=plain($('wzSub').value); W.acc=$('wzAcc').value; W.notebook=$('wzNb').value.trim();
    if (W.makerNew){ W.makerSub=plain($('wzMakerSub').value); W.makerAcc=$('wzMakerAcc').value; var lf=$('wzMakerLogo').files[0]; if (lf) W.makerLogo=lf; }
    var pf=$('wzPhoto').files[0]; if (pf) W.photo=pf;
    stepManuals();
  };
}

/* ── step 2: manuals ── */
function stepManuals(){
  W.step=1; steps();
  function row(m,i){ return '<tr><td style="width:34px;font-size:18px">'+esc(m.icon)+'</td><td><input type="text" data-t="'+i+'" value="'+esc(m.title)+'" placeholder="Title"></td><td><input type="text" data-m="'+i+'" value="'+esc(m.meta)+'" placeholder="e.g. Rev C · 2024"></td><td class="note">'+(m.file?(m.file.size/1048576).toFixed(1)+' MB':'saved')+'</td><td><button class="btn sm red" data-x="'+i+'">✕</button></td></tr>'; }
  body('<p>Add the PDF manuals (service manual first — it is also used for the parts’ “Open manual” button).</p><input type="file" id="wzMan" accept="application/pdf,.pdf" multiple>'+
    '<div class="note">Each file must be under 90 MB. Large scanned manuals: ask Claude to compress them first.</div><div id="wzManErr"></div>'+
    '<table style="margin-top:10px"><tbody id="wzManT">'+W.manuals.map(row).join('')+'</tbody></table>');
  function bind(){
    Array.prototype.forEach.call($('wzManT').querySelectorAll('[data-t]'),function(e){ e.oninput=function(){ W.manuals[+e.getAttribute('data-t')].title=e.value; }; });
    Array.prototype.forEach.call($('wzManT').querySelectorAll('[data-m]'),function(e){ e.oninput=function(){ W.manuals[+e.getAttribute('data-m')].meta=e.value; }; });
    Array.prototype.forEach.call($('wzManT').querySelectorAll('[data-x]'),function(e){ e.onclick=function(){ W.manuals.splice(+e.getAttribute('data-x'),1); stepManuals(); }; });
  }
  bind();
  $('wzMan').onchange=function(){
    var big=[];
    Array.prototype.forEach.call(this.files,function(f){
      if (f.size>90*1048576){ big.push(f.name); return; }
      var t=f.name.replace(/\.pdf$/i,'').replace(/[_\-]+/g,' ').trim(), ic=/service|repair|technical/i.test(t)?'🔧':/user|operat/i.test(t)?'📘':/install/i.test(t)?'📦':/pm|maint/i.test(t)?'🛠️':/trouble|error/i.test(t)?'⚠️':'📄';
      W.manuals.push({file:f, title:plain(t), meta:'', icon:ic});
    });
    stepManuals(); if (big.length) $('wzManErr').innerHTML='<div class="err">Too big (over 90 MB): '+esc(big.join(', '))+'</div>';
  };
  foot('<button class="btn" id="wzBack">← Back</button>','<button class="btn pri" id="wzNext">Next: Spare parts →</button>');
  $('wzBack').onclick=stepDevice;
  $('wzNext').onclick=function(){ W.manuals.forEach(function(m){ m.title=plain(m.title)||'Manual'; m.meta=plain(m.meta); }); stepParts(); };
}

/* ── step 3: spare parts ── */
function stepParts(){
  W.step=2; steps();
  var noPhoto=W.parts.filter(function(p){ return !p.img && !p.imageUrl; }).length;
  var types={}; W.parts.forEach(function(p){ types[p.type||'General']=(types[p.type||'General']||0)+1; });
  var map='';
  if (W.sheet){
    var opts=function(sel){ return '<option value="-1">— none —</option>'+W.sheet.head.map(function(h,i){ return '<option value="'+i+'"'+(i===sel?' selected':'')+'>'+esc(h)+'</option>'; }).join(''); };
    map='<div class="row2" style="grid-template-columns:1fr 1fr 1fr"><div><label>Part number column</label><select id="wzMc">'+opts(W.map.code)+'</select></div><div><label>Name column *</label><select id="wzMd">'+opts(W.map.description)+'</select></div><div><label>Module / category column</label><select id="wzMt">'+opts(W.map.type)+'</select></div></div>';
  }
  body('<p>Upload the parts list (Excel or CSV). Pictures placed in the Excel rows are picked up automatically.</p>'+
    '<div class="row2"><div><label>Parts list (.xlsx / .xls / .csv)</label><input type="file" id="wzXls" accept=".xlsx,.xls,.csv"></div>'+
    '<div><label>Part photos as a .zip (file names = part numbers), optional</label><input type="file" id="wzZip" accept=".zip"></div></div>'+
    '<div class="note">Parts list inside a PDF manual? Send the manual to Claude and ask for an Excel parts list, then upload it here.</div>'+
    map+'<div id="wzPErr"></div>'+
    (W.parts.length?'<div class="'+(noPhoto?'warn':'okb')+'">'+W.parts.length+' parts · '+Object.keys(types).length+' modules · '+(noPhoto?noPhoto+' without a photo (tap a row’s photo cell to add one)':'every part has a photo ✓')+'</div>':'')+
    '<div style="display:flex;gap:8px;margin:8px 0"><button class="btn sm" id="wzAddP">＋ Add a part by hand</button>'+(W.parts.length?'<button class="btn sm red" id="wzClrP">Clear all parts</button>':'')+'</div>'+
    '<div style="max-height:46vh;overflow:auto"><table><thead><tr><th>Photo</th><th>Part number</th><th>Name</th><th>Module</th><th></th></tr></thead><tbody id="wzPT"></tbody></table></div>');
  var tb=$('wzPT'), html='';
  W.parts.forEach(function(p,i){
    if (i>=400) return;
    html+='<tr><td><label style="margin:0;cursor:pointer" title="Change photo"><img class="thumb" data-im="'+i+'" alt=""><input type="file" accept="image/*" data-pf="'+i+'" style="display:none"></label></td>'+
      '<td><input type="text" data-k="code" data-i="'+i+'" value="'+esc(p.code)+'"></td><td><input type="text" data-k="description" data-i="'+i+'" value="'+esc(p.description)+'"></td><td><input type="text" data-k="type" data-i="'+i+'" value="'+esc(p.type)+'"></td><td><button class="btn sm red" data-del="'+i+'">✕</button></td></tr>';
  });
  tb.innerHTML=html+(W.parts.length>400?'<tr><td colspan="5" class="note">Showing the first 400 of '+W.parts.length+' parts (all will be saved).</td></tr>':'');
  Array.prototype.forEach.call(tb.querySelectorAll('img[data-im]'),function(im){ var p=W.parts[+im.getAttribute('data-im')];
    if (p.img){ if (!p._u) p._u=URL.createObjectURL(p.img); im.src=p._u; } else if (p.imageUrl) im.src=p.imageUrl; else im.removeAttribute('src'); });
  Array.prototype.forEach.call(tb.querySelectorAll('input[data-k]'),function(e){ e.oninput=function(){ W.parts[+e.getAttribute('data-i')][e.getAttribute('data-k')]=e.value; }; });
  Array.prototype.forEach.call(tb.querySelectorAll('[data-del]'),function(e){ e.onclick=function(){ W.parts.splice(+e.getAttribute('data-del'),1); stepParts(); }; });
  Array.prototype.forEach.call(tb.querySelectorAll('[data-pf]'),function(e){ e.onchange=function(){ var f=e.files[0]; if (f){ var p=W.parts[+e.getAttribute('data-pf')]; p.img=f; p._u=null; stepParts(); } }; });
  $('wzAddP').onclick=function(){ W.parts.unshift({code:'',description:'',type:'General'}); stepParts(); };
  if ($('wzClrP')) $('wzClrP').onclick=function(){ if (confirm('Remove all parts from this form?')){ W.parts=[]; W.sheet=null; stepParts(); } };
  function rebuild(){
    var S=W.sheet, m=W.map, out=[];
    S.rows.forEach(function(r){
      var c=r.cells, name=m.description>=0?String(c[m.description]||'').trim():'', code=m.code>=0?String(c[m.code]||'').trim():'';
      if (!name && !code) return;
      out.push({code:plain(code), description:plain(name)||plain(code), type:plain(m.type>=0?String(c[m.type]||'').trim():'')||'General', img:S.images[r.sheetRow]||null});
    });
    // keep photos from a zip already loaded
    if (W.zip) out.forEach(function(p){ if (!p.img && W.zip[normCode(p.code)]) p.img=W.zip[normCode(p.code)]; });
    W.parts=out;
  }
  if (W.sheet){ ['wzMc','wzMd','wzMt'].forEach(function(id,k){ $(id).onchange=function(){ W.map[['code','description','type'][k]]=+this.value; rebuild(); stepParts(); }; }); }
  $('wzXls').onchange=async function(){
    var f=this.files[0]; if (!f) return; $('wzPErr').innerHTML='<div class="note">Reading '+esc(f.name)+'…</div>';
    try{
      var S=await readSheet(f); W.sheet=S;
      var g=function(re){ for (var i=0;i<S.head.length;i++) if (re.test(S.head[i])) return i; return -1; };
      W.map={code:g(GUESS.code), description:g(GUESS.description), type:g(GUESS.type)};
      if (W.map.description<0) W.map.description=W.map.code===0?1:0;
      rebuild(); stepParts();
      var nimg=Object.keys(S.images).length; $('wzPErr').innerHTML='<div class="okb">Read '+W.parts.length+' parts'+(nimg?' and '+nimg+' pictures':'')+'. Check the columns above are right.</div>';
    }catch(e){ $('wzPErr').innerHTML='<div class="err">Could not read that file: '+esc(e.message)+'</div>'; }
  };
  $('wzZip').onchange=async function(){
    var f=this.files[0]; if (!f) return; $('wzPErr').innerHTML='<div class="note">Reading photos…</div>';
    try{ W.zip=await zipPhotos(f); var hit=0; W.parts.forEach(function(p){ var b=W.zip[normCode(p.code)]; if (b){ p.img=b; p._u=null; hit++; } }); stepParts();
      $('wzPErr').innerHTML='<div class="okb">Matched '+hit+' photos to part numbers ('+Object.keys(W.zip).length+' in the zip).</div>'; }
    catch(e){ $('wzPErr').innerHTML='<div class="err">'+esc(e.message)+'</div>'; }
  };
  foot('<button class="btn" id="wzBack">← Back</button>','<button class="btn pri" id="wzNext">Next: PPM form →</button>');
  $('wzBack').onclick=stepManuals;
  $('wzNext').onclick=function(){
    W.parts=W.parts.filter(function(p){ return plain(p.description)||plain(p.code); }).map(function(p){ p.code=plain(p.code); p.description=plain(p.description)||p.code; p.type=plain(p.type)||'General'; return p; });
    stepPpm();
  };
}

/* ── step 4: the manufacturer's official PM form ── */
var FIELD_KINDS=[{k:'date',l:'Date'},{k:'customer',l:'Customer / Hospital'},{k:'engineer',l:'Engineer Name'},{k:'serial',l:'Serial No'},{k:'report_no',l:'Report / WO No'}];
var PV={doc:null, page:1, vp:null, mode:'box', field:'date', ana:{}, items:{}};
async function ppmBuffer(){ if (W.ppm.file) return fileBuf(W.ppm.file); if (W.ppm.url){ var r=await fetch(W.ppm.url); if (!r.ok) throw new Error('PM form not found'); return r.arrayBuffer(); } return null; }
function stepPpm(){
  W.step=3; steps();
  var has=!!(W.ppm.file||W.ppm.url);
  body('<p>Upload the manufacturer’s <b>official</b> PM checklist PDF. The app finds its tick boxes; engineers then tick in the app and the ticks are printed onto this exact form.</p>'+
    '<div class="row2"><div><label>Official PM checklist (PDF)</label><input type="file" id="wzPpm" accept="application/pdf,.pdf"></div><div><label>Checklist title</label><input type="text" id="wzPpmT" value="'+esc(W.ppm.title)+'"></div></div>'+
    '<label style="font-weight:400"><input type="checkbox" id="wzNoPpm"'+(W.ppm.none?' checked':'')+'> I don’t have the official PM form yet (the PPM tab will point to the service manual until it is added)</label>'+
    '<div id="wzPpmUi"'+(has&&!W.ppm.none?'':' style="display:none"')+'>'+
      '<div class="seg"><button class="btn sm on" id="wzModeBox">Tick boxes</button><button class="btn sm" id="wzModeCol">Table column</button><button class="btn sm" id="wzModeField">Place fields</button>'+
        '<span style="flex:1"></span><button class="btn sm" id="wzPrev">◀</button><span class="note" id="wzPgN" style="margin:auto 4px"></span><button class="btn sm" id="wzNextPg">▶</button></div>'+
      '<div class="note" id="wzHint"></div><div id="wzFieldBar" class="seg" style="display:none"></div>'+
      '<div style="text-align:center"><div class="pg" id="wzPg"><canvas id="wzCv"></canvas></div></div>'+
      '<div class="row2" style="margin-top:6px"><div><label>Tick size <span id="wzCsV">'+W.ppm.cs+'</span> pt</label><input type="range" min="5" max="18" step="0.5" id="wzCs" value="'+W.ppm.cs+'" style="width:100%"></div>'+
        '<div style="display:flex;align-items:end;gap:8px"><button class="btn" id="wzTest">🧪 Test print (all ticked)</button><button class="btn sm" id="wzRedetect">Find boxes again</button></div></div>'+
      '<label>Checklist rows (one per tick box, in order) — edit the wording, and type a section name where a new section starts</label><div id="wzRows" style="max-height:34vh;overflow:auto"></div>'+
    '</div><div id="wzPpmErr"></div>');
  $('wzNoPpm').onchange=function(){ W.ppm.none=this.checked; $('wzPpmUi').style.display=(!W.ppm.none&&(W.ppm.file||W.ppm.url))?'':'none'; };
  $('wzPpmT').oninput=function(){ W.ppm.title=this.value; };
  $('wzPpm').onchange=async function(){ var f=this.files[0]; if (!f) return; W.ppm.file=f; W.ppm.url=''; W.ppm.none=false; $('wzNoPpm').checked=false; W.ppm.boxes=[]; W.ppm.labels=[]; W.ppm.secStart={}; W.ppm.fields=[]; $('wzPpmUi').style.display=''; await openPpm(true); };
  function mode(m, id){ PV.mode=m; ['wzModeBox','wzModeCol','wzModeField'].forEach(function(x){ $(x).classList.toggle('on', x===id); }); $('wzFieldBar').style.display=m==='field'?'':'none'; if (m==='field') fieldBar(); hint(); }
  $('wzModeBox').onclick=function(){ mode('box','wzModeBox'); };
  $('wzModeCol').onclick=function(){ mode('col','wzModeCol'); };
  $('wzModeField').onclick=function(){ mode('field','wzModeField'); };
  $('wzPrev').onclick=function(){ if (PV.page>1){ PV.page--; drawPage(); } };
  $('wzNextPg').onclick=function(){ if (PV.doc && PV.page<PV.doc.numPages){ PV.page++; drawPage(); } };
  $('wzCs').oninput=function(){ W.ppm.cs=+this.value; $('wzCsV').textContent=this.value; marks(); };
  $('wzTest').onclick=testPrint;
  $('wzRedetect').onclick=function(){ if (confirm('Find the boxes again? Your box edits and row wording will be replaced.')) openPpm(true); };
  $('wzPg').onclick=tapPage;
  foot('<button class="btn" id="wzBack">← Back</button>','<button class="btn pri" id="wzNext">Next: Review →</button>');
  $('wzBack').onclick=stepParts;
  $('wzNext').onclick=function(){
    if (!W.ppm.none && (W.ppm.file||W.ppm.url)){
      if (!W.ppm.boxes.length){ $('wzPpmErr').innerHTML='<div class="err">No tick boxes are marked on the form yet. Tap each box on the page, or tick “I don’t have the official PM form yet”.</div>'; return; }
      syncRows();
    }
    stepPublish();
  };
  if (has && !W.ppm.none) openPpm(false);
}
function hint(){ $('wzHint').textContent = PV.mode==='box' ? 'Green squares = where ticks will print. Tap the page to add a missing one; tap a green square to remove it.'
  : PV.mode==='col' ? 'For forms where the tick goes in a table column: tap the column’s header cell (e.g. “Check”). Every cell below it in that table gets a tick position. Repeat for each table.'
  : 'Choose a field below, then tap on the page where its text should be printed (left end of the blank line).'; }
function fieldBar(){
  $('wzFieldBar').innerHTML=FIELD_KINDS.map(function(f){ var placed=W.ppm.fields.some(function(x){return x.k===f.k;}); return '<button class="btn sm'+(PV.field===f.k?' on':'')+'" data-fk="'+f.k+'">'+(placed?'✓ ':'')+esc(f.l)+'</button>'; }).join('')+'<button class="btn sm red" id="wzFClr">Remove selected field</button>';
  Array.prototype.forEach.call($('wzFieldBar').querySelectorAll('[data-fk]'),function(b){ b.onclick=function(){ PV.field=b.getAttribute('data-fk'); fieldBar(); }; });
  $('wzFClr').onclick=function(){ W.ppm.fields=W.ppm.fields.filter(function(x){ return x.k!==PV.field; }); fieldBar(); marks(); };
}
async function openPpm(detect){
  $('wzPpmErr').innerHTML='<div class="note">Reading the form…</div>';
  try{
    var buf=await ppmBuffer(); PV.doc=await pdfDoc(buf); PV.page=1; PV.ana={}; W.ppm.pages=PV.doc.numPages;
    var p1=await PV.doc.getPage(1), v1=p1.getViewport({scale:1}); W.ppm.pw=v1.width; W.ppm.ph=v1.height;
    if (detect){
      var all=[];
      for (var p=1;p<=PV.doc.numPages;p++){
        var pg=await PV.doc.getPage(p), bx=await vectorBoxes(pg);
        var tc=await pg.getTextContent(), items=tc.items.filter(function(t){return t.str.trim();}).map(function(t){ return {s:t.str, x:t.transform[4], y:t.transform[5]+Math.abs(t.transform[3])*0.35, w:t.width||0}; });
        var A=null;
        if (bx.length<2){ A=await pageAnalysis(pg); PV.ana[p]=A; bx=imageBoxes(A.canvas, A.vp); }
        // a table form: ticks go in a "Check" / "Action" column — use it when it gives more positions than boxes found
        var heads=items.filter(function(t){ return HEADER_RE.test(t.s.trim()); });
        if (heads.length){
          A=A||await pageAnalysis(pg); PV.ana[p]=A; var cells=[];
          heads.forEach(function(h){ columnCells(A, h.x+h.w/2, h.y).forEach(function(c){ if (!cells.some(function(o){ return Math.abs(o.x-c.x)<2&&Math.abs(o.y-c.y)<2; })) cells.push(c); }); });
          if (cells.length > bx.length){ cells.forEach(function(c){ all.push({p:p, x:c.x, y:c.y, s:Math.min(12,c.s*0.7), label:rowLabel(c, items)}); }); continue; }
        }
        bx.sort(function(a,b){ return Math.abs(b.y-a.y)>3 ? b.y-a.y : a.x-b.x; });
        bx.forEach(function(b){ all.push({p:p, x:+b.x.toFixed(1), y:+b.y.toFixed(1), s:b.s, label:labelFor(b, items)}); });
      }
      W.ppm.boxes=all.map(function(b){ return {p:b.p,x:b.x,y:b.y,s:b.s}; });
      W.ppm.labels=all.map(function(b,i){ return b.label||('Check '+(i+1)); });
      W.ppm.secStart={};
      var sizes=all.map(function(b){return b.s;}).sort(function(a,b){return a-b;}); if (sizes.length) W.ppm.cs=Math.min(14,Math.max(6,+(sizes[Math.floor(sizes.length/2)]*1.05).toFixed(1)));
      if ($('wzCs')){ $('wzCs').value=W.ppm.cs; $('wzCsV').textContent=W.ppm.cs; }
    }
    hint(); await drawPage(); renderRows();
    $('wzPpmErr').innerHTML = W.ppm.boxes.length ? '<div class="okb">'+W.ppm.boxes.length+' tick boxes on '+PV.doc.numPages+' page(s). Check every box is marked, then use Test print.</div>' : '<div class="warn">No tick boxes were found automatically. Tap each box on the page to mark it.</div>';
  }catch(e){ $('wzPpmErr').innerHTML='<div class="err">Could not open the PDF: '+esc(e.message)+'</div>'; }
}
async function drawPage(){
  var pg=await PV.doc.getPage(PV.page), box=$('wzPg'), maxW=Math.min(900, ($('wzBody').clientWidth||800)-20);
  var v1=pg.getViewport({scale:1}), sc=Math.max(0.6, maxW/v1.width), dpr=Math.min(2, window.devicePixelRatio||1);
  PV.vp=pg.getViewport({scale:sc}); var vpr=pg.getViewport({scale:sc*dpr}), cv=$('wzCv');
  cv.width=vpr.width; cv.height=vpr.height; cv.style.width=PV.vp.width+'px';
  var g=cv.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,cv.width,cv.height); await pg.render({canvasContext:g, viewport:vpr}).promise;
  $('wzPgN').textContent='Page '+PV.page+' / '+PV.doc.numPages; marks();
}
function marks(){
  var box=$('wzPg'); if (!box || !PV.vp) return; Array.prototype.forEach.call(box.querySelectorAll('.mk,.fk'),function(e){ e.remove(); });
  var cv=$('wzCv'), k=cv.clientWidth/PV.vp.width;
  W.ppm.boxes.forEach(function(b,i){ if (b.p!==PV.page) return; var q=PV.vp.convertToViewportPoint(b.x,b.y), s=Math.max(8, W.ppm.cs*PV.vp.scale*k);
    var d=document.createElement('div'); d.className='mk'; d.style.left=(q[0]*k)+'px'; d.style.top=(q[1]*k)+'px'; d.style.width=s+'px'; d.style.height=s+'px'; d.title='Row '+(i+1); box.appendChild(d); });
  W.ppm.fields.forEach(function(f){ if (f.p!==PV.page) return; var q=PV.vp.convertToViewportPoint(f.x,f.y);
    var d=document.createElement('div'); d.className='fk'; d.style.left=(q[0]*k)+'px'; d.style.top=(q[1]*k)+'px'; d.textContent=f.l; box.appendChild(d); });
}
function tapPage(ev){
  if (!PV.vp) return; var cv=$('wzCv'), r=cv.getBoundingClientRect(), k=cv.clientWidth/PV.vp.width;
  var vx=(ev.clientX-r.left)/k, vy=(ev.clientY-r.top)/k, pt=PV.vp.convertToPdfPoint(vx,vy);
  if (PV.mode==='field'){
    var fk=FIELD_KINDS.filter(function(f){return f.k===PV.field;})[0];
    W.ppm.fields=W.ppm.fields.filter(function(x){ return x.k!==PV.field; });
    W.ppm.fields.push({k:fk.k, l:fk.l, p:PV.page, x:+pt[0].toFixed(1), y:+(pt[1]-3).toFixed(1)});
    var nx=FIELD_KINDS.filter(function(f){ return !W.ppm.fields.some(function(x){return x.k===f.k;}); })[0]; if (nx) PV.field=nx.k;
    fieldBar(); marks(); return;
  }
  syncRows();
  if (PV.mode==='col'){ colTap(pt); return; }
  var tol=Math.max(5, W.ppm.cs*0.8), hit=-1;
  W.ppm.boxes.forEach(function(b,i){ if (b.p===PV.page && Math.abs(b.x-pt[0])<tol && Math.abs(b.y-pt[1])<tol) hit=i; });
  if (hit>=0){ W.ppm.boxes.splice(hit,1); W.ppm.labels.splice(hit,1); shiftSec(hit,-1); }
  else {
    var nb={p:PV.page, x:+pt[0].toFixed(1), y:+pt[1].toFixed(1), s:W.ppm.cs};
    // keep reading order: page, then top to bottom
    var at=W.ppm.boxes.length; for (var i=0;i<W.ppm.boxes.length;i++){ var b=W.ppm.boxes[i]; if (b.p>nb.p || (b.p===nb.p && (b.y < nb.y-3 || (Math.abs(b.y-nb.y)<=3 && b.x>nb.x)))){ at=i; break; } }
    W.ppm.boxes.splice(at,0,nb); W.ppm.labels.splice(at,0,'New check'); shiftSec(at,1);
  }
  marks(); renderRows();
}
async function colTap(pt){
  try{
    var pg=await PV.doc.getPage(PV.page), A=PV.ana[PV.page] || (PV.ana[PV.page]=await pageAnalysis(pg));
    var cells=columnCells(A, pt[0], pt[1]);
    if (!cells.length){ $('wzPpmErr').innerHTML='<div class="warn">No table column found there. Tap inside the header cell of the column (between its side lines).</div>'; return; }
    var tc=await pg.getTextContent(), items=tc.items.filter(function(t){return t.str.trim();}).map(function(t){ return {s:t.str, x:t.transform[4], y:t.transform[5]+Math.abs(t.transform[3])*0.35, w:t.width||0}; });
    var added=0;
    cells.forEach(function(c){
      if (W.ppm.boxes.some(function(b){ return b.p===PV.page && Math.abs(b.x-c.x)<2 && Math.abs(b.y-c.y)<2; })) return;
      var nb={p:PV.page, x:c.x, y:c.y, s:Math.min(12,c.s*0.7)}, at=W.ppm.boxes.length;
      for (var i=0;i<W.ppm.boxes.length;i++){ var b=W.ppm.boxes[i]; if (b.p>nb.p || (b.p===nb.p && (b.y < nb.y-3 || (Math.abs(b.y-nb.y)<=3 && b.x>nb.x)))){ at=i; break; } }
      W.ppm.boxes.splice(at,0,nb); W.ppm.labels.splice(at,0,rowLabel(c, items)||'Check'); shiftSec(at,1); added++;
    });
    if (added){ var cs=cells.map(function(c){ return c.s; }).sort(function(a,b){return a-b;})[0]; if (cs && W.ppm.cs>cs*0.8){ W.ppm.cs=Math.max(6,+(cs*0.7).toFixed(1)); $('wzCs').value=W.ppm.cs; $('wzCsV').textContent=W.ppm.cs; } }
    $('wzPpmErr').innerHTML='<div class="okb">Added '+added+' rows from that column. '+W.ppm.boxes.length+' tick positions in total.</div>';
    marks(); renderRows();
  }catch(e){ $('wzPpmErr').innerHTML='<div class="err">'+esc(e.message)+'</div>'; }
}
function shiftSec(at,d){ var n={}; Object.keys(W.ppm.secStart).forEach(function(k){ k=+k; if (d<0 && k===at) return; n[k>=at?k+d:k]=W.ppm.secStart[k]; }); W.ppm.secStart=n; }
function renderRows(){
  var h=W.ppm.labels.map(function(l,i){ var b=W.ppm.boxes[i];
    return '<div style="display:flex;gap:6px;align-items:center;margin:3px 0"><span class="note" style="width:52px;margin:0">p'+b.p+' #'+(i+1)+'</span><input type="text" placeholder="Section (optional)" style="width:28%" data-sec="'+i+'" value="'+esc(W.ppm.secStart[i]||'')+'"><input type="text" data-lab="'+i+'" value="'+esc(l)+'"></div>'; }).join('');
  $('wzRows').innerHTML=h||'<div class="note">No rows yet.</div>';
}
function syncRows(){
  Array.prototype.forEach.call(document.querySelectorAll('#wzRows [data-lab]'),function(e){ W.ppm.labels[+e.getAttribute('data-lab')]=plain(e.value)||('Check '+(+e.getAttribute('data-lab')+1)); });
  Array.prototype.forEach.call(document.querySelectorAll('#wzRows [data-sec]'),function(e){ var v=plain(e.value), i=+e.getAttribute('data-sec'); if (v) W.ppm.secStart[i]=v; else delete W.ppm.secStart[i]; });
}
function ppmSections(){
  var secs=[], cur=null;
  W.ppm.labels.forEach(function(l,i){ if (!cur || W.ppm.secStart[i]){ cur={name:W.ppm.secStart[i]||plain(W.ppm.title)||'Checklist', rows:[]}; secs.push(cur); } cur.rows.push({l:l}); });
  return secs;
}
async function stampPdf(buf, sample){
  var P=PDFLib, doc=await P.PDFDocument.load(buf), pages=doc.getPages(), green=P.rgb(0.05,0.5,0.24), sz=W.ppm.cs, f=await doc.embedFont(P.StandardFonts.Helvetica);
  W.ppm.boxes.forEach(function(b){ var pg=pages[b.p-1]; if (!pg) return; var cx=b.x, cy=b.y;
    pg.drawLine({start:{x:cx-sz*0.42,y:cy+sz*0.02},end:{x:cx-sz*0.10,y:cy-sz*0.30},thickness:1.9,color:green});
    pg.drawLine({start:{x:cx-sz*0.10,y:cy-sz*0.30},end:{x:cx+sz*0.48,y:cy+sz*0.40},thickness:1.9,color:green}); });
  W.ppm.fields.forEach(function(x){ var pg=pages[x.p-1]; if (pg) pg.drawText(sample[x.k]||x.l,{x:x.x,y:x.y,size:9,font:f,color:P.rgb(0.05,0.1,0.35)}); });
  return doc.save();
}
async function testPrint(){
  syncRows();
  var win=window.open('','_blank');
  try{
    var out=await stampPdf(await ppmBuffer(), {date:'2026-01-31', customer:'Sample Hospital', engineer:'Engineer Name', serial:'SN 123456', report_no:'WO-00000000'});
    var u=URL.createObjectURL(new Blob([out],{type:'application/pdf'}));
    if (win) win.location=u; else location.href=u;
  }catch(e){ if (win) win.close(); alert('Test print failed: '+e.message); }
}

/* ── step 5: review & publish ── */
function stepPublish(){
  W.step=4; steps();
  var noPhoto=W.parts.filter(function(p){ return !p.img && !p.imageUrl; }).length;
  var warns=[];
  if (!W.photo && !W.photoUrl) warns.push('No product photo — the home page card will show an icon.');
  if (!W.manuals.length) warns.push('No manuals added.');
  if (!W.parts.length) warns.push('No spare parts added.');
  else if (noPhoto) warns.push(noPhoto+' of '+W.parts.length+' parts have no photo.');
  if (W.ppm.none || !(W.ppm.file||W.ppm.url)) warns.push('No official PM form — the PPM tab will point to the service manual for now.');
  else if (!W.ppm.fields.length) warns.push('No fields placed on the PM form (date, customer, engineer…) — only ticks will be printed.');
  var sizeMB=0; W.manuals.forEach(function(m){ if (m.file) sizeMB+=m.file.size/1048576; }); if (W.ppm.file) sizeMB+=W.ppm.file.size/1048576;
  body('<table><tbody>'+
    '<tr><th style="width:150px">Device</th><td>'+esc(W.label)+(W.model?' · '+esc(W.model):'')+'</td></tr>'+
    '<tr><th>Maker</th><td>'+esc(W.maker)+(W.makerNew?' (new group on the home page)':'')+'</td></tr>'+
    '<tr><th>Manuals</th><td>'+W.manuals.length+'</td></tr>'+
    '<tr><th>Spare parts</th><td>'+W.parts.length+(W.parts.length?' ('+(W.parts.length-noPhoto)+' with photos)':'')+'</td></tr>'+
    '<tr><th>PM checklist</th><td>'+(W.ppm.none||!(W.ppm.file||W.ppm.url)?'not added yet':esc(W.ppm.title)+' — '+W.ppm.boxes.length+' tick boxes, '+W.ppm.fields.length+' fields')+'</td></tr>'+
    '<tr><th>Upload size</th><td>'+sizeMB.toFixed(1)+' MB of PDFs'+(sizeMB>60?' (may take a few minutes on mobile data)':'')+'</td></tr></tbody></table>'+
    warns.map(function(w){ return '<div class="warn">'+esc(w)+'</div>'; }).join('')+
    '<p>Publishing saves this device to the live ServicePal for all engineers. It appears on the home page within about 2 minutes.</p><div id="wzPub"></div>');
  foot('<button class="btn" id="wzBack">← Back</button>','<button class="btn pri" id="wzGo">'+(W.edit?'Save changes':'Publish device')+'</button>');
  $('wzBack').onclick=stepPpm;
  $('wzGo').onclick=publish;
}
async function publish(){
  var btn=$('wzGo'), back=$('wzBack'); btn.disabled=true; back.disabled=true;
  var st=function(t){ $('wzPub').innerHTML='<div class="note">⏳ '+esc(t)+'</div>'; };
  try{
    var s=W.slug, base='devices/'+s+'/', files=[], D={label:W.label, maker:W.maker, model:W.model, notebook:W.notebook||'', manuals:[], parts:[], ppm:null, updated:new Date().toISOString().slice(0,10)};
    st('Preparing photos…');
    var image=W.photoUrl||'';
    if (W.photo){ files.push({path:base+'photo.jpg', b64:await toJpegB64(W.photo,700)}); image=base+'photo.jpg?v='+Date.now(); }
    var makerLogo=W.makerLogoUrl||'';
    if (W.makerNew && W.makerLogo){ var mpath='devices/makers/'+slugify(W.maker)+'.png'; files.push({path:mpath, b64:await toPngB64(W.makerLogo,240)}); makerLogo=mpath; }
    // manuals
    var used={};
    for (var i=0;i<W.manuals.length;i++){ var m=W.manuals[i], url=m.url;
      if (m.file){ var nm=slugify(m.title)||('manual'+(i+1)); while (used[nm]) nm+='x'; used[nm]=1; st('Reading '+m.file.name+'…'); files.push({path:base+'manuals/'+nm+'.pdf', b64:b64FromBuf(await fileBuf(m.file))}); url=base+'manuals/'+nm+'.pdf'; }
      D.manuals.push({title:m.title, meta:m.meta, icon:m.icon, url:url}); }
    // parts (+ photos)
    var usedImg={};
    for (var j=0;j<W.parts.length;j++){ var p=W.parts[j], img=p.imageUrl||'';
      if (p.img){ var fn=(normCode(p.code)||('part'+(j+1))); while (usedImg[fn]) fn+='x'; usedImg[fn]=1;
        if (j%10===0) st('Preparing part photos '+(j+1)+' / '+W.parts.length+'…');
        try{ files.push({path:base+'parts/'+fn+'.jpg', b64:await toJpegB64(p.img,800)}); img=base+'parts/'+fn+'.jpg'; }catch(e){ img=''; } }
      D.parts.push({code:p.code, description:p.description, type:p.type||'General', image:img}); }
    // PM form
    if (!W.ppm.none && (W.ppm.file||W.ppm.url) && W.ppm.boxes.length){
      var purl=W.ppm.url;
      if (W.ppm.file){ files.push({path:base+'ppm.pdf', b64:b64FromBuf(await fileBuf(W.ppm.file))}); purl=base+'ppm.pdf'; }
      D.ppm={title:plain(W.ppm.title)||'Preventive Maintenance', url:purl, pw:W.ppm.pw, ph:W.ppm.ph, cs:W.ppm.cs,
        fields:W.ppm.fields.map(function(f){ return {k:f.k, l:f.l}; }), fieldCoords:W.ppm.fields.map(function(f){ return {k:f.k, p:f.p, x:f.x, y:f.y}; }),
        sections:ppmSections(), rows:W.ppm.boxes.map(function(b){ return [b.p, b.x, b.y]; })};
    } else D.ppm={none:true};
    files.push({path:base+'device.json', b64:b64FromText(JSON.stringify(D,null,1))});
    st('Updating the device list…');
    var list=(await readIndex()).filter(function(x){ return x.slug!==s; });
    list.push({slug:s, label:W.label, maker:W.maker, model:W.model, sub:W.sub, image:image, acc:W.acc, makerLogo:makerLogo||undefined, makerSub:W.makerNew?W.makerSub:undefined, makerAcc:W.makerNew?W.makerAcc:undefined});
    files.push({path:'devices/index.json', b64:b64FromText(JSON.stringify(list,null,1))});
    await commitFiles(files, (W.edit?'Update':'Add')+' device: '+W.label+' (via Add device)', st);
    $('wzPub').innerHTML='<div class="okb">✓ '+(W.edit?'Saved':'Published')+'. '+esc(W.label)+' will appear on the home page in about 2 minutes (reload the page).</div>';
    foot('', '<button class="btn pri" id="wzDone">Done</button>'); $('wzDone').onclick=closeWz;
  }catch(e){
    $('wzPub').innerHTML='<div class="err">Not published: '+esc(e.message)+'. Nothing was changed on the site — you can try again.</div>';
    btn.disabled=false; back.disabled=false;
  }
}

/* ═══════════════ 7. Entry points ═══════════════ */
function adminButton(){
  var bar=document.querySelector('#viewHome .hg-bar'); if (!bar) return;
  var b=document.getElementById('spAddDevBtn');
  if (!token()){ if (b) b.remove(); return; }
  if (!b){ b=document.createElement('button'); b.id='spAddDevBtn'; b.className='hg-tog'; b.textContent='＋ Add device'; b.onclick=function(){ window.spAddDeviceOpen(); }; bar.appendChild(b); }
}
function hashOpen(){ if (location.hash==='#add-device') window.spAddDeviceOpen(); }
/* hidden unlock: press and hold the AFMS logo on the home page for 1 second
   (or tap it 5 times quickly) to enter the GitHub key / open the wizard */
function unlockHook(){
  var logo=document.querySelector('#viewHome .home-logo'); if (!logo || logo.dataset.unlock) return;
  logo.dataset.unlock='1'; logo.setAttribute('draggable','false');
  logo.style.webkitTouchCallout='none'; logo.style.userSelect='none'; logo.style.webkitUserSelect='none';
  var t=null, taps=0, tapT=null, fired=false;
  function open(){ fired=true; try{ if (navigator.vibrate) navigator.vibrate(30); }catch(e){} window.spAddDeviceOpen(); }
  function down(e){ fired=false; clearTimeout(t); t=setTimeout(open,1000); }
  function up(){ clearTimeout(t); if (fired) return; taps++; clearTimeout(tapT); tapT=setTimeout(function(){ taps=0; },1500); if (taps>=5){ taps=0; open(); } }
  logo.addEventListener('pointerdown',down); logo.addEventListener('pointerup',up);
  logo.addEventListener('pointerleave',function(){ clearTimeout(t); }); logo.addEventListener('pointercancel',function(){ clearTimeout(t); });
  logo.addEventListener('contextmenu',function(e){ e.preventDefault(); });
}
function boot(){ loadList(); hashOpen(); unlockHook(); window.addEventListener('hashchange', hashOpen); }
if (document.readyState==='loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
