const find = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const htmlEscape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const external = (url,text,cls='',label=text) => '<a class="'+cls+'" aria-label="'+htmlEscape(label)+'" href="'+htmlEscape(url)+'" target="_blank" rel="noopener">'+htmlEscape(text)+arrow+'</a>';
const arrow = '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M5 19 19 5M6 5h13v13"/></svg>';
const mark = find('[data-kind="Saved"] svg').outerHTML;
const {items, topics, examples, areas} = directory;
const areaNames = r => r.areas.map(id=>areas[id][0]).join(', ');
const byId = new Map(items.map(item=>[item.id,item]));
const nav = find('nav');
const query = find('#query'), field = find('#field'), access = find('#access');
const pages = find('#page'), summary = find('#summary'), results = find('#results');
const groupButtons = all('[data-kind]');
const areaList=find('#areaList'), catalog=find('#catalog'), relatedLabs=find('#relatedLabs');
let browseAll=false;
const pageSize = 6;
const accessNames={Open:'Open access',Account:'Sign-in',Apply:'By request',Mixed:'Mixed access',Preview:'Preview only'};
const saveKey = 'unc-neurotech-library-v1';
let kind = 'All', pageNumber = 1, matches = [], saved = new Set(), temporary = false;
try {
  saved = new Set(JSON.parse(localStorage.getItem(saveKey) || '[]').filter(id=>byId.has(id)));
} catch { temporary = true; }

function menu(open) {
  if (open === nav.classList.contains('open')) return;
  const fromMenu = find('.links').contains(document.activeElement);
  nav.classList.toggle('open', open);
  const toggle = find('.menuToggle');
  toggle.textContent = open ? 'Close' : 'Menu';
  toggle.setAttribute('aria-label',open ? 'Close navigation' : 'Open navigation');
  toggle.setAttribute('aria-expanded',String(open));
  if (open) find('.links a').focus();
  else if (fromMenu) toggle.focus({preventScroll:true});
}
find('.menuToggle').onclick = () => menu(!nav.classList.contains('open'));
document.addEventListener('keydown',e=>{if(e.key==='Escape') menu(false);});
document.addEventListener('focusin',e=>{if(!nav.contains(e.target)) menu(false);});

// Mix a few widely used resources across fields, then browse alphabetically.
const first = [
  'tool-mne-python','model-universal-brain-model','data-flywire','tool-jspsych','data-alljoined','tool-3d-slicer',
  'model-mindeye2','data-eegmmidb','tool-brainflow','data-hcp','model-brain2qwerty','tool-nilearn',
  'data-sleep-edf','model-tribe-v2','tool-neurokit2','data-ibl-brainwide','model-emg2pose','tool-spikeinterface',
  'data-psych-201','model-eegnet','data-microns','tool-braindecode','data-nsd','data-abcd','data-h01',
  'data-bigp','data-ukb','data-allen-visual-calcium','data-shhs','data-mc-maze'
];
const order = id => first.includes(id) ? first.indexOf(id) : first.length;
items.sort((a,b)=>order(a.id)-order(b.id) || a.name.localeCompare(b.name,'en'));

const normalize = value => value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/brain[ –-]+computer[ –-]+interfaces?/g,'bci').replace(/machine learning/g,'ml')
  .replace(/artificial intelligence/g,'ai').replace(/brain[ -]?waves?/g,'eeg').replace(/electroencephalogra\w*/g,'eeg')
  .replace(/functional (?:mri|magnetic resonance imaging)/g,'fmri')
  .replace(/magnetic resonance imaging/g,'mri')
  .replace(/\btext[ -]to[ -]speech\b/g,'tts').replace(/\bspeech[ -]to[ -]text\b/g,'asr')
  .replace(/\bdata (sets?)\b/g,'data$1')
  .replace(/[^a-z0-9+]+/g,' ').trim();
const tokens = value => normalize(value)
  .replace(/\b(?:huge|big|massive|large) (?:data(?:sets?)?|collections?)\b/g,'large datasets')
  .split(' ').filter(w=>w && !['a','an','the','and'].includes(w));
const index = new Map(items.map(r=>[r.id, normalize([
  r.name, r.kind+'s', topics[r.topic][0], areaNames(r), r.description,
  r.detail, r.keywords, r.kind==='Model'?'AI ML':''
].join(' '))]));
function containsWords(text, words) {
  return words.every(w=>{
    if(w.length<3 || ['meta','meg','als','aging'].includes(w)) return (' '+text+' ').includes(' '+w+' ');
    if(w.length===3 && w!=='mri') return (' '+text).includes(' '+w);
    return text.includes(w);
  });
}
// The directory is readable without JavaScript. Search opens only matching topics.
const labQuery=find('#labQuery'), labCount=find('#labCount'), clearLabs=find('#clearLabs');
const labIntro=labCount.textContent, labGroups=all('.labGroup');
const labRows=all('.labGroup li');
function matchingLabs(value) {
  const words=tokens(value).filter(w=>w!=='lab' && w!=='labs');
  if(!words.length) return null;
  const topic=labGroups.find(g=>tokens(g.querySelector('h3 span').textContent).join(' ')===words.join(' '));
  if(topic) return [...topic.querySelectorAll('li')];
  const name=normalize(value);
  const named=labRows.filter(row=>{
    const title=row.querySelector('h4').textContent;
    return normalize(title)===name || normalize(title.split(' (')[0])===name;
  });
  if(named.length) return named;
  return labRows.filter(row=>containsWords(normalize(row.textContent+' '+row.dataset.terms),words));
}
let expandedLabs;
labQuery.parentElement.hidden=false;
labQuery.oninput=()=>{
  const hits=matchingLabs(labQuery.value);
  if(hits && !expandedLabs) expandedLabs=all('.labGroup[open]');
  let total=0;
  for(const group of labGroups) {
    let count=0;
    for(const row of group.querySelectorAll('li')) {
      row.hidden=!!hits && !hits.includes(row);
      if(!row.hidden) count++;
    }
    group.hidden=!count;
    if(hits) group.open=!!count;
    else if(expandedLabs) group.open=expandedLabs.includes(group);
    group.querySelector('h3 span:last-child').textContent=count+(count===1?' lab':' labs');
    total+=count;
  }
  if(!hits) expandedLabs=null;
  clearLabs.hidden=!labQuery.value;
  labCount.textContent=!hits ? labIntro : !total ? 'No labs found. Try a name or a term like “sleep”.' :
    total+(total===1?' matching lab':' matching labs');
};
clearLabs.onclick=()=>{
  labQuery.value='';
  labQuery.oninput();
  labQuery.focus();
};

function clearFilters() {
  query.value=field.value=access.value='';
}
function saveButton(r) {
  const on=saved.has(r.id);
  return '<button class="save" data-save="'+r.id+'" aria-pressed="'+on+'" title="'+(on?'Remove from saved':'Save for later')+
    '" aria-label="Save '+htmlEscape(r.name)+'">'+mark+'</button>';
}
function result(r) {
  return '<li class="entry">'+
    '<button class="entryInfo" data-resource="'+r.id+'" aria-label="Details for '+htmlEscape(r.name)+'">'+
      '<span class="entryTitle"><strong>'+htmlEscape(r.name)+'</strong><small>'+r.kind+' · '+htmlEscape(topics[r.topic][0])+'</small></span>'+
      '<span class="entryText">'+htmlEscape(r.description)+'<small>'+htmlEscape(r.detail)+'</small></span>'+
      '<span class="entryAccess">'+accessNames[r.access]+'</span></button>'+
    external(r.source,'Source','go','Source for '+r.name)+saveButton(r)+'</li>';
}
function render(page=1) {
  const words=tokens(query.value);
  const overview=!browseAll && kind==='All' && !query.value.trim() && !field.value && !access.value;
  if(overview!==catalog.hidden || (overview && !areaList.childElementCount)) {
    areaList.innerHTML=overview ? areaButtons() : '';
    areaList.hidden=!overview;
    catalog.hidden=overview;
    find('#projects').classList.toggle('overview',overview);
  }
  query.placeholder=kind==='Dataset'?'Try “large datasets”':kind==='Saved'?'Search saved resources':'Search resources or labs';
  field.textContent=field.value ? areas[field.value][0] : 'All 5 areas';
  const filtered=items.filter(r=>(!field.value || r.areas.includes(field.value)) &&
    (!access.value || r.access===access.value) && containsWords(index.get(r.id),words));
  if(words.length) {
    const rank = r => normalize(r.name)===words.join(' ')?0:containsWords(normalize(r.name),words)?1:2;
    filtered.sort((a,b)=>rank(a)-rank(b));
  }
  const counts={All:filtered.length, Tool:0, Model:0, Dataset:0, Saved:saved.size};
  for(const r of filtered) counts[r.kind]++;
  for(const button of groupButtons) {
    const key=button.dataset.kind;
    button.setAttribute('aria-pressed',String(!overview && key===kind));
    button.querySelector('small').textContent=counts[key];
  }
  matches=filtered.filter(r=>kind==='All'||kind===r.kind||(kind==='Saved'&&saved.has(r.id)));
  const count=matches.length, total=Math.ceil(count/pageSize);
  pageNumber=Math.max(1,Math.min(total,page));
  const start=(pageNumber-1)*pageSize;
  const shown=matches.slice(start,start+pageSize);
  results.innerHTML=shown.map(result).join('');
  summary.textContent=count>pageSize?(start+1)+'–'+(start+shown.length)+' of '+count:count+(count===1?' match':' matches');
  find('#reset').hidden=!(query.value||field.value||access.value);
  const empty=find('#empty'), noneSaved=kind==='Saved'&&!saved.size;
  empty.hidden=!!count;
  empty.querySelector('h3').textContent=noneSaved?'No saved resources yet':'No matches';
  empty.querySelector('p').textContent=noneSaved?'Use the bookmark beside a resource to save it here.':
    filtered.length&&kind!=='All'?'There are matches outside this view.':'Try a shorter search or clear the filters.';
  // A search may match a tool and a lab. Keep local contacts out of resource counts.
  const labs=kind!=='Saved' && words.length && matchingLabs(query.value);
  find('#projects').classList.toggle('labOnly',!filtered.length && !!labs?.length && !field.value && !access.value);
  relatedLabs.hidden=!filtered.length || !labs?.length;
  if(!relatedLabs.hidden) relatedLabs.textContent=labs.length+(labs.length===1?' matching lab':' matching labs')+' →';
  if(!filtered.length && labs?.length) {
    const single=labs.length===1;
    const label=single ? labs[0].querySelector('h4').textContent : labs.length+' matching labs';
    const link=document.createElement('a');
    link.href='#labs';
    link.textContent='View '+label+' →';
    link.onclick=relatedLabs.onclick;
    summary.textContent='0 resources · '+labs.length+(labs.length===1?' lab':' labs');
    empty.querySelector('h3').textContent='Research labs';
    const result=empty.querySelector('p');
    result.replaceChildren(link);
    if(single) {
      const preview=document.createElement('span');
      preview.textContent=labs[0].querySelector('p').textContent;
      result.append(preview);
    }
  }
  find('#broaden').textContent=filtered.length&&!noneSaved?'Search all types':'Browse everything';
  find('#export').disabled=!count;
  find('#export').setAttribute('aria-label','Download '+count+' matching resources as CSV');
  showSaveNotice();
  find('.pagination').hidden=total<=1;
  pages.replaceChildren();
  for(let i=1;i<=total;i++) pages.add(new Option(i,i));
  pages.value=pageNumber;
  find('#pageCount').textContent='of '+total;
  find('#prev').disabled=pageNumber===1;
  find('#more').disabled=pageNumber===total;
}
function showSaveNotice() {
  const note=find('#saveNotice');
  note.hidden = kind!=='Saved' && !(temporary&&saved.size);
  note.textContent=temporary?'Saved for this visit only. Download a CSV to keep your list.':'Saved in this browser. Download a CSV to share your list.';
}
function toggleSaved(button) {
  const id=button.dataset.save;
  if(saved.has(id)) saved.delete(id); else saved.add(id);
  try {localStorage.setItem(saveKey,JSON.stringify([...saved]));} catch {temporary=true;}
  const message=byId.get(id).name+(saved.has(id)?' saved':' removed');
  find('#announce').textContent=message;
  for(const b of all('[data-save="'+id+'"]')) {
    b.setAttribute('aria-pressed',String(saved.has(id)));
    b.title=saved.has(id)?'Remove from saved':'Save for later';
  }
  find('[data-kind="Saved"] small').textContent=saved.size;
  showSaveNotice();
  if(kind==='Saved' && !saved.has(id)) {
    const next=button.closest('li')?.nextElementSibling?.querySelector('.save')?.dataset.save;
    render(pageNumber);
    if(!dialog.open) (find('[data-save="'+next+'"]')||find('#results .save')||find('#broaden')).focus({preventScroll:true});
  }
}
function goToResults() {
  const library=find('#projects');
  library.focus({preventScroll:true});
  library.scrollIntoView({block:'start'});
}
function move(page) {
  render(page);
  goToResults();
}
find('#more').onclick=()=>move(pageNumber+1);
find('#prev').onclick=()=>move(pageNumber-1);
pages.onchange=()=>move(Number(pages.value));
relatedLabs.onclick=()=>{labQuery.value=query.value;labQuery.oninput();};
find('#areaHome').onclick=()=>{
  clearFilters();
  kind='All';
  browseAll=false;
  render();
  goToResults();
};
query.oninput=access.onchange=()=>render();
query.onkeydown=e=>{
  if(e.key!=='Enter' || e.isComposing) return;
  e.preventDefault();
  find('#areaList button, .entryInfo, #empty a')?.focus();
};
find('#reset').onclick=()=>{clearFilters();render();query.focus();};
find('#broaden').onclick=()=>{
  if(!Number(find('[data-kind="All"] small').textContent)||!saved.size&&kind==='Saved') clearFilters();
  kind='All';browseAll=true;render();query.focus();
};
for(const button of groupButtons) button.onclick=()=>{
  if(button.dataset.kind==='Saved' && kind!=='Saved') clearFilters();
  kind=button.dataset.kind;
  browseAll=true;
  render();
  if(find('#projects').getBoundingClientRect().top>36) goToResults();
};
// Nav links jump to sections without hiding the rest of the guide.

function route() {
  const type={'#tools':'Tool','#models':'Model','#datasets':'Dataset'}[location.hash];
  const target=document.getElementById(location.hash.slice(1));
  const section=target?.closest('main > section[id]') || find('#projects');
  for(const a of all('#navLinks a')) {
    if(a.hash==='#'+section.id) a.setAttribute('aria-current','location');
    else a.removeAttribute('aria-current');
  }
  if(type) {
    clearFilters();
    kind=type;
    render();
  }
  if(!type && !target?.closest('main > section[id]')) return;
  if(target?.matches('.labGroup') && labQuery.value) {
    labQuery.value='';
    labQuery.oninput();
  }
  if(target?.matches('details')) target.open=true;
  section.focus({preventScroll:true});
  (target || section).scrollIntoView({block:'start'});
}
window.addEventListener('hashchange',route);
render();
route();

function downloadFile(filename,contents,type) {
  const anchor=document.createElement('a');
  anchor.download=filename;
  anchor.href=URL.createObjectURL(new Blob([contents],{type}));
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(anchor.href),30000);
}
find('#export').onclick=()=>{
  const rows=[['Name','Type','Area','Topic','Description','Format or size','Access','Source','More','Second link','Usage','Terms']];
  for(const r of matches) rows.push([r.name,r.kind,areaNames(r),topics[r.topic][0],r.description,r.detail,r.access,r.source,r.link,r.reference,r.info,r.terms]);
  const csv=rows.map(row=>row.map(v=>'"'+v.replaceAll('"','""')+'"').join(',')).join('\r\n');
  downloadFile('UNC-Neurotech-'+(kind==='Saved'?'saved':'resources')+'.csv','\uFEFF'+csv,'text/csv;charset=utf-8');
};

const dialog=find('#detail'), reader=find('#reader'), back=find('#back');
const parentLinks=[];
function relatedLink(id) {
  const r=byId.get(id);
  return '<button class="noteLink" data-resource="'+id+'"><span>'+htmlEscape(r.name)+' ›</span><small>'+r.kind+'</small></button>';
}
function resourcePanel(id) {
  const r=byId.get(id);
  return '<div class="heading"><h2>'+htmlEscape(r.name)+'</h2>'+saveButton(r)+'</div>'+
    '<p class="meta">'+r.kind+' · '+htmlEscape(topics[r.topic][0])+' · '+accessNames[r.access]+'</p>'+
    '<p>'+htmlEscape(r.description)+'</p><p class="meta">'+htmlEscape(r.detail)+'</p>'+
    '<div class="cta">'+external(r.source,r.kind==='Dataset'?'View dataset':r.kind==='Model'?'Model page':'Visit source','action')+
    external(r.reference,r.link)+'</div>'+
    (r.info?'<p>'+htmlEscape(r.info)+'</p>':'')+
    (r.terms?'<p>'+htmlEscape(r.terms)+'</p>':'')+
    (r.reading?'<h3>Companion reading</h3><p>'+external(r.reading.url,r.reading.title)+'</p><p>'+htmlEscape(r.reading.description)+'</p>':'')+
    (r.related?'<h3>Related resources</h3>'+r.related.split(' ').map(relatedLink).join(''):'');
}
function areaButtons() {
  const check='<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 10 4 4 10-10"/></svg>';
  const choices=Object.entries(areas).map(([id,[title,examples]])=>{
    const current=field.value===id;
    return '<button data-area="'+id+'" aria-pressed="'+current+'"><span>'+htmlEscape(title)+
      '<small>'+htmlEscape(examples)+'</small></span><span aria-hidden="true">'+(current?check:'›')+'</span></button>';
  });
  return choices.join('');
}
function areaMenu() {
  return '<h2>Browse by area</h2><div class="areaMenu">'+areaButtons()+'</div>'+
    (field.value?'<button class="under" data-area="">Show all areas</button>':'');
}
function openPanel(trigger) {
  if(dialog.open) {
    const top=dialog.scrollTop;
    const content=document.createDocumentFragment();
    content.append(...reader.childNodes);
    parentLinks.push({content,top,trigger});
  }
  reader.replaceChildren();
  const {resource,page}=trigger.dataset;
  if(resource) reader.innerHTML=resourcePanel(resource);
  else if(page==='areas') reader.innerHTML=areaMenu();
  else {
    reader.append(document.getElementById(page).content.cloneNode(true));
    reader.querySelectorAll('a').forEach(a=>{a.target='_blank';a.rel='noopener';});
  }
  reader.querySelector('h2').id='readerTitle';
  back.hidden=!parentLinks.length;
  if(!dialog.open) {
    // WebKit doesn't focus clicked buttons. Give the dialog a return target.
    trigger.focus({preventScroll:true});
    dialog.showModal();
  }
  dialog.scrollTop=0;
  (back.hidden?find('#close'):back).focus({preventScroll:true});
}
back.onclick=()=>{
  const parent=parentLinks.pop();
  reader.replaceChildren(parent.content);
  for(const btn of reader.querySelectorAll('[data-save]')) {
    const kept=saved.has(btn.dataset.save);
    btn.setAttribute('aria-pressed',String(kept));
    btn.title=kept?'Remove from saved':'Save for later';
  }
  back.hidden=!parentLinks.length;
  dialog.scrollTop=parent.top;
  parent.trigger.focus({preventScroll:true});
};
find('#close').onclick=()=>dialog.close();
dialog.onclose=()=>{
  parentLinks.length=0;
  reader.replaceChildren();
};
dialog.onclick=e=>{
  const box=dialog.getBoundingClientRect();
  if(e.target===dialog && (e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)) dialog.close();
};
document.addEventListener('click',e=>{
  if(!e.target.closest('.menuToggle')) menu(false);
  const trigger=e.target.closest('[data-resource],[data-page],[data-save],[data-area]');
  if(!trigger) return;
  e.preventDefault();
  const {save,area}=trigger.dataset;
  if(area!==undefined) {
    field.value=area;
    browseAll=true;
    const fromHome=!dialog.open;
    dialog.close();
    render();
    if(fromHome || find('#projects').getBoundingClientRect().top>36) goToResults();
  } else if(save) toggleSaved(trigger);
  else openPanel(trigger);
});

if(!matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
  const entrance = new IntersectionObserver(entries=>{
    for(const entry of entries) if(entry.isIntersecting) {
      entrance.unobserve(entry.target);
      entry.target.classList.add('intro');
    }
  });
  for(const el of all('.modelControls,.kinds,.filters,.resultsBar,.exampleHeader,.switcher button,.range,.typeExample,.closing .brand,.closing p,.closing>div+div')) entrance.observe(el);
}
