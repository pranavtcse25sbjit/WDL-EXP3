// ── STATE ──────────────────────────────
const S = {
  cpu:63, ram:70, swap:14, netIn:9.2, netOut:3.7, netBw:46,
  temp:58, load:1.84, diskData:86,
  logLines:[], logFilter:'all', logPaused:false,
  uptime: 312*86400 + 7*3600 + 14*60,
  interval:5000, timer:null,
  alerts:[
    {id:1,lvl:'error',title:'Redis stopped',     msg:'OOM exit code 1. Memory exceeded.',             time:'14:31:58',acked:false},
    {id:2,lvl:'warn', title:'Disk /data at 86%', msg:'Consider expanding storage.',                   time:'14:31:10',acked:false},
    {id:3,lvl:'warn', title:'Elasticsearch slow',msg:'JVM heap at 78%. GC pressure detected.',        time:'14:28:00',acked:false}
  ],
  svcs:[
    {name:'nginx',        port:':80/:443', mem:'34 MB',  st:'running'},
    {name:'postgres',     port:':5432',    mem:'512 MB', st:'running'},
    {name:'redis',        port:':6379',    mem:'—',      st:'stopped'},
    {name:'node',         port:':3000',    mem:'210 MB', st:'running'},
    {name:'elasticsearch',port:':9200',    mem:'1.2 GB', st:'degraded'},
    {name:'docker',       port:'daemon',   mem:'88 MB',  st:'running'},
    {name:'prometheus',   port:':9090',    mem:'156 MB', st:'running'},
    {name:'cron',         port:'system',   mem:'4 MB',   st:'running'},
  ],
  ctrs:[
    {name:'app_web_1',   img:'node:20-alpine', ports:'3000→3000',cpu:4.2, mem:'210 MB',up:'6d 12h', st:'running'},
    {name:'app_worker_3',img:'node:20-alpine', ports:'—',        cpu:18.7,mem:'340 MB',up:'6d 12h', st:'running'},
    {name:'pg_primary',  img:'postgres:16',    ports:'5432→5432',cpu:9.1, mem:'512 MB',up:'12d 3h', st:'running'},
    {name:'redis_cache', img:'redis:7-alpine', ports:'6379→6379',cpu:0,   mem:'—',     up:'Exited', st:'exited'},
    {name:'prometheus',  img:'prom/prometheus',ports:'9090→9090',cpu:1.4, mem:'156 MB',up:'30d 0h', st:'running'},
  ],
  pool:[
    'INFO   [nginx]      200 GET /api/health — 3ms',
    'INFO   [nginx]      200 GET /dashboard — 12ms',
    'INFO   [postgres]   checkpoint complete: wrote 842 buffers',
    'INFO   [node]       cache hit ratio: 94.3%',
    'INFO   [node]       active connections: 214',
    'INFO   [cron]       backup-db completed in 4.2s',
    'INFO   [docker]     container app_worker_3 healthy',
    'WARN   [disk]       /data usage crossed 85% threshold',
    'WARN   [elasticsearch] JVM heap at 78% — tune GC',
    'ERROR  [redis]      service exited (OOM, exit 1)',
    'ERROR  [postgres]   slow query (1842ms): SELECT * FROM sessions',
  ],
  srvrs:[
    {name:'prod-server-01',ip:'10.0.1.12',os:'Ubuntu 22.04',cpu:63,st:'online', up:'312d 7h'},
    {name:'prod-server-02',ip:'10.0.1.13',os:'Ubuntu 22.04',cpu:41,st:'online', up:'45d 3h'},
    {name:'staging-server',ip:'10.0.2.5', os:'Debian 12',   cpu:18,st:'online', up:'7d 12h'},
    {name:'dev-server-01', ip:'10.0.3.1', os:'Ubuntu 22.04',cpu:0, st:'offline',up:'0'},
  ],
  evPool:[
    {dot:'#60a5fa',title:'Health check passed',  sub:'nginx · /api/health'},
    {dot:'#34d399',title:'Backup completed',      sub:'cron · success'},
    {dot:'#fbbf24',title:'High CPU warning',      sub:'cpu > 80%'},
    {dot:'#f87171',title:'Service error',         sub:'redis · OOM'},
    {dot:'#34d399',title:'Worker recycled',       sub:'node · healthy restart'},
  ],
  evList:[
    {dot:'#60a5fa',title:'Health check passed',sub:'nginx · 3ms',   time:'14:32'},
    {dot:'#f87171',title:'Redis stopped',      sub:'OOM exit 1',    time:'14:31'},
    {dot:'#fbbf24',title:'Slow query',         sub:'postgres 1842ms',time:'14:31'},
    {dot:'#fbbf24',title:'/data > 85%',        sub:'disk alert',    time:'14:30'},
    {dot:'#34d399',title:'Backup done',        sub:'cron 4.2s',     time:'14:30'},
  ]
};
let errC=0,warnC=0,infoC=0;

// ── HELPERS ─────────────────────────────
const $  = id => document.getElementById(id);
const rnd= (a,b,d=0)=>{ const v=Math.random()*(b-a)+a; return d?+v.toFixed(d):Math.round(v); };
const ts = ()=>{ const n=new Date(); return `[${pad(n.getHours())}:${pad(n.getMinutes())}:${pad(n.getSeconds())}]`; };
const pad= n=>String(n).padStart(2,'0');
const set= (id,v)=>{ const e=$(id); if(e) e.textContent=v; };
const sw = (id,v)=>{ const e=$(id); if(e) e.style.width=v+'%'; };

// ── NAVIGATION ──────────────────────────
// Page map: short key -> full IDs
const PAGE_MAP = {
  dash:    { page:'p-dash',     nav:'n-dash',     sb:'s-dash'     },
  servers: { page:'p-servers',  nav:'n-servers',  sb:'s-servers'  },
  logs:    { page:'p-logs',     nav:'n-logs',     sb:'s-logs'     },
  alerts:  { page:'p-alerts',   nav:'n-alerts',   sb:'s-alerts'   },
  settings:{ page:'p-settings', nav:'n-settings', sb:'s-settings' },
};

function go(page) {
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-link,.sb-a').forEach(a=>a.classList.remove('active'));
  const ids = PAGE_MAP[page]; if(!ids) return;
  const pg=$(ids.page); if(pg) pg.classList.add('active');
  const nv=$(ids.nav);  if(nv) nv.classList.add('active');
  const sb=$(ids.sb);   if(sb) sb.classList.add('active');
  if(page==='alerts')  drawAlerts();
  if(page==='servers') drawServers();
  if(page==='logs')    { const a=$('logFull'); if(a) a.value=S.logLines.join('\n'); }
  const nc=$('nC'); if(nc&&nc.classList.contains('show')) bootstrap.Collapse.getInstance(nc)?.hide();
}

// ── CLOCK & UPTIME ───────────────────────
function tick1s() {
  const t=new Date().toUTCString().slice(17,25)+' UTC';
  set('clk',t); set('hTime',t);
  S.uptime++;
  const d=Math.floor(S.uptime/86400), h=Math.floor((S.uptime%86400)/3600), m=Math.floor((S.uptime%3600)/60);
  set('upV',d+'d'); set('upS',h+'h '+m+'m · stable');
}

// ── METRICS UPDATE ───────────────────────
function metrics() {
  S.cpu    = Math.max(10,Math.min(95,S.cpu+rnd(-6,6)));
  S.ram    = Math.max(40,Math.min(90,S.ram+rnd(-2,2)));
  S.swap   = Math.max(5, Math.min(35,S.swap+rnd(-2,2)));
  S.netIn  = rnd(1,20,1); S.netOut=rnd(.5,10,1);
  S.netBw  = Math.round(S.netIn/20*100);
  S.load   = rnd(.4,4,.2); S.temp=rnd(42,75);
  const ram= (S.ram/100*16).toFixed(1);

  set('cpuV',S.cpu+'%');   sw('cpuB',S.cpu);   set('cpuP',S.cpu+'%');
  set('ramV',ram+' GB');   sw('ramB',S.ram);   set('ramP',S.ram+'%');
  set('ramT',S.ram+'%');   set('swP',S.swap+'%'); sw('swB',S.swap);
  set('nIV',S.netIn+' MB/s'); set('nOV',S.netOut); set('nBP',S.netBw+'%');
  sw('nBB',S.netBw); set('nBI',S.netIn+' MB/s');
  set('ldV',S.load); set('tmpV',S.temp+'°C');

  if(Math.random()>.7){
    S.diskData=Math.max(82,Math.min(92,S.diskData+(Math.random()>.4?1:-1)));
    const gb=Math.round(S.diskData/100*500);
    set('dDV',gb+' GB'); set('dDP',S.diskData+'%'); set('dDPb',S.diskData+'%');
    set('dDa',S.diskData); sw('dDB',S.diskData); set('dDI',gb+' / 500 GB');
  }
  S.ctrs.forEach(c=>{ if(c.st==='running') c.cpu=rnd(.5,25,1); });
  drawNet();
}

// ── NETWORK TABLE ────────────────────────
function drawNet() {
  const tb=$('netTb'); if(!tb) return;
  const ifc=[
    {n:'eth0',   ip:'10.0.1.12',  i:S.netIn,       o:S.netOut,      c:rnd(180,250),s:'up'},
    {n:'eth1',   ip:'192.168.1.5',i:rnd(.1,1,1),   o:rnd(.1,.5,1),  c:rnd(10,30), s:'up'},
    {n:'lo',     ip:'127.0.0.1',  i:rnd(10,14,1),  o:rnd(10,14,1),  c:rnd(800,900),s:'up'},
    {n:'docker0',ip:'172.17.0.1', i:rnd(1,3,1),    o:rnd(.5,1.5,1), c:rnd(40,70), s:'warn'},
  ];
  tb.innerHTML=ifc.map(f=>`<tr>
    <td class="tw">${f.n}</td><td>${f.ip}</td>
    <td class="d-none d-md-table-cell" style="color:#34d399">${f.i} MB/s</td>
    <td class="d-none d-md-table-cell" style="color:#60a5fa">${f.o} MB/s</td>
    <td>${f.c}</td><td><span class="pill ${f.s==='up'?'pg':'pa'}">${f.s==='up'?'Up':'Warn'}</span></td>
  </tr>`).join('');
}

// ── SERVICES ─────────────────────────────
function drawSvcs() {
  const c=$('svcC'); if(!c) return;
  c.innerHTML=S.svcs.map(s=>{
    const dc=s.st==='running'?'dg':s.st==='stopped'?'dr':'da';
    const pc=s.st==='running'?'pg':s.st==='stopped'?'pr':'pa';
    const ic=s.st==='running'?'stop-fill':'play-fill';
    const lb=s.st[0].toUpperCase()+s.st.slice(1);
    return `<div class="svc-r py-2 d-flex align-items-center gap-2 px-1">
      <span class="dot ${dc}"></span>
      <span class="fw-semibold text-white" style="width:105px;font-size:13px">${s.name}</span>
      <span class="mono flex-grow-1" style="font-size:11px;color:#475569">${s.port}</span>
      <span class="mono" style="font-size:11px;color:#64748b;min-width:52px;text-align:right">${s.mem}</span>
      <span class="pill ${pc}">${lb}</span>
      <button class="btn btn-sm py-0 px-1" style="font-size:10px;border:1px solid rgba(255,255,255,.1);color:#64748b;background:none;border-radius:4px"
        onclick="toggleSvc('${s.name}')"><i class="bi bi-${ic}"></i></button>
    </div>`;
  }).join('');
}

function toggleSvc(name) {
  const s=S.svcs.find(x=>x.name===name); if(!s) return;
  if(s.st==='running'){ s.st='stopped'; s.mem='—'; toast(`Stopped <b>${name}</b>`,'error'); log('WARN','system',`${name} stopped by admin`); }
  else { s.st='running'; if(s.mem==='—') s.mem='64 MB'; toast(`Started <b>${name}</b>`,'success'); log('INFO','system',`${name} started`); }
  drawSvcs();
}

// ── STORAGE ──────────────────────────────
function drawStorage() {
  const c=$('stgC'); if(!c) return;
  const vols=[
    {ico:'💾',name:'System /',  path:'ext4·SSD',  pct:68,             col:'#f59e0b',lbl:'68/100 GB'},
    {ico:'🗄️',name:'Data /data',path:'xfs·RAID',  pct:S.diskData,     col:'#ef4444',lbl:`${Math.round(S.diskData/100*500)}/500 GB`},
    {ico:'📦',name:'Backups',   path:'ext4·NAS',  pct:41,             col:'#10b981',lbl:'820GB/2TB'},
    {ico:'🐳',name:'Docker',    path:'/var/lib',  pct:29,             col:'#8b5cf6',lbl:'29/100 GB'},
  ];
  c.innerHTML=vols.map((v,i)=>`
    <div class="py-2 ${i<3?'border-bottom':''}" style="border-color:rgba(255,255,255,.05)!important">
      <div class="d-flex align-items-center gap-2 mb-1">
        <span style="font-size:18px">${v.ico}</span>
        <div class="flex-grow-1">
          <div class="fw-semibold text-white" style="font-size:12px">${v.name}</div>
          <div class="mono" style="font-size:10px;color:#475569">${v.path}</div>
        </div>
        <span class="mono" style="font-size:10px;color:${v.pct>85?'#f87171':'#64748b'}">${v.lbl}</span>
      </div>
      <div class="stb"><div class="stf" style="width:${v.pct}%;background:${v.col}"></div></div>
    </div>`).join('');
}

// ── DOCKER ───────────────────────────────
function drawCtrs() {
  const tb=$('ctrTb'); if(!tb) return;
  tb.innerHTML=S.ctrs.map(c=>{
    const pc=c.st==='running'?'pg':c.st==='exited'?'pr':'pa';
    return `<tr>
      <td class="tw">${c.name}</td><td>${c.img}</td>
      <td class="d-none d-md-table-cell">${c.ports}</td>
      <td style="color:${c.cpu>15?'#fbbf24':'#34d399'}">${c.st==='exited'?'—':c.cpu+'%'}</td>
      <td>${c.mem}</td><td>${c.up}</td>
      <td><span class="pill ${pc}">${c.st[0].toUpperCase()+c.st.slice(1)}</span></td>
      <td><button class="btn btn-sm py-0 px-1" style="font-size:10px;border:1px solid rgba(255,255,255,.1);color:#64748b;background:none;border-radius:4px"
        onclick="restartCtr('${c.name}')"><i class="bi bi-arrow-clockwise"></i></button></td>
    </tr>`;
  }).join('');
}

function restartCtr(n) {
  toast(`Restarting <b>${n}</b>…`,'info');
  log('INFO','docker',`${n} restart initiated`);
  setTimeout(()=>{ log('INFO','docker',`${n} restarted`); toast(`<b>${n}</b> restarted`,'success'); },2000);
}

// ── EVENTS ───────────────────────────────
function drawEvents() {
  const c=$('evC'); if(!c) return;
  c.innerHTML=S.evList.slice(0,6).map(e=>`
    <div class="d-flex gap-2 py-2 border-bottom" style="border-color:rgba(255,255,255,.05)!important">
      <span class="mono" style="font-size:10px;color:#475569;min-width:40px;padding-top:2px">${e.time}</span>
      <span style="width:7px;height:7px;border-radius:50%;background:${e.dot};flex-shrink:0;margin-top:5px"></span>
      <div><div style="font-size:12px;font-weight:500;color:#cbd5e1">${e.title}</div>
           <div style="font-size:11px;color:#475569">${e.sub}</div></div>
    </div>`).join('');
}

function addEvent() {
  const e=S.evPool[Math.floor(Math.random()*S.evPool.length)];
  const n=new Date(); const t=pad(n.getHours())+':'+pad(n.getMinutes());
  S.evList.unshift({...e,time:t});
  if(S.evList.length>15) S.evList.pop();
  drawEvents();
}

// ── LOG ──────────────────────────────────
function log(lvl,svc,msg) {
  const line=`${ts()}  ${lvl.padEnd(6)} [${svc}]${' '.repeat(Math.max(1,12-svc.length))}${msg}`;
  S.logLines.unshift(line);
  if(S.logLines.length>200) S.logLines.pop();
  if(lvl==='ERROR') errC++; else if(lvl==='WARN') warnC++; else infoC++;
  set('cE',errC+' ERR'); set('cW',warnC+' WARN'); set('cI',infoC+' INFO');
  renderLog();
}

function renderLog() {
  if(S.logPaused) return;
  const a=$('logA'); if(!a) return;
  let lines=S.logLines;
  if(S.logFilter==='err')  lines=lines.filter(l=>l.includes('ERROR'));
  if(S.logFilter==='warn') lines=lines.filter(l=>l.includes('WARN'));
  if(S.logFilter==='info') lines=lines.filter(l=>l.includes('INFO'));
  a.value=lines.join('\n'); a.scrollTop=0;
}

function filterLog(t) {
  ['err','warn','info'].forEach(x=>$('c'+x.charAt(0).toUpperCase()+x.slice(1))?.classList[x===t?'toggle':'remove']('on'));
  S.logFilter=S.logFilter===t?'all':t; renderLog();
}

function clearLog() { S.logLines=[]; errC=warnC=infoC=0; set('cE','0 ERR'); set('cW','0 WARN'); set('cI','0 INFO'); renderLog(); toast('Log cleared','success'); }
function pauseLog() { S.logPaused=!S.logPaused; $('pBtn').innerHTML=`<i class="bi bi-${S.logPaused?'play':'pause'}-fill"></i>`; toast(S.logPaused?'Paused':'Resumed','info'); }
function dlLog()  { dl(S.logLines.join('\n'),'log-'+Date.now()+'.txt'); toast('Log downloaded','success'); }

function autoLog() {
  if(S.logPaused) return;
  const e=S.pool[Math.floor(Math.random()*S.pool.length)];
  const m=e.match(/^(INFO|WARN|ERROR)\s+\[(\w+)\]\s+(.+)$/);
  if(m) log(m[1],m[2],m[3]);
}

function searchLog() {
  const q=($('lSrch')?.value||'').toLowerCase();
  const lv=$('lLvl')?.value||'all';
  const sv=$('lSvc')?.value||'all';
  let lines=S.logLines;
  if(lv!=='all') lines=lines.filter(l=>l.toUpperCase().includes(lv.toUpperCase()));
  if(sv!=='all') lines=lines.filter(l=>l.includes('['+sv+']'));
  if(q)          lines=lines.filter(l=>l.toLowerCase().includes(q));
  set('srchN',lines.length+' results');
  const a=$('srchA'); if(a) a.value=lines.join('\n');
}

function dlSearch() {
  const v=$('srchA')?.value||''; if(!v){toast('No results','warn');return;}
  dl(v,'search-'+Date.now()+'.txt'); toast('Downloaded','success');
}

function resetSearch() {
  ['lSrch','srchA'].forEach(id=>{ const e=$(id); if(e) e.value=''; });
  ['lLvl','lSvc'].forEach(id=>{ const e=$(id); if(e) e.value='all'; });
  set('srchN','—');
}

function filterFull() {
  const q=($('fFilt')?.value||'').toLowerCase();
  const lv=$('fLvl')?.value||'all';
  let lines=S.logLines;
  if(lv!=='all') lines=lines.filter(l=>l.includes(lv));
  if(q) lines=lines.filter(l=>l.toLowerCase().includes(q));
  const a=$('logFull'); if(a) a.value=lines.join('\n');
}

// ── ALERTS ───────────────────────────────
function drawAlerts() {
  const c=$('alList'); if(!c) return;
  const act=S.alerts.filter(a=>!a.acked), ack=S.alerts.filter(a=>a.acked);
  c.innerHTML=`
    <div class="box p-3 mb-3">
      <div class="box-t mb-3"><i class="bi bi-exclamation-triangle me-2" style="color:#f87171"></i>Active (${act.length})</div>
      ${act.length===0?'<p style="font-size:13px;color:#475569">All clear!</p>':''}
      ${act.map(a=>`
        <div class="d-flex gap-3 p-3 mb-2 rounded-3" style="background:rgba(${a.lvl==='error'?'239,68,68':'245,158,11'},.08);border:1px solid rgba(${a.lvl==='error'?'239,68,68':'245,158,11'},.2)">
          <i class="bi bi-${a.lvl==='error'?'x-circle-fill text-danger':'exclamation-triangle-fill text-warning'} mt-1"></i>
          <div class="flex-grow-1">
            <div class="fw-semibold text-white" style="font-size:13px">${a.title}</div>
            <div style="font-size:12px;color:#94a3b8;margin-top:3px">${a.msg}</div>
            <div class="mono" style="font-size:10px;color:#475569;margin-top:4px">${a.time}</div>
          </div>
          <button class="btn btn-sm btn-outline-secondary py-0 px-2" style="font-size:11px;height:fit-content" onclick="ackAlert(${a.id})"><i class="bi bi-check me-1"></i>Ack</button>
        </div>`).join('')}
    </div>
    ${ack.length?`<div class="box p-3"><div class="box-t mb-2" style="color:#334155"><i class="bi bi-check-all me-2"></i>Acknowledged (${ack.length})</div>
      ${ack.map(a=>`<div class="d-flex gap-2 py-2" style="opacity:.5"><i class="bi bi-check-circle-fill" style="color:#334155;margin-top:2px"></i><div style="font-size:13px;color:#475569">${a.title} <span class="mono" style="font-size:10px;color:#334155">${a.time}</span></div></div>`).join('')}</div>`:''}`;
  updBadges();
}

function ackAlert(id) { const a=S.alerts.find(x=>x.id===id); if(a){a.acked=true;drawAlerts();toast('Alert acknowledged','success');} }
function ackAll()     { S.alerts.forEach(a=>a.acked=true); drawAlerts(); toast('All alerts acknowledged','success'); }
function updBadges()  { const n=S.alerts.filter(a=>!a.acked).length; ['alCnt','sbAlCnt'].forEach(id=>{const e=$(id);if(e){e.textContent=n;e.style.display=n>0?'':'none';}}); }

// ── SERVERS ──────────────────────────────
function drawServers() {
  const c=$('srvCards'); if(!c) return;
  c.innerHTML=S.srvrs.map(s=>`
    <div class="col-md-6 col-xl-3">
      <div class="box p-3 h-100">
        <div class="d-flex align-items-center justify-content-between mb-3">
          <div class="fw-bold text-white" style="font-size:14px"><i class="bi bi-server me-2" style="color:#38bdf8"></i>${s.name}</div>
          <span class="pill ${s.st==='online'?'pg':'pr'}">${s.st}</span>
        </div>
        <div class="mb-2 d-flex justify-content-between"><span style="font-size:12px;color:#64748b">IP</span><span class="mono" style="font-size:12px;color:#e2e8f0">${s.ip}</span></div>
        <div class="mb-2 d-flex justify-content-between"><span style="font-size:12px;color:#64748b">OS</span><span class="mono" style="font-size:12px;color:#e2e8f0">${s.os}</span></div>
        <div class="mb-2 d-flex justify-content-between"><span style="font-size:12px;color:#64748b">Uptime</span><span class="mono" style="font-size:12px;color:#34d399">${s.up}</span></div>
        <div class="mb-1" style="font-size:12px;color:#64748b">CPU</div>
        <div class="pt"><div class="pf" style="width:${s.cpu}%;background:${s.cpu>80?'#ef4444':s.cpu>60?'#f59e0b':'#3b82f6'}"></div></div>
        <div class="mono mt-1 mb-3" style="font-size:10px;color:#475569">${s.cpu}% utilization</div>
        <div class="d-flex gap-2">
          <button class="btn btn-sm btn-outline-secondary px-2 py-0" style="font-size:11px" onclick="toast('Connecting to ${s.name}…','info')"><i class="bi bi-terminal me-1"></i>SSH</button>
          <button class="btn btn-sm btn-outline-secondary px-2 py-0" style="font-size:11px" onclick="go('dashboard')"><i class="bi bi-speedometer2 me-1"></i>Monitor</button>
          ${s.st==='online'?`<button class="btn btn-sm btn-outline-danger px-2 py-0" onclick="toast('Restart scheduled','warn')"><i class="bi bi-arrow-clockwise"></i></button>`:
          `<button class="btn btn-sm btn-success px-2 py-0" onclick="toast('Powering on…','success')"><i class="bi bi-power"></i></button>`}
        </div>
      </div>
    </div>`).join('');
}

// ── QUICK ACTIONS ────────────────────────
function execAction() {
  const srv=$('aServer').value, act=$('aType').value, tgt=$('aTgt').value.trim();
  const notify=$('aNot').checked, logIt=$('aLog').checked;
  if(!tgt){toast('Please specify a target','warn');return;}
  const verbs={restart:'Restarting',diag:'Running diagnostics on',cache:'Clearing cache for',backup:'Backing up',rotate:'Rotating logs for'};
  const verb=verbs[act]||'Executing on';
  const res=$('aRes'); res.style.display='block';
  res.innerHTML=`<div class="d-flex gap-2 p-2 rounded-2" style="background:rgba(56,189,248,.08);border:1px solid rgba(56,189,248,.2);font-size:12px;color:#7dd3fc"><i class="bi bi-arrow-clockwise"></i>${verb} <b>${tgt}</b> on ${srv}…</div>`;
  if(logIt) log('INFO','admin',`${act} ${tgt} on ${srv}`);
  if(notify) toast(`Team notified: ${act} on ${tgt}`,'info');
  setTimeout(()=>{
    res.innerHTML=`<div class="d-flex gap-2 p-2 rounded-2" style="background:rgba(16,185,129,.08);border:1px solid rgba(16,185,129,.2);font-size:12px;color:#34d399"><i class="bi bi-check-circle-fill"></i>${verb.replace('ing','ed')} <b>${tgt}</b> successfully.</div>`;
    log('INFO','admin',`${act} ${tgt} completed`);
    toast(`<b>${tgt}</b> done`,'success');
  },2000);
}

function clearForm() { $('aTgt').value=''; $('aNotes').value=''; $('aRes').style.display='none'; }

// ── SETTINGS ─────────────────────────────
function saveSettings() { toast('Settings saved','success'); }
function resetSettings(){ if(confirm('Reset to defaults?')) toast('Reset done','success'); }
function setInterval2()  {
  const v=parseInt($('rInt').value);
  S.interval=v; clearInterval(S.timer); S.timer=setInterval(tick5s,v);
  toast(`Refresh: ${v/1000}s`,'info');
}

// ── ACTIONS ──────────────────────────────
function refreshAll() { metrics(); drawSvcs(); drawCtrs(); drawStorage(); drawEvents(); toast('Refreshed','success'); }

function runDiag() {
  toast('Running diagnostics…','info');
  ['CPU OK','RAM OK','Disk I/O OK','Services OK','Network OK','Done ✓'].forEach((m,i)=>
    setTimeout(()=>{ log('INFO','diag',m); if(i===5) toast('All diagnostics passed','success'); },i*700));
}

function exportRep() {
  const r=[
    'ServerPanel Report — '+new Date().toUTCString(),'='.repeat(50),
    `CPU:${S.cpu}% RAM:${S.ram}% Load:${S.load} Temp:${S.temp}°C`,
    `Net In:${S.netIn} Out:${S.netOut} MB/s  Disk /data:${S.diskData}%`,'',
    'SERVICES:', ...S.svcs.map(s=>`  ${s.name.padEnd(16)} ${s.st}`),
    '','LOG (last 20):', ...S.logLines.slice(0,20)
  ].join('\n');
  dl(r,'report-'+Date.now()+'.txt'); toast('Report exported','success');
}

function newsletter() {
  const e=$('nlEm')?.value||'';
  if(!e||!e.includes('@')){toast('Enter valid email','warn');return;}
  toast(`Subscribed: <b>${e}</b>`,'success'); $('nlEm').value='';
}

// ── TOAST ────────────────────────────────
function toast(msg,type='info') {
  const col={success:'#34d399',error:'#f87171',warn:'#fbbf24',info:'#38bdf8'};
  const c=$('tc'), t=document.createElement('div');
  t.className='tm'; t.style.borderLeft=`3px solid ${col[type]||col.info}`;
  t.innerHTML=msg; c.appendChild(t);
  setTimeout(()=>{t.classList.add('hide');setTimeout(()=>t.remove(),350);},3500);
}

// ── DOWNLOAD ─────────────────────────────
function dl(content,fname) {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([content],{type:'text/plain'}));
  a.download=fname; a.click();
}

// ── MAIN TICK ────────────────────────────
function tick5s() {
  metrics(); drawCtrs(); drawStorage();
  if(Math.random()>.3) autoLog();
  if(Math.random()>.7) addEvent();
  if(Math.random()>.97) {
    const run=S.svcs.filter(s=>s.st==='running'&&s.name!=='cron');
    if(run.length){
      const sv=run[Math.floor(Math.random()*run.length)];
      sv.st='degraded'; log('WARN',sv.name,'response elevated');
      setTimeout(()=>{sv.st='running';log('INFO',sv.name,'recovered');drawSvcs();},5000);
    }
  }
  drawSvcs();
}

// ── INIT ─────────────────────────────────
(function init(){
  [['INFO','nginx','200 GET /api/health — 3ms'],
   ['INFO','postgres','checkpoint: wrote 842 buffers'],
   ['ERROR','redis','exited (OOM, exit 1)'],
   ['INFO','nginx','200 GET /dashboard — 12ms'],
   ['INFO','cron','backup-db done in 4.2s'],
   ['ERROR','postgres','slow query (1842ms)'],
   ['WARN','disk','/data crossed 85% (86%)'],
   ['INFO','node','worker PID 29441 recycled'],
   ['INFO','node','active connections: 214'],
   ['WARN','cron','maintenance window in 6h'],
  ].forEach(([l,s,m])=>log(l,s,m));

  drawSvcs(); drawCtrs(); drawStorage(); drawNet(); drawEvents(); updBadges();
  setInterval(tick1s,1000);
  S.timer=setInterval(tick5s,S.interval);
  toast('Dashboard connected — live streaming','success');
})();
