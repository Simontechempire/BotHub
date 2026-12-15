'use strict';
const $ = s => document.querySelector(s);
const app = $('#app');
const modalRoot = $('#modalRoot');
let me = null, currentPage = 'home', dashTab = 'overview', ownerTab = 'overview', botFilter = 'all', searchTimer = null;
const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = v => v ? new Date(v).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}) : '—';
const api = async (url,options={}) => {
  const headers={'Content-Type':'application/json',...(options.headers||{})};
  const res=await fetch('/api'+url,{credentials:'same-origin',...options,headers});
  let data={}; try{data=await res.json()}catch{}
  if(!res.ok) throw new Error(data.error||('Request failed ('+res.status+').'));
  return data;
};
function toast(message,type='info'){
  let n=$('#toast'); if(!n){n=document.createElement('div');n.id='toast';document.body.append(n)}
  n.className='toast '+type; n.textContent=message; n.classList.add('show');
  clearTimeout(n._timer); n._timer=setTimeout(()=>n.classList.remove('show'),3800);
}
function fail(e){toast(e?.message||'Something went wrong.','error')}
function account(){
  const el=$('#account'); if(!el)return;
  el.innerHTML=me
    ? '<span class="account-name">Signed in as '+esc(me.username)+'</span><button class="btn btn-quiet" data-page="dashboard">Workspace</button>'+(me.role==='owner'?'<button class="btn btn-outline" data-page="owner">Owner</button>':'')+'<button class="btn btn-outline" data-action="logout">Log out</button>'
    : '<button class="btn btn-quiet" data-action="login">Sign in</button><button class="btn btn-primary" data-action="register">Create account</button>';
}
function heading(k,t,d,action=''){return '<div class="page-heading"><div><div class="eyebrow">'+k+'</div><h1>'+t+'</h1><p>'+d+'</p></div>'+action+'</div>'}
function empty(t,d,action=''){return '<div class="empty-state"><div class="empty-icon">◇</div><h3>'+t+'</h3><p>'+d+'</p>'+action+'</div>'}
function go(page){
  currentPage=page; $('#nav')?.classList.remove('open');
  if(page==='home')home(); else if(page==='store')store(); else if(page==='community')community();
  else if(page==='dashboard')dashboard(); else if(page==='owner')ownerDashboard();
  window.scrollTo({top:0,behavior:'smooth'});
}
function logo(name,url,cls='bot-avatar'){
  return url?'<img class="'+cls+'" src="'+esc(url)+'" alt="" loading="lazy" onerror="this.outerHTML=\'<div class=&quot;'+cls+' avatar-fallback&quot;>'+esc((name||'B')[0].toUpperCase())+'</div>\'">'
    :'<div class="'+cls+' avatar-fallback">'+esc((name||'B')[0].toUpperCase())+'</div>';
}
function botCard(b){
  return '<article class="bot-card">'+
    '<div class="bot-card-top">'+logo(b.name,b.logo_url)+'<div class="bot-ident"><h3>'+esc(b.name)+'</h3><span>by '+esc(b.developer_name||b.developer?.username||'Developer')+'</span></div><span class="category-tag">'+esc(b.category||'Other')+'</span></div>'+
    '<p>'+esc((b.description||'').slice(0,150))+((b.description||'').length>150?'…':'')+'</p>'+
    '<div class="bot-card-foot"><span class="like-count">♥ '+Number(b.likes||0)+'</span><button class="link-button" data-bot="'+b.id+'">View details ↗</button></div></article>';
}
async function home(){
  app.innerHTML='<section class="hero"><div class="hero-copy"><div class="eyebrow"><span class="live-dot"></span> THE BOT ECOSYSTEM</div><h1>Where bots<br>come <span>to life.</span></h1><p>Discover tools built by independent developers. Publish your work, manage your releases and grow with a community of builders.</p><div class="hero-actions"><button class="btn btn-primary btn-large" data-page="store">Explore marketplace ↗</button><button class="btn btn-outline btn-large" data-action="submit">Publish your bot</button></div><div class="hero-proof"><span>✦ Owner-reviewed listings</span><span>✦ Developer workspace</span><span>✦ Real community</span></div></div><div class="hero-art"><div class="orbit orbit-a"></div><div class="orbit orbit-b"></div><div class="core-logo">B<span>V</span></div><div class="float-chip chip-a">⌘ Developer tools</div><div class="float-chip chip-b">✧ Bot marketplace</div><div class="float-chip chip-c">◈ Community</div></div></section><section class="metrics"><div><strong id="homeBots">—</strong><span>Published bots</span></div><div><strong id="homeUsers">—</strong><span>Developers</span></div><div><strong>24/7</strong><span>Browse anytime</span></div></section><section class="content-section"><div class="section-heading"><div><div class="eyebrow">DISCOVER SOMETHING USEFUL</div><h2>Featured bots</h2><p>Owner-approved projects from the community.</p></div><button class="btn btn-outline" data-page="store">Browse all ↗</button></div><div id="homeListings" class="bot-grid">'+empty('Loading marketplace','Fetching published listings…')+'</div></section><section class="builder-banner"><div><div class="eyebrow">FOR DEVELOPERS</div><h2>Ship your bot.<br>Build your reputation.</h2><p>Submit a listing, manage your projects and track review decisions from one workspace.</p></div><button class="btn btn-primary btn-large" data-action="submit">Open developer tools ↗</button></section>';
  try{
    const [bots,stats]=await Promise.all([api('/bots'),api('/health')]);
    $('#homeBots').textContent=bots.bots.length;
    $('#homeUsers').textContent='—';
    $('#homeListings').innerHTML=bots.bots.slice(0,3).map(botCard).join('')||empty('No published bots yet','The marketplace will show listings after owner approval.');
  }catch(e){$('#homeListings').innerHTML=empty('Marketplace unavailable',esc(e.message))}
}
async function store(){
  app.innerHTML='<section class="page-wrap">'+heading('BOT DIRECTORY','Explore bots','Search owner-approved bots by name, category or feature.','<button class="btn btn-primary" data-action="submit">＋ Submit a bot</button>')+
  '<div class="search-panel"><div class="search-box"><span>⌕</span><input id="storeSearch" placeholder="Search bots, tools and features…"></div><select id="storeCategory" class="input"><option value="All">All categories</option><option>WhatsApp</option><option>Telegram</option><option>Discord</option><option>AI</option><option>Other</option></select></div><div class="results-line"><span id="storeCount">Loading…</span><span class="review-note">Public listings are owner-approved</span></div><div id="storeGrid" class="bot-grid"></div></section>';
  const load=async()=>{const q=encodeURIComponent($('#storeSearch')?.value||''),cat=encodeURIComponent($('#storeCategory')?.value||'All');const d=await api('/bots?q='+q+'&category='+cat);$('#storeCount').textContent=d.bots.length+' published listing(s)';$('#storeGrid').innerHTML=d.bots.map(botCard).join('')||empty('No results','Try another search or submit your bot for review.')};
  $('#storeSearch').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>load().catch(fail),250)});
  $('#storeCategory').addEventListener('change',()=>load().catch(fail)); await load().catch(fail);
}
async function detail(id){
  try{const {bot:b}=await api('/bots/'+id);
    app.innerHTML='<section class="page-wrap"><button class="back-link" data-page="store">← Back to marketplace</button><div class="detail-grid"><article class="surface detail-main"><div class="detail-brand">'+logo(b.name,b.logo_url,'detail-avatar')+'<div><span class="category-tag">'+esc(b.category)+'</span><h1>'+esc(b.name)+'</h1><p>Created by '+esc(b.developer?.username||b.developer_name||'Developer')+'</p></div></div><div class="detail-description">'+esc(b.description)+'</div><h3>Features and capabilities</h3><p class="muted">'+esc(b.features||'No feature list provided.')+'</p><div class="detail-actions"><button class="btn btn-outline" data-likebot="'+b.id+'">'+(b.liked?'♥ Liked':'♡ Like')+' · '+Number(b.likes||0)+'</button><button class="btn btn-quiet" data-report="bot:'+b.id+'">Report listing</button></div></article><aside class="surface get-card"><div class="eyebrow">BOT ACCESS</div><h2>Launch this bot</h2><p>External service operated by its developer. Review its permissions and terms before connecting.</p><a class="btn btn-primary btn-full" href="'+esc(b.access_url)+'" target="_blank" rel="noopener noreferrer">Open bot ↗</a>'+(b.github_url?'<a class="repo-link" href="'+esc(b.github_url)+'" target="_blank" rel="noopener noreferrer">⌘ Source repository</a>':'')+'<div class="added-date">Published '+date(b.created_at)+'</div></aside></div></section>';
  }catch(e){fail(e);go('store')}
}
function dashboard(){
  if(!me){authModal('login');return}
  dashTab='overview';
  const tabs=[['overview','▦','Overview'],['bots','◈','My bots'],['analytics','⌁','Analytics'],['profile','◎','Profile'],['notifications','♧','Notifications']];
  app.innerHTML='<section class="page-wrap">'+heading('DEVELOPER CONSOLE','Your workspace','A single control room for your published projects and submissions.')+
    '<div class="dashboard-layout"><aside class="dash-side"><div class="profile-mini">'+logo(me.username,me.avatar,'profile-avatar')+'<div><strong>'+esc(me.username)+'</strong><span>Developer account</span></div></div>'+
    tabs.map(([id,ico,label])=>'<button class="dash-nav '+(id===dashTab?'active':'')+'" data-dashtab="'+id+'"><span>'+ico+'</span>'+label+'</button>').join('')+
    (me.role==='owner'?'<button class="dash-nav owner-nav" data-page="owner">✦ Owner dashboard</button>':'')+
    '<button class="dash-nav" data-action="submit">＋ Submit new bot</button></aside><div class="dash-main"><div id="dashContent"></div></div></div></section>';
  showDashTab('overview');
}
async function showDashTab(tab){
  dashTab=tab;document.querySelectorAll('[data-dashtab]').forEach(x=>x.classList.toggle('active',x.dataset.dashtab===tab));
  const el=$('#dashContent');if(!el)return;el.innerHTML='<div class="boot"><span class="loader"></span> Loading live account data…</div>';
  try{
    const d=await api('/dashboard');
    if(tab==='overview'){
      const counts=d.counts||{}, total=d.bots.length;
      el.innerHTML='<div class="dash-heading"><div><h2>Workspace overview</h2><p>Live status of your developer account.</p></div><button class="btn btn-primary" data-action="submit">＋ New listing</button></div>'+
      '<div class="summary-cards">'+[['Total projects',total],['Published',counts.approved||0],['In review',counts.pending||0],['Needs attention',counts.rejected||0]].map(x=>'<div class="summary-card"><strong>'+x[1]+'</strong><span>'+x[0]+'</span></div>').join('')+'</div>'+
      '<div class="workspace-panels"><section class="surface panel-pad"><div class="section-heading compact"><div><h2>Recent projects</h2><p>Your latest bot submissions.</p></div><button class="link-button" data-dashtab="bots">View all</button></div>'+
      (d.bots.slice(0,4).map(devBotRow).join('')||empty('No projects yet','Your first listing starts here.','<button class="btn btn-primary" data-action="submit">Submit a bot</button>'))+'</section>'+
      '<section class="surface panel-pad"><div class="eyebrow">ACCOUNT ACTIVITY</div><h2 class="panel-title">Your impact</h2><div class="activity-metrics"><div><strong>'+Number(d.likes||0)+'</strong><span>Likes earned</span></div><div><strong>'+Number(d.postCount||0)+'</strong><span>Community posts</span></div><div><strong>'+Number(d.commentCount||0)+'</strong><span>Comments</span></div></div></section></div>';
    }else if(tab==='bots'){
      const filtered=botFilter==='all'?d.bots:d.bots.filter(b=>b.status===botFilter);
      el.innerHTML='<div class="dash-heading"><div><h2>My bot listings</h2><p>Edit your information and track each review decision.</p></div><button class="btn btn-primary" data-action="submit">＋ Add bot</button></div>'+
      '<div class="filter-pills">'+[['all','All'],['pending','In review'],['approved','Published'],['rejected','Rejected']].map(([k,v])=>'<button class="filter-pill '+(botFilter===k?'active':'')+'" data-botfilter="'+k+'">'+v+' <b>'+(k==='all'?d.bots.length:d.bots.filter(b=>b.status===k).length)+'</b></button>').join('')+'</div>'+
      (filtered.map(devBotRow).join('')||empty('No listings in this view','Choose another filter or submit a new bot.')) ;
    }else if(tab==='analytics'){
      const approved=d.bots.filter(b=>b.status==='approved').length, pending=d.bots.filter(b=>b.status==='pending').length, rejected=d.bots.filter(b=>b.status==='rejected').length;
      el.innerHTML='<div class="dash-heading"><div><h2>Project analytics</h2><p>Real totals calculated from your account records.</p></div></div><div class="summary-cards">'+[['Total listings',d.bots.length],['Approved',approved],['Pending',pending],['Rejected',rejected]].map(x=>'<div class="summary-card"><strong>'+x[1]+'</strong><span>'+x[0]+'</span></div>').join('')+'</div><section class="surface panel-pad"><h2 class="panel-title">Approval distribution</h2>'+bar('Published',approved,d.bots.length,'approved')+bar('In review',pending,d.bots.length,'pending')+bar('Rejected',rejected,d.bots.length,'rejected')+'</section><p class="muted small">Views and conversion analytics are not fabricated; they will appear when event tracking is implemented.</p>';
    }else if(tab==='profile'){
      const u=(await api('/me')).user||me;
      el.innerHTML='<div class="dash-heading"><div><h2>Developer profile</h2><p>Manage the public details attached to your account.</p></div></div><form id="profileForm" class="surface form-surface"><div class="form-row"><label>Username</label><input class="input" value="'+esc(u.username)+'" disabled></div><div class="form-row"><label>Email</label><input class="input" value="'+esc(u.email||'Hidden for privacy')+'" disabled></div><div class="form-row"><label>Developer bio</label><textarea class="input" name="bio" maxlength="240">'+esc(u.bio||'')+'</textarea></div><div class="form-row"><label>GitHub profile URL</label><input class="input" name="github" value="'+esc(u.github||'')+'" placeholder="https://github.com/username"></div><div class="form-row"><label>Avatar image URL</label><input class="input" name="avatar" value="'+esc(u.avatar||'')+'" placeholder="https://…"></div><button class="btn btn-primary">Save profile changes</button></form>';
    }else{
      el.innerHTML='<div class="dash-heading"><div><h2>Notifications</h2><p>Review updates about your account and bot listings.</p></div><button class="btn btn-outline" data-action="markread">Mark all read</button></div>'+
      ((d.notifications||[]).map(n=>'<article class="notification-item '+(n.read?'':'unread')+'"><span class="notification-dot"></span><div><strong>'+esc(n.message)+'</strong><span>'+date(n.created_at)+'</span></div></article>').join('')||empty('All caught up','New review decisions will appear here.'));
    }
  }catch(e){el.innerHTML=empty('Unable to load this section',esc(e.message))}
}
function bar(label,value,total,status){const pct=total?Math.round(value/total*100):0;return '<div class="bar-row"><div><span>'+label+'</span><b>'+value+' · '+pct+'%</b></div><div class="bar-track"><i class="'+status+'" style="width:'+pct+'%"></i></div></div>'}
function devBotRow(b){
  const status=b.status==='approved'?'approved':b.status==='rejected'?'rejected':'pending';
  return '<article class="submission-card"><div class="submission-top"><div><h3>'+esc(b.name)+'</h3><span class="muted small">'+esc(b.category)+' · Updated '+date(b.updated_at||b.created_at)+'</span></div><span class="status-pill '+status+'">'+(status==='approved'?'✓ Published':status==='rejected'?'! Rejected':'◷ In review')+'</span></div><p>'+esc((b.description||'').slice(0,230))+'</p>'+
  (status==='pending'?'<div class="status-explain">Saved successfully. Waiting for an owner review. This is a real review state, not a simulated progress indicator.</div>':'')+
  (status==='rejected'?'<div class="review-feedback"><b>Review feedback</b><p>'+esc(b.rejection_reason||'No reason was attached. Edit the listing and resubmit for review.')+'</p></div>':'')+
  (status==='approved'?'<div class="published-link">This listing is visible in the public marketplace.</div>':'')+
  '<div class="row-actions"><button class="btn btn-outline" data-editbot="'+b.id+'">Edit listing</button>'+(status!=='approved'?'<button class="btn btn-danger" data-deletebot="'+b.id+'">Delete</button>':'')+(status==='approved'?'<button class="btn btn-outline" data-openbot="'+esc(b.access_url)+'">Open bot ↗</button>':'')+'</div></article>';
}
async function editBot(id){
  const d=await api('/dashboard');const b=d.bots.find(x=>String(x.id)===String(id));if(!b)throw new Error('Listing not found.');
  modal('Edit bot listing','<p class="modal-intro">Saving edits sends this listing back to the owner review queue.</p><form id="editBotForm"><div class="form-row"><label>Bot name</label><input class="input" name="name" required maxlength="60" value="'+esc(b.name)+'"></div><div class="form-row"><label>Description</label><textarea class="input" name="description" required minlength="20" maxlength="3000">'+esc(b.description)+'</textarea></div><div class="form-row"><label>Access URL</label><input class="input" name="access_url" type="url" required value="'+esc(b.access_url)+'"></div><div class="form-row"><label>Logo URL</label><input class="input" name="logo_url" value="'+esc(b.logo_url||'')+'"></div><div class="form-row"><label>GitHub URL (optional)</label><input class="input" name="github_url" value="'+esc(b.github_url||'')+'"></div><div class="form-row"><label>Category</label><select class="input" name="category">'+['WhatsApp','Telegram','Discord','AI','Other'].map(x=>'<option '+(x===b.category?'selected':'')+'>'+x+'</option>').join('')+'</select></div><div class="form-row"><label>Features</label><textarea class="input" name="features">'+esc(b.features||'')+'</textarea></div><button class="btn btn-primary btn-full">Save and resubmit for review</button></form>');
  $('#editBotForm').onsubmit=async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{await api('/dashboard/bots/'+id,{method:'PATCH',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});closeModal();toast('Listing updated and sent for review.','success');showDashTab('bots')}catch(err){fail(err);btn.disabled=false}};
}
async function community(){
  app.innerHTML='<section class="page-wrap">'+heading('BUILD IN PUBLIC','Community','Discuss projects, share knowledge and connect with other builders.')+
  '<div class="community-layout"><section class="community-feed"><form id="postForm" class="surface composer"><div class="composer-avatar">'+(me?esc(me.username[0].toUpperCase()):'＋')+'</div><div class="composer-body"><textarea name="body" maxlength="2000" placeholder="'+(me?'Share an idea, question or release…':'Sign in to post in the community')+'"></textarea><div class="composer-foot"><span>Keep it useful and respectful.</span><button class="btn btn-primary">Publish post ↗</button></div></div></form><div id="postList">'+empty('Loading conversations','Getting community posts…')+'</div></section><aside class="surface community-aside"><div class="eyebrow">COMMUNITY CODE</div><h3>Build better, together.</h3><p>Share knowledge, give constructive feedback and report unsafe or misleading listings.</p><div class="guideline">01 <span>Respect other builders</span></div><div class="guideline">02 <span>No spam or impersonation</span></div><div class="guideline">03 <span>Keep links relevant</span></div></aside></div></section>';
  try{const d=await api('/community');$('#postList').innerHTML=(d.posts||[]).map(p=>'<article class="surface post-card"><div class="post-author"><div class="composer-avatar">'+esc((p.username||'?')[0].toUpperCase())+'</div><div><strong>'+esc(p.username)+(p.role==='owner'?' ✦':'')+'</strong><span>'+date(p.created_at)+'</span></div></div><p class="post-body">'+esc(p.body)+'</p><div class="post-actions"><button data-likepost="'+p.id+'">♥ '+p.likes+'</button><button data-comments="'+p.id+'">Comments · '+p.comments+'</button><button data-report="post:'+p.id+'">Report</button>'+(me?.role==='owner'?'<button data-deletepost="'+p.id+'">Remove</button>':'')+'</div><div id="comments-'+p.id+'"></div><form class="comment-form" data-commentform="'+p.id+'"><input class="input" name="body" required maxlength="1000" placeholder="Write a comment…"><button class="btn btn-outline">Send</button></form></article>').join('')||empty('No posts yet','Start a useful conversation with the community.') }catch(e){$('#postList').innerHTML=empty('Community unavailable',esc(e.message))}
}
async function ownerDashboard(){
  if(!me||me.role!=='owner'){toast('Owner access is restricted to the configured platform owner.','error');return}
  if(!me.owner_verified){
    modal('Unlock owner console','<p class="modal-intro">Enter the private owner PIN to open platform administration. The PIN is verified on the server and is never stored in this page.</p><form id="ownerUnlockForm"><div class="form-row"><label>Owner PIN</label><input class="input" name="pin" type="password" inputmode="numeric" autocomplete="current-password" required maxlength="64"></div><button class="btn btn-primary btn-full">Unlock owner console</button></form>');
    return;
  }
  ownerTab='overview';
  app.innerHTML='<section class="page-wrap">'+heading('PRIVILEGED CONSOLE','Owner dashboard','Platform operations, moderation and member management.')+
  '<div class="dashboard-layout owner-layout"><aside class="dash-side"><div class="profile-mini">'+logo(me.username,me.avatar,'profile-avatar')+'<div><strong>'+esc(me.username)+'</strong><span>Platform owner</span></div></div>'+
  [['overview','▦','Overview'],['queue','◷','Review queue'],['bots','◈','All bots'],['users','◎','Members'],['reports','⚑','Reports'],['posts','☷','Community']].map(([id,ico,l])=>'<button class="dash-nav '+(id===ownerTab?'active':'')+'" data-ownertab="'+id+'"><span>'+ico+'</span>'+l+'</button>').join('')+
  '<button class="dash-nav" data-page="dashboard">Developer workspace</button><button class="dash-nav" data-action="lockowner">Lock owner console</button></aside><div class="dash-main"><div id="ownerContent"></div></div></div></section>';
  showOwnerTab('overview');
}
async function showOwnerTab(tab){
  ownerTab=tab;document.querySelectorAll('[data-ownertab]').forEach(x=>x.classList.toggle('active',x.dataset.ownertab===tab));
  const el=$('#ownerContent');if(!el)return;el.innerHTML='<div class="boot"><span class="loader"></span> Loading owner data…</div>';
  try{
    const d=await api('/admin'),s=d.stats||{};
    if(tab==='overview'){
      el.innerHTML='<div class="dash-heading"><div><h2>Platform overview</h2><p>Live database totals and operational queues.</p></div><button class="btn btn-outline" data-action="refreshowner">Refresh data</button></div><div class="summary-cards admin-stats">'+[['Members',s.users],['All bots',s.bots],['Published',s.approved],['Awaiting review',s.pending],['Community posts',s.posts],['Open reports',s.reports]].map(x=>'<div class="summary-card"><strong>'+Number(x[1]||0)+'</strong><span>'+x[0]+'</span></div>').join('')+'</div><div class="workspace-panels"><section class="surface panel-pad"><div class="section-heading compact"><div><h2>Waiting for approval</h2><p>Review and publish developer submissions.</p></div><button class="link-button" data-ownertab="queue">Open queue ↗</button></div>'+(d.pending.slice(0,4).map(ownerBotRow).join('')||empty('No pending submissions','The review queue is clear.'))+'</section><section class="surface panel-pad"><h2 class="panel-title">Owner shortcuts</h2><div class="shortcut-grid"><button class="shortcut" data-ownertab="bots">Manage all bots <span>↗</span></button><button class="shortcut" data-ownertab="users">Manage members <span>↗</span></button><button class="shortcut" data-ownertab="reports">Review reports <span>↗</span></button><button class="shortcut" data-ownertab="posts">Moderate posts <span>↗</span></button></div></section></div>';
    }else if(tab==='queue'){
      el.innerHTML='<div class="dash-heading"><div><h2>Submission review</h2><p>Approve a listing to publish it, or reject it with a clear reason.</p></div><span class="count-badge">'+d.pending.length+' waiting</span></div>'+(d.pending.map(ownerBotRow).join('')||empty('Queue is clear','No bot submissions are waiting for review.'));
    }else if(tab==='bots'){
      el.innerHTML='<div class="dash-heading"><div><h2>Bot catalog</h2><p>All submitted listings and their publication state.</p></div></div><div class="filter-pills">'+['all','pending','approved','rejected','removed'].map(k=>'<button class="filter-pill '+(botFilter===k?'active':'')+'" data-ownerfilter="'+k+'">'+k[0].toUpperCase()+k.slice(1)+'</button>').join('')+'</div><div id="ownerBotList">'+(d.allBots.filter(b=>botFilter==='all'||b.status===botFilter).map(ownerBotRow).join('')||empty('No matching bots','No listings match this status.'))+'</div>';
    }else if(tab==='users'){
      el.innerHTML='<div class="dash-heading"><div><h2>Member management</h2><p>Account access and community membership.</p></div></div><div class="surface table-wrap"><table><thead><tr><th>Member</th><th>Email</th><th>Role</th><th>Joined</th><th>Account</th><th>Action</th></tr></thead><tbody>'+d.users.map(u=>'<tr><td>'+esc(u.username)+'</td><td>'+esc(u.email)+'</td><td>'+esc(u.role)+'</td><td>'+date(u.created_at)+'</td><td>'+(u.suspended?'Suspended':'Active')+'</td><td>'+(u.role==='owner'?'Protected':'<button class="link-button" data-suspend="'+u.id+':'+(u.suspended?0:1)+'">'+(u.suspended?'Restore':'Suspend')+'</button>')+'</td></tr>').join('')+'</tbody></table></div>';
    }else if(tab==='reports'){
      el.innerHTML='<div class="dash-heading"><div><h2>Trust & safety reports</h2><p>Resolve reports after reviewing the reported content.</p></div><span class="count-badge">'+d.reports.length+' open</span></div>'+(d.reports.map(r=>'<article class="submission-card"><div class="submission-top"><h3>'+esc(r.target_type)+' #'+r.target_id+'</h3><span class="status-pill pending">Open</span></div><p>'+esc(r.reason)+'</p><span class="muted small">Reported by '+esc(r.reporter)+' · '+date(r.created_at)+'</span><div class="row-actions"><button class="btn btn-outline" data-resolvereport="'+r.id+'">Mark resolved</button>'+(r.target_type==='post'?'<button class="btn btn-danger" data-deletepost="'+r.target_id+'">Remove post</button>':'')+'</div></article>').join('')||empty('No open reports','Your moderation inbox is clear.'));
    }else{
      el.innerHTML='<div class="dash-heading"><div><h2>Community moderation</h2><p>Review public posts and remove content that violates the rules.</p></div></div>'+(d.recentPosts.map(p=>'<article class="submission-card"><div class="submission-top"><h3>'+esc(p.username)+'</h3><span class="muted small">'+date(p.created_at)+'</span></div><p>'+esc(p.body)+'</p><button class="btn btn-danger" data-deletepost="'+p.id+'">Remove post</button></article>').join('')||empty('No community posts','Nothing to moderate yet.'));
    }
  }catch(e){el.innerHTML=empty('Owner data unavailable',esc(e.message))}
}
function ownerBotRow(b){
  return '<article class="submission-card"><div class="submission-top"><div><h3>'+esc(b.name)+'</h3><span class="muted small">by '+esc(b.developer_name)+' · '+esc(b.developer_email||'')+'</span></div><span class="status-pill '+esc(b.status)+'">'+esc(b.status)+'</span></div><p>'+esc(b.description||'')+'</p><div class="admin-meta"><span>'+esc(b.category)+'</span><a href="'+esc(b.access_url)+'" target="_blank" rel="noopener noreferrer">Access URL ↗</a>'+(b.github_url?'<a href="'+esc(b.github_url)+'" target="_blank" rel="noopener noreferrer">GitHub ↗</a>':'')+'</div><div class="row-actions">'+(b.status!=='approved'?'<button class="btn btn-primary" data-review="'+b.id+':approved">Approve & publish</button>':'<button class="btn btn-outline" data-review="'+b.id+':removed">Unpublish</button>')+(b.status!=='rejected'?'<button class="btn btn-danger" data-review="'+b.id+':rejected">Reject</button>':'')+'<button class="btn btn-outline" data-feature="'+b.id+':'+(b.featured?0:1)+'">'+(b.featured?'★ Unfeature':'☆ Feature')+'</button></div></article>';
}
function modal(title,content){
  modalRoot.innerHTML='<div class="modal-backdrop"><section class="modal"><button class="modal-x" data-close aria-label="Close">×</button><div class="eyebrow">BOTVERSE SECURE WORKSPACE</div><h2>'+title+'</h2><div id="modalNotice"></div>'+content+'</section></div>';
}
function closeModal(){modalRoot.innerHTML=''}
function authModal(mode){
  const reg=mode==='register';
  modal(reg?'Create your developer account':'Welcome back','<form id="authForm">'+(reg?'<div class="form-row"><label>Username</label><input class="input" name="username" required minlength="3" maxlength="24" pattern="[A-Za-z0-9_]+"></div>':'')+'<div class="form-row"><label>Email</label><input class="input" name="email" type="email" required autocomplete="email"></div><div class="form-row"><label>Password</label><input class="input" name="password" type="password" required minlength="10" autocomplete="'+(reg?'new-password':'current-password')+'"></div><button class="btn btn-primary btn-full">'+(reg?'Create account':'Sign in')+'</button></form><p class="modal-switch">'+(reg?'Already registered?':'New to BOTVERSE?')+' <button class="link-button" data-action="'+(reg?'login':'register')+'">'+(reg?'Sign in':'Create account')+'</button></p>');
  $('#authForm').onsubmit=async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{const d=await api(reg?'/register':'/login',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});me=d.user;closeModal();account();toast(reg?'Account created. Welcome to BOTVERSE.':'Signed in successfully.','success');go('dashboard')}catch(err){$('#modalNotice').innerHTML='<div class="inline-error">'+esc(err.message)+'</div>';btn.disabled=false}}
}
function submitModal(){
  if(!me){authModal('login');return}
  modal('Publish a bot','<p class="modal-intro">Complete listing information. Your submission is stored in the database and enters the owner review queue.</p><form id="botForm"><div class="form-row"><label>Bot name *</label><input class="input" name="name" required maxlength="60"></div><div class="form-row"><label>Description * (20–3000 characters)</label><textarea class="input" name="description" required minlength="20" maxlength="3000"></textarea></div><div class="form-grid"><div class="form-row"><label>Category</label><select class="input" name="category"><option>WhatsApp</option><option>Telegram</option><option>Discord</option><option>AI</option><option>Other</option></select></div><div class="form-row"><label>Logo URL (optional)</label><input class="input" name="logo_url" type="url"></div><div class="form-row full"><label>Bot access / pairing URL *</label><input class="input" name="access_url" type="url" required></div><div class="form-row full"><label>GitHub repository (optional)</label><input class="input" name="github_url" type="url"></div><div class="form-row full"><label>Features</label><textarea class="input" name="features" maxlength="1000"></textarea></div></div><button class="btn btn-primary btn-full">Submit for owner review</button></form>');
  $('#botForm').onsubmit=async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{const d=await api('/bots',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});closeModal();toast(d.message||'Listing submitted.','success');botFilter='pending';go('dashboard');showDashTab('bots')}catch(err){$('#modalNotice').innerHTML='<div class="inline-error">'+esc(err.message)+'</div>';btn.disabled=false}}
}
function reportModal(target){
  if(!me){authModal('login');return}const [type,id]=target.split(':');
  modal('Report content','<form id="reportForm"><div class="form-row"><label>Reason for report</label><textarea class="input" name="reason" required minlength="5" maxlength="500" placeholder="Explain the issue…"></textarea></div><button class="btn btn-danger btn-full">Send report</button></form>');
  $('#reportForm').onsubmit=async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{await api('/report',{method:'POST',body:JSON.stringify({target_type:type,target_id:Number(id),reason:new FormData(e.target).get('reason')})});closeModal();toast('Report sent to the owner.','success')}catch(err){fail(err);btn.disabled=false}}
}
async function actReview(id,status){
  let reason='';if(status==='rejected'){reason=prompt('Give the developer a reason for rejection:')||''}
  try{await api('/admin/bots/'+id,{method:'PATCH',body:JSON.stringify({status,reason})});toast(status==='approved'?'Bot approved and published.':status==='removed'?'Bot unpublished.':'Bot rejected.','success');showOwnerTab(ownerTab)}catch(e){fail(e)}
}
document.addEventListener('click',async e=>{
  const t=e.target.closest('button,a');if(!t)return;
  if(t.hasAttribute('data-close')){closeModal();return}
  if(t.classList.contains('modal-backdrop')){closeModal();return}
  if(t.dataset.page){e.preventDefault();go(t.dataset.page);return}
  if(t.dataset.dashtab){showDashTab(t.dataset.dashtab);return}
  if(t.dataset.ownertab){showOwnerTab(t.dataset.ownertab);return}
  if(t.dataset.botfilter){botFilter=t.dataset.botfilter;showDashTab('bots');return}
  if(t.dataset.ownerfilter){botFilter=t.dataset.ownerfilter;showOwnerTab('bots');return}
  if(t.dataset.bot){detail(t.dataset.bot);return}
  if(t.dataset.action){
    const a=t.dataset.action;
    if(a==='login')authModal('login');
    else if(a==='register')authModal('register');
    else if(a==='submit')submitModal();
    else if(a==='logout'){try{await api('/logout',{method:'POST',body:'{}'})}catch{}me=null;account();toast('Signed out.');go('home')}
    else if(a==='markread'){try{await api('/notifications/read',{method:'POST',body:'{}'});showDashTab('notifications')}catch(err){fail(err)}}
    else if(a==='refreshowner')showOwnerTab(ownerTab);
    else if(a==='lockowner'){try{await api('/admin/lock',{method:'POST',body:'{}'});me.owner_verified=false;toast('Owner console locked.');go('home')}catch(err){fail(err)}}
    return;
  }
  if(t.dataset.editbot){try{await editBot(t.dataset.editbot)}catch(err){fail(err)}return}
  if(t.dataset.deletebot){if(!confirm('Delete this pending or rejected listing?'))return;try{await api('/dashboard/bots/'+t.dataset.deletebot,{method:'DELETE'});toast('Listing deleted.','success');showDashTab('bots')}catch(err){fail(err)}return}
  if(t.dataset.openbot){window.open(t.dataset.openbot,'_blank','noopener');return}
  if(t.dataset.likebot){if(!me){authModal('login');return}try{await api('/bots/'+t.dataset.likebot+'/like',{method:'POST',body:'{}'});detail(t.dataset.likebot)}catch(err){fail(err)}return}
  if(t.dataset.likepost){if(!me){authModal('login');return}try{await api('/community/'+t.dataset.likepost+'/like',{method:'POST',body:'{}'});community()}catch(err){fail(err)}return}
  if(t.dataset.comments){
    const id=t.dataset.comments, f=document.querySelector('[data-commentform="'+id+'"]'), box=$('#comments-'+id);
    if(!f||!box)return;
    const opening=!f.classList.contains('comment-form-open');
    f.classList.toggle('comment-form-open',opening);
    if(opening){
      box.innerHTML='<div class="muted small">Loading comments…</div>';
      try{const d=await api('/community/'+id+'/comments');box.innerHTML=(d.comments||[]).map(c=>'<div class="comment"><b>'+esc(c.username)+'</b> '+esc(c.body)+' <span class="muted small">'+date(c.created_at)+'</span></div>').join('')||'<div class="muted small">No comments yet. Start the conversation.</div>'}
      catch(err){box.innerHTML='<div class="inline-error">'+esc(err.message)+'</div>'}
    }
    return;
  }
  if(t.dataset.report){reportModal(t.dataset.report);return}
  if(t.dataset.review){const [id,status]=t.dataset.review.split(':');actReview(id,status);return}
  if(t.dataset.feature){const [id,v]=t.dataset.feature.split(':');try{await api('/admin/bots/'+id+'/feature',{method:'PATCH',body:JSON.stringify({featured:v==='1'})});toast('Featured status updated.','success');showOwnerTab(ownerTab)}catch(err){fail(err)}return}
  if(t.dataset.resolvereport){try{await api('/admin/reports/'+t.dataset.resolvereport,{method:'PATCH',body:'{}'});toast('Report resolved.','success');showOwnerTab('reports')}catch(err){fail(err)}return}
  if(t.dataset.suspend){const [id,v]=t.dataset.suspend.split(':');try{await api('/admin/users/'+id,{method:'PATCH',body:JSON.stringify({suspended:v==='1'})});toast('Member account updated.','success');showOwnerTab('users')}catch(err){fail(err)}return}
  if(t.dataset.deletepost){if(!confirm('Permanently remove this community post?'))return;try{await api('/admin/posts/'+t.dataset.deletepost,{method:'DELETE'});toast('Post removed.','success');showOwnerTab(ownerTab)}catch(err){fail(err)}return}
});
document.addEventListener('submit',async e=>{
  const f=e.target;
  if(f.id==='ownerUnlockForm'){
    e.preventDefault();const btn=e.submitter;btn.disabled=true;
    try{await api('/admin/unlock',{method:'POST',body:JSON.stringify({pin:new FormData(f).get('pin')})});me.owner_verified=true;closeModal();toast('Owner console unlocked.','success');ownerDashboard()}
    catch(err){$('#modalNotice').innerHTML='<div class="inline-error">'+esc(err.message)+'</div>';btn.disabled=false}
    return;
  }
  if(f.id==='profileForm'){e.preventDefault();const btn=e.submitter;btn.disabled=true;try{const body=Object.fromEntries(new FormData(f));const d=await api('/profile',{method:'PATCH',body:JSON.stringify(body)});me={...me,...d.user};account();toast('Profile updated.','success')}catch(err){fail(err)}finally{btn.disabled=false}return}
  if(f.id==='postForm'){e.preventDefault();if(!me){authModal('login');return}const btn=e.submitter;btn.disabled=true;try{await api('/community',{method:'POST',body:JSON.stringify({body:new FormData(f).get('body')})});toast('Post published.','success');community()}catch(err){fail(err);btn.disabled=false}return}
  if(f.dataset.commentform!==undefined){e.preventDefault();if(!me){authModal('login');return}const btn=e.submitter;btn.disabled=true;try{await api('/community/'+f.dataset.commentform+'/comments',{method:'POST',body:JSON.stringify({body:new FormData(f).get('body')})});toast('Comment added.','success');community()}catch(err){fail(err);btn.disabled=false}}
});
document.addEventListener('click',e=>{if(e.target.classList.contains('modal-backdrop'))closeModal()});
$('#menuToggle')?.addEventListener('click',()=>$('#nav')?.classList.toggle('open'));
(async()=>{try{const d=await api('/me');me=d.user||null}catch{me=null}account();const y=$('#year');if(y)y.textContent=new Date().getFullYear();home()})();