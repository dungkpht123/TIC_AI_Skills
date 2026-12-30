// Interactive design sample only. All state is in this tab and stays in memory.
'use strict';
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const escapeText = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

const paths = {
  folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6',search:'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 5 6',
  play:'M6 4.5q0-2 2-1L20 11q1 1 0 2L8 20.5q-2 1-2-1Z',leftPanel:'M3 4h18v16H3zM9 4v16',
  bottomPanel:'M3 4h18v16H3zM3 14h18',rightPanel:'M3 4h18v16H3zM15 4v16',
  files:'M8 3h8l5 5v13H8zM16 3v6h5M5 17H3V6h2',branch:'M6 3v12m3 3a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM18 9a3 3 0 1 1 0-6 3 3 0 1 1 0 6Zm0 0c0 6-3 9-9 9',
  terminal:'M3 4h18v16H3zM7 9l3 3-3 3m6 0h4',stars:'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9Zm8-2v6m-3-3h6',
  sliders:'M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10M9 4v4h4V4ZM14 10v4h4v-4ZM6 16v4h4v-4Z',
  collapse:'m7 3 5 5 5-5M7 21l5-5 5 5M5 12h14',copy:'M8 8h12v13H8zM4 16V3h12',
  expand:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',monitor:'M3 4h18v13H3zM8 21h8m-4 0v-4',
  activity:'M2 12h5l3-8 4 16 3-8h5',refresh:'M20 11a8 8 0 1 0-2 7M20 4v7h-7',
  close:'m6 6 12 12M6 18 18 6',rotate:'M8 17c-9-2-8-10 4-10s13 8 4 10M5 13l4 4-4 3',
  history:'M3 12a9 9 0 1 1 3 7M3 5v7h7m2-5v6l4 2',plus:'M12 5v14M5 12h14',
  clip:'M20 11 11 20a6 6 0 0 1-8-8l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l9-9',
  up:'M12 20V4m-7 7 7-7 7 7',shield:'M12 2 4 6v5q1 8 8 11 7-3 8-11V6zM9 12l2 2 4-5',
  check:'M5 12l5 5L20 7',code:'m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16',
  stop:'M6 6h12v12H6z',time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l4 2',
  diff:'M4 4h16v16H4ZM12 4v16M6 12h4m-2-2v4m6-2h4'
};
const svg = name => `<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const icon = name => `<i class="ico">${svg(name)}</i>`;
$$('[data-icon]').forEach(el => { el.classList.add('ico'); el.innerHTML = svg(el.dataset.icon); });
let toastTimeout;
function notify(message) {
  const box = $('#toast');
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => box.hidden = true, 2800);
}

// Sample source for the editor. The preview uses the offline renderer in cat.js.
const files = {
  'main.js': `import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createCat } from './cat.js';
import './style.css';

// Khởi tạo khung cảnh 3D
const { innerWidth: width, innerHeight: height } = window;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
camera.position.set(0, 2, 6);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(width, height);
document.body.appendChild(renderer.domElement);

// Thêm mèo vào khung cảnh
const cat = createCat();
scene.add(cat);

const light = new THREE.HemisphereLight(0xfff6e8, 0x7060b3, 2);
scene.add(light);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 1, 0);

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});`,
  'cat.js': `import * as THREE from 'three';

export function createCat() {
  const cat = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({
    color: 0xff994a,
    flatShading: true,
  });

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.84, 16, 12), coat
  );
  head.position.y = 1.6;
  cat.add(head);

  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.64, 16, 12), coat
  );
  body.position.y = 0.75;
  cat.add(body);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.76, 4), coat
    );
    ear.position.set(side * 0.52, 2.28, 0);
    cat.add(ear);
  }

  return cat;
}`,
  'style.css': `:root {
  color-scheme: dark;
  background: #17182b;
}

body {
  margin: 0;
  overflow: hidden;
}

canvas {
  display: block;
  width: 100vw;
  height: 100vh;
  cursor: grab;
}

canvas:active {
  cursor: grabbing;
}`,
  'index.html': `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8">
    <title>Mèo 3D</title>
  </head>
  <body>
    <script type="module" src="/src/main.js"></script>
  </body>
</html>`,
  'package.json': `{
  "name": "tic-ai-mini-pilot",
  "private": true,
  "scripts": {
    "dev": "vite",
    "build": "vite build"
  },
  "dependencies": {
    "three": "^0.180.0"
  },
  "devDependencies": {
    "vite": "^8.0.0"
  }
}`,
  'README.md': `# TIC AI Mini Pilot

## Mèo 3D

Kéo để xoay mô hình. Cuộn để thay đổi kích thước.

## Khởi động

npm install
npm run dev`
};
const names = Object.keys(files);
const previous = {'main.js':"import './style.css';\n\ndocument.body.textContent = 'Hello';", 'cat.js':'', 'style.css':'body {\n  margin: 0;\n}'};
const changes = Object.keys(previous);
const ext = file => file.split('.').at(-1);
const badge = file => `<span class="ext ${ext(file)}">${({js:'JS',html:'&lt;/&gt;',css:'#',json:'{}',md:'M↓'})[ext(file)]}</span>`;
const path = file => (changes.includes(file) ? 'src/' : '') + file;
const total = text => text ? text.split('\n').length : 0;
const linesChanged = file => `<span class="plus">+${total(files[file])}</span><span class="minus">−${total(previous[file])}</span>`;
let active = 'main.js', tabs = [...changes], pane = 'files', dock = 'preview', currentLine = 8;
let showDiff = false, rootOpen = true, srcOpen = true, reviewed = new Set();
const pending = () => changes.filter(file => !reviewed.has(file));

function togglePanel(name, visible) {
  const cls = 'hide-' + name;
  document.body.classList.toggle(cls, visible === undefined ? !document.body.classList.contains(cls) : !visible);
  if (name === 'dock') document.body.classList.remove('expanded');
  if (visible !== false && matchMedia('(max-width:880px)').matches && !document.body.classList.contains(cls)) {
    if (name === 'tree') document.body.classList.add('hide-chat');
    if (name === 'chat') document.body.classList.add('hide-tree');
  }
  syncButtons();
}
function syncButtons() {
  for (const key of ['Tree','Dock','Chat']) {
    const on = !document.body.classList.contains('hide-'+key.toLowerCase());
    const btn = $('#toggle'+key);
    btn.classList.toggle('active',on);
    btn.setAttribute('aria-pressed',String(on));
  }
  $$('[data-pane]').forEach(el => el.classList.toggle('active',el.dataset.pane === pane && !document.body.classList.contains('hide-tree')));
}
function showPane(next) {
  pane = next;
  togglePanel('tree',true);
  drawTree();
  if (pane === 'search') $('#find').focus();
}
function drawTree() {
  $('#paneLabel').textContent = {files:'Tệp dự án',search:'Tìm trong mã',diff:'Thay đổi'}[pane];
  $('#find').hidden = pane !== 'search';
  $('#collapse').hidden = pane !== 'files';
  const fileButton = (file, depth='child', line=0) => {
    const added = !previous[file];
    const status = pending().includes(file) ? `<b class="mark ${added?'new':''}">${added?'A':'M'}</b>` : '';
    return `<button class="file ${depth} ${active===file?'active':''}" data-open="${file}" data-line="${line}">${badge(file)}${file}${line?`<small>L${line}</small>`:status}</button>`;
  };
  const tree = $('#tree');
  if (pane === 'files') {
    tree.innerHTML = `<button id="root" class="group" aria-expanded="${rootOpen}">${icon(rootOpen?'down':'right')}TIC_AI_Mini_Pilot</button>`;
    if (rootOpen) tree.innerHTML += `<button id="src" class="folder" aria-expanded="${srcOpen}">${icon(srcOpen?'down':'right')}${icon('folder')}src</button>`
      + (srcOpen ? changes.map(file => fileButton(file,'nested')).join('') : '')
      + names.slice(3).map(file => fileButton(file)).join('');
  } else if (pane === 'diff') {
    tree.innerHTML = pending().map(file => fileButton(file,'')).join('') || '<p class="emptyMsg">Đã duyệt hết thay đổi.</p>';
  } else {
    const q = $('#find').value.trim().toLowerCase();
    tree.innerHTML = (q ? names.flatMap(file => files[file].split('\n').map((line,i) => line.toLowerCase().includes(q)?fileButton(file,'',i+1):'')).join('') : names.map(file=>fileButton(file,'')).join('')) || '<p class="emptyMsg">Không tìm thấy kết quả.</p>';
  }
}
function highlight(line) {
  const syntax = /\/\/.*|'[^']*'|"[^"]*"|\b(?:import|from|const|export|function|return|true|false|new|of|for|let)\b|\b(?:0x[\da-f]+|\d+(?:\.\d+)?)\b|[a-zA-Z_$][\w$]*|[{}=()[\],;.*:]/gi;
  let html = '', pos = 0;
  for (const {0:t,index} of line.matchAll(syntax)) {
    html += escapeText(line.slice(pos,index));
    pos = index+t.length;
    const cls = t.startsWith('//')?'comment':/^['"]/.test(t)?'str':/^\d/.test(t)?'num':
      /^(import|from|const|export|function|return|new|of|for|let)$/.test(t)?'kw':/^(true|false)$/.test(t)?'num':
      /^[A-Z]/.test(t)?'obj':!/[a-z]/i.test(t)?'punc':line[pos]==='('?'fun':line[index-1]==='.'?'prop':'';
    html += cls ? `<span class="${cls}">${escapeText(t)}</span>` : escapeText(t);
  }
  return html.replace(/^(  )+/,spaces=>'<span class="indent">  </span>'.repeat(spaces.length/2));
}
function drawEditor() {
  $('#openFiles').innerHTML = tabs.map(file=>`<div class="tab ${active===file?'active':''}"><button data-open="${file}">${badge(file)}${file}</button><button title="Đóng ${file}" data-close="${file}">${icon('close')}</button></div>`).join('');
  $('#crumb').innerHTML = `${path(active).includes('/')?'src '+icon('right'):''} ${badge(active)} ${active}`;
  if (showDiff) $('#crumb').innerHTML += `<div class="reviewBtns">${linesChanged(active)}<button id="backCode">Mã</button>${reviewed.has(active)?'Đã duyệt':'<button class="primary" id="acceptOne">Duyệt tệp</button>'}</div>`;
  const rows = (text,kind='') => text ? text.split('\n').map((line,i)=>`<div class="row ${kind || (i+1===currentLine?'current':'')}" data-num="${kind==='add'?'+':kind==='remove'?'−':i+1}">${highlight(line)}</div>`).join('') : '';
  $('#source').innerHTML = `<div class="lines">${showDiff?rows(previous[active],'remove')+rows(files[active],'add'):rows(files[active])}</div>`;
  $('.language').textContent = {js:'JavaScript',css:'CSS',html:'HTML',md:'Markdown',json:'JSON'}[ext(active)];
  $('#location').textContent = showDiff ? 'So sánh tệp' : 'Dòng '+currentLine;
}
function openFile(file,diff=false,line=0) {
  document.body.classList.remove('expanded');
  if (innerWidth<=1120) togglePanel('tree',false);
  if (innerWidth<=880) togglePanel('chat',false);
  active = file;
  if (!tabs.includes(file)) tabs.push(file);
  currentLine = line || 1;
  showDiff = diff && changes.includes(file);
  drawTree(); drawEditor();
  $('#source').scrollTo(0,0);
  $('.tab.active').scrollIntoView({block:'nearest',inline:'nearest'});
  if(line) $('.row.current')?.scrollIntoView({block:'nearest'});
}
$('#tree').onclick = event => {
  const button=event.target.closest('button');
  if (!button) return;
  if (button.id==='root') rootOpen=!rootOpen;
  else if (button.id==='src') srcOpen=!srcOpen;
  else return openFile(button.dataset.open,pane==='diff',Number(button.dataset.line));
  drawTree();
};
$('#openFiles').onclick = event => {
  const button=event.target.closest('button');
  if (!button) return;
  const {open,close}=button.dataset;
  if (open) return openFile(open);
  if (tabs.length===1) return notify('Giữ một tệp mở trong bản mẫu.');
  tabs=tabs.filter(file=>file!==close);
  if (active===close) openFile(tabs.at(-1));
  else drawEditor();
};
$('#source').onclick = event => {
  const row=event.target.closest('.row');
  if (!row || showDiff) return;
  $('.row.current')?.classList.remove('current');
  row.classList.add('current');
  currentLine=Number(row.dataset.num);
  $('#location').textContent='Dòng '+currentLine;
};
$('#copy').onclick = async () => {
  try { await navigator.clipboard.writeText(files[active]); notify('Đã sao chép mã mẫu của '+active); }
  catch { notify('Trình duyệt chưa cho phép sao chép.'); }
};
$('#find').oninput=drawTree;
$('#collapse').onclick=()=>{srcOpen=rootOpen=!rootOpen; drawTree();};
$('#flowToggle').onclick=()=>{ $('#steps').hidden=!$('#steps').hidden; $('#flowToggle').setAttribute('aria-expanded',String(!$('#steps').hidden)); };
const initial = 'Tạo web 3D con mèo đơn giản, cho phép xoay bằng chuột.';
let role='Code', attached='', running=false, timeout, started, progress;
const thread = $('#thread');
const check = `<span class="status">${icon('check')}</span>`;
function drawReview() {
  const todo=pending(), n=todo.length;
  $('#count').textContent=n;
  $('#count').hidden=!n;
  $('#reviewStatus').textContent=n? n+' tệp chờ duyệt':'Đã duyệt 3 tệp';
  $('#steps').innerHTML=`<li>${check}Lập kế hoạch<small>08s</small></li><li>${check}Viết mã<small>34s</small></li>
    <li>${n?'<span class="status pending"></span>':check}${n?'Chờ duyệt':'Đã duyệt'}<small>${3-n}/3</small></li>`;
  if ($('#review')) $('#review').innerHTML=n?`<div class="card">
    <div class="summary">${icon('files')}${n} tệp thay đổi
    <span class="end plus">+${todo.reduce((sum,f)=>sum+total(files[f]),0)}</span>
    <span class="minus">−${todo.reduce((sum,f)=>sum+total(previous[f]),0)}</span></div>
    ${todo.map(f=>`<button class="diffLine" data-diff="${f}">${badge(f)}${f}${linesChanged(f)}${icon('right')}</button>`).join('')}
    <div class="reviewBtns"><button id="inspect">${icon('diff')}Xem diff</button><button class="primary" id="accept">${icon('check')}Duyệt ${n} tệp</button></div>
    </div>` : `<div class="confirmed">${icon('check')}Đã duyệt cả 3 tệp trong bản mẫu.</div><button id="undo">Hoàn tác</button>`;
  drawTree();
}
function review(filesToAccept) {
  filesToAccept.forEach(f=>reviewed.add(f));
  drawReview();
  drawEditor();
  notify('Đã duyệt trong bản mẫu. Không có tệp nào được ghi.');
}
$('#crumb').onclick=e=>{
  if (e.target.closest('#backCode')) openFile(active);
  if (e.target.closest('#acceptOne')) review([active]);
};
function setRole(value) {
  role=value;
  $('#agent').innerHTML=icon(role==='Code'?'code':'files')+role+icon('down');
  $('#prompt').placeholder=role==='Code'?'Yêu cầu AI chỉnh sửa mã…':'Lập kế hoạch, chỉ đọc tệp…';
}
const entry = (agent,status) => `<div class="entry"><span class="bot">${icon('stars')}</span><strong>${agent} Agent</strong><span class="meta">${icon('time')}${status}</span></div>`;
const bubble = message => `<p class="bubble">${escapeText(message)}</p>`;
const logLines = ['Architect đọc README.md','Code tạo src/cat.js','Code sửa main.js và style.css'];
function showExample() {
  reviewed.clear();
  thread.innerHTML=bubble(initial)+entry('Code','42 giây')+`<p>Mình đã dựng chú mèo 3D bằng <b>Three.js</b>. Kéo để xoay mô hình và cuộn để phóng to hoặc thu nhỏ.</p>
  <button class="details" aria-expanded="false">${icon('check')}Hoàn thành 3 bước ${icon('right')}</button>
  <div class="log" hidden>${logLines.join('<br>')}</div><div id="review"></div>`;
  drawReview();
  thread.scrollTop=0;
}
function attachFile(file='') {
  attached=file;
  $('#attachment').hidden=!file;
  $('#attachment').innerHTML=file?`<button type="button">${badge(file)}${file}${icon('close')}</button>`:'';
}
$('#attach').onclick=()=>attachFile(active);
$('#attachment').onclick=()=>attachFile();
function finishDemo(cancelled=false) {
  clearInterval(timeout);
  running=false;
  $('#send').innerHTML=icon('up');
  $('#send').classList.remove('stop');
  $('#send').title='Gửi yêu cầu mẫu';
  for(const id of ['prompt','agent','newChat','history','attach']) $('#'+id).disabled=false;
  progress.innerHTML=entry(role,cancelled?'Đã dừng':'Xong · 6 giây')+(cancelled?'<p>Đã dừng lượt mô phỏng.</p>':
    role==='Architect'?'<p><b>Kế hoạch mẫu</b></p><ol><li>Dựng hình trong cat.js.</li><li>Thêm điều khiển xoay vào main.js.</li><li>Kiểm tra khung xem trước.</li></ol><button id="handoff">Chuyển sang Code Agent</button>':
    '<p>Đã chạy thử quy trình. Bản mẫu chỉ minh họa với dự án mèo 3D.</p><button id="follow">Mở lại 3 thay đổi mẫu</button>');
  thread.scrollTop=thread.scrollHeight;
}
function simulate(message) {
  if(running) return;
  started=Date.now();
  running=true;
  thread.insertAdjacentHTML('beforeend',bubble(message+(attached?'\n@'+path(attached):'')));
  attachFile();
  progress=document.createElement('div');
  thread.append(progress);
  $('#send').innerHTML=icon('stop');
  $('#send').classList.add('stop');
  $('#send').title='Dừng mô phỏng';
  for(const id of ['prompt','agent','newChat','history','attach']) $('#'+id).disabled=true;
  const tick=()=>{
    const s=Math.floor((Date.now()-started)/1000);
    if(s>=6) return finishDemo();
    const step= Math.floor(s/2);
    const tasks=role==='Code'?['Đọc tệp dự án','Chuẩn bị thay đổi trong cat.js','Tổng hợp thay đổi']:['Đọc README.md','Phân tích yêu cầu','Lập kế hoạch'];
    progress.innerHTML=entry(role,`Mô phỏng · ${s}s`)+`<p>${step+1}/3 · ${tasks[step]}…</p>`;
    thread.scrollTop=thread.scrollHeight;
  };
  tick();
  timeout=setInterval(tick,500);
}
$('#composer').onsubmit=e=>{
  e.preventDefault();
  if(running) return finishDemo(true);
  const prompt=$('#prompt');
  if (!prompt.value.trim()) {prompt.focus(); return notify('Nhập yêu cầu để thử luồng Agent.');}
  simulate(prompt.value.trim());
  prompt.value='';
};
$('#prompt').onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing) {e.preventDefault();$('#composer').requestSubmit();}
};
thread.onclick=e=>{
  const btn=e.target.closest('button');
  if(!btn) return;
  if(btn.dataset.diff) openFile(btn.dataset.diff,true);
  if(btn.matches('.details')) {
    const log=btn.nextElementSibling;
    log.hidden=!log.hidden;
    btn.setAttribute('aria-expanded',String(!log.hidden));
    btn.lastElementChild.innerHTML=svg(log.hidden?'right':'down');
  }
  if(btn.id==='inspect') {showPane('diff');openFile(pending()[0],true);}
  if(btn.id==='accept') review(pending());
  if(btn.id==='undo') {reviewed.clear();drawReview();drawEditor();}
  if(btn.id==='handoff'&&!running) {setRole('Code');simulate('Triển khai kế hoạch vừa lập.');}
  if(btn.id==='follow'&&!running) {showExample();openFile('main.js');showDock('preview');}
};
$('#newChat').onclick=()=>{
  thread.innerHTML='<p class="muted">Thử gửi một yêu cầu để xem quy trình mô phỏng. Dùng Lịch sử để quay lại dự án mèo 3D.</p>';
  attachFile();
  $('#prompt').value='';
  $('#prompt').focus();
};
function showDock(name) {
  dock=name;
  togglePanel('dock',true);
  $$('.dockHead [data-dock]').forEach(button=>button.classList.toggle('active',button.dataset.dock===name));
  $('#scene').hidden=$('#resetView').hidden=name!=='preview';
  $('#console').hidden=name==='preview';
  $('#console').innerHTML=name==='terminal'
    ? '<span class="comment"># Terminal mô phỏng</span>\n<span class="plus">➜</span> npm run dev\n<span class="plus">✓</span> Vite  ·  http://localhost:5173/'
    : '<span class="comment">Nhật ký mẫu</span>\n'+logLines.map((text,i)=>`<span class="accent">${['00:00','00:08','00:32'][i]}</span>  ${text}`).join('\n');
}
function showDialog(title,rows,filter=false) {
  const menu=$('#menu');
  $('#menu h2').textContent=title;
  const choices=$('#choices');
  choices.innerHTML=filter?'<input id="filter" placeholder="Tìm tệp hoặc lệnh…" aria-label="Tìm tệp hoặc lệnh">':'';
  for (const [title,detail,action] of rows) {
    const el=document.createElement('button');
    el.innerHTML=`${title}<small>${detail}</small>`;
    el.onclick=()=>{menu.close();action();};
    choices.append(el);
  }
  menu.showModal();
  if (filter) {
    $('#filter').focus();
    $('#filter').oninput=e=>$$('#choices button').forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(e.target.value.toLowerCase()));
    $('#filter').onkeydown=e=>{if (e.key==='Enter') $('#choices button:not([hidden])')?.click();};
  }
}
$('#dismiss').onclick=()=>$('#menu').close();
$('#menu').onclick=e=>{if(e.target===$('#menu')) $('#menu').close();};
$('#quick').onclick=$('#locate').onclick=$('#project').onclick=()=>showDialog('Mở nhanh',[
  ...names.map(f=>[badge(f)+path(f),'Tệp',()=>openFile(f)]),
  [icon('monitor')+'Xem trước','',()=>showDock('preview')],
  [icon('branch')+'Thay đổi','',()=>showPane('diff')],
  [icon('stars')+'Trợ lý AI','Ctrl I',()=>togglePanel('chat',true)]
],true);
$('#history').onclick=()=>showDialog('Lịch sử mẫu',[[icon('history')+'Trang web mèo 3D','Khôi phục bản mẫu',()=>{showExample();drawEditor();}]]);
$('#agent').onclick=()=>showDialog('Chọn Agent',[
  [icon('code')+'Code','Đề xuất sửa tệp',()=>setRole('Code')],
  [icon('files')+'Architect','Chỉ đọc và lập kế hoạch',()=>setRole('Architect')]
]);
$('#model').onclick=()=>showDialog('Mô hình minh họa',[[icon('check')+'Qwen 2.5 1.5B','Ollama · Không gọi API',()=>{}]]);
$('#settings').onclick=()=>showDialog('Cỡ chữ mã nguồn',[12,14,16,18].map(px=>['Mã nguồn',px+' px',()=>document.documentElement.style.setProperty('--code',px+'px')]));
for(const name of ['tree','chat','dock']) $('#toggle'+name[0].toUpperCase()+name.slice(1)).onclick=()=>togglePanel(name);
$('#chatToggle').onclick=$('#toggleChat').onclick;
$('#closeChat').onclick=()=>togglePanel('chat',false);
$('#closeDock').onclick=()=>togglePanel('dock',false);
$('#terminalToggle').onclick=()=>showDock('terminal');
$('#branch').onclick=()=>showPane('diff');
$('#previewToggle').onclick=()=>{
  if(innerWidth<=880) togglePanel('chat',false);
  if(innerWidth<=1120) togglePanel('tree',false);
  if(dock==='preview'&&!document.body.classList.contains('hide-dock')) document.body.classList.toggle('expanded');
  else showDock('preview');
};
$('#expand').onclick=()=>document.body.classList.toggle('expanded');
let restore=null;
$('#focus').onclick=()=>{
  if(restore) {
    for (const [key,show] of restore) togglePanel(key,show);
    restore=null;
  } else {
    restore=['chat','tree','dock'].map(key=>[key,!document.body.classList.contains('hide-'+key)]);
    for(const [key] of restore) togglePanel(key,false);
  }
};
$$('[data-pane]').forEach(btn=>btn.onclick=()=>{
  if(pane===btn.dataset.pane&&!document.body.classList.contains('hide-tree')) togglePanel('tree',false);
  else showPane(btn.dataset.pane);
});
$$('[data-dock]').forEach(btn=>btn.onclick=()=>showDock(btn.dataset.dock));
const splitter=$('.splitter');
function resizeDock(height) {
  const limit=$('.work').offsetHeight;
  document.documentElement.style.setProperty('--dock',Math.max(110,Math.min(height,limit-125))+'px');
}
splitter.onpointerdown=e=>splitter.setPointerCapture(e.pointerId);
splitter.onpointermove=e=>{if(splitter.hasPointerCapture(e.pointerId))resizeDock($('.work').getBoundingClientRect().bottom-e.clientY);};
splitter.onkeydown=e=>{if(['ArrowUp','ArrowDown'].includes(e.key)) resizeDock($('.dock').offsetHeight+(e.key==='ArrowUp'?20:-20));};
document.addEventListener('keydown',e=>{
  if($('#menu').open)return;
  if (e.key==='Escape'&&restore) $('#focus').click();
  if (e.key==='Escape') document.body.classList.remove('expanded');
  if (!e.ctrlKey&&!e.metaKey) return;
  const target={k:'#quick',i:'#toggleChat',b:'#toggleTree'}[e.key.toLowerCase()];
  if(target) {e.preventDefault();$(target).click();}
});
matchMedia('(max-width:1120px)').onchange=e=>togglePanel('tree',!e.matches);
matchMedia('(max-width:880px)').onchange=e=>togglePanel('chat',!e.matches);
if(innerWidth<=1120) togglePanel('tree',false);
if(innerWidth<=880) togglePanel('chat',false);
showDock('preview');
setRole('Code');
showExample();
drawEditor();
syncButtons();
$$('button[title]').forEach(b=>{ if (!b.textContent.trim()) b.setAttribute('aria-label',b.title); });
