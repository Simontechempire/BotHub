'use strict';
const $ = s => document.querySelector(s);
const app = $('#app'), modalRoot = $('#modalRoot');
let me = null, activeTab = 'all', searchTimer = null, openComments = new Set();

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = v => v ? new Date(v).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}) : '';

const api = async (url, options={}) => {
  const res = await fetch('/api'+url,{credentials:'same-origin',...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});
  let data={}; try{data=await res.json()}catch{}
  if(!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
};

function toast(message,kind='info'){
  let node=$('#toast');
  if(!node){node=document.createElement('div');node.id='toast';document.body.appendChild(node)}
  node.className='toast '+kind; node.textContent=message; node.classList.add('show');
  clearTimeout(node._timer); node._timer=setTimeout(()=>node.classList.remove('show'),3600);
}

function account(){
  const el = $('#account'); if(!el) return;
  el.innerHTML = me
    ? '<span class="account-name">Hey, '+esc(me.username)+'</span><button class="btn btn-quiet" data-page="dashboard">My workspace</button><button class="btn btn-outline" data-action="logout">Log out</button>'
    : '<button class="btn btn-quiet" data-action="auth">Sign in</button><button class="btn btn-primary" data-action="register">Create account</button>';
}

function shellTitle(kicker,title,sub,action=''){
  return '<div class="page-heading"><div><div class="eyebrow">'+kicker+'</div><h1>'+title+'</h1><p>'+sub+'</p></div>'+action+'</div>';
}

function go(page){
  const nav = $('#nav'); if(nav) nav.classList.remove('open');
  if(page==='home') home();
  else if(page==='store') store();
  else if(page==='community') community();
  else if(page==='dashboard') dashboard();
  else if(page==='admin') admin();
  window.scrollTo({top:0,behavior:'smooth'});
}

function card(b){
  const first = esc((b.name||'B')[0].toUpperCase());
  const logo = b.logo_url
    ? '<img class="bot-avatar" src="'+esc(b.logo_url)+'" alt="" onerror="this.outerHTML=\'<div class=&quot;bot-avatar avatar-fallback&quot;>'+first+'</div>\'">'
    : '<div class="bot-avatar avatar-fallback">'+first+'</div>';
  const desc = String(b.description||'');
  return '<article class="bot-card"><div class="bot-card-top">'+logo+'<div class="bot-ident"><h3>'+esc(b.name)+'</h3><span>by '+esc(b.developer_name||b.developer?.username||'Developer')+'</span></div><span class="category-tag">'+esc(b.category||'Other')+'</span></div><p>'+esc(desc.slice(0,145))+(desc.length>145?'…':'')+'</p><div class="bot-card-foot"><span class="like-count">♥ '+(b.likes||0)+'</span><button class="link-button" data-bot="'+b.id+'">Explore bot ↗</button></div></article>';
}

function empty(title,sub){return '<div class="empty-state"><div class="empty-icon">◇</div><h3>'+title+'</h3><p>'+sub+'</p></div>'}

async function home(){
  app.innerHTML='<section class="hero"><div class="hero-copy"><div class="eyebrow"><span class="live-dot"></span> THE BOT ECOSYSTEM</div><h1>Where bots<br>come <span>to life.</span></h1><p>Discover useful bots, publish your creations and connect with the developers building what comes next.</p><div class="hero-actions"><button class="btn btn-primary btn-large" data-page="store">Explore the store <span>↗</span></button><button class="btn btn-outline btn-large" data-action="register">Become a builder</button></div><div class="hero-proof"><span>✦ Curated listings</span><span>✦ Developer community</span><span>✦ Owner-reviewed</span></div></div><div class="hero-art"><div class="orbit orbit-a"></div><div class="orbit orbit-b"></div><div class="core-logo">B<span>V</span></div><div class="float-chip chip-a">⌘ WhatsApp</div><div class="float-chip chip-b">✧ AI tools</div><div class="float-chip chip-c">◈ Telegram</div></div></section><section class="metrics"><div><strong id="metricBots">—</strong><span>Approved bots</span></div><div><strong>Open</strong><span>Developer access</span></div><div><strong>Built together</strong><span>Community powered</span></div></section><section class="content-section"><div class="section-heading"><div><div class="eyebrow">HAND-PICKED DISCOVERY</div><h2>Explore the universe</h2><p>Projects shared by independent builders.</p></div><button class="btn btn-outline" data-page="store">View all bots ↗</button></div><div id="featuredBots" class="bot-grid">'+empty('Loading the universe','Finding published bots…')+'</div></section><section class="builder-banner"><div><div class="eyebrow">MADE SOMETHING COOL?</div><h2>Your bot deserves<br>a place in the spotlight.</h2><p>List your bot, build your reputation and meet people who love creating.</p></div><button class="btn btn-primary btn-large" data-action="submitbot">Publish a bot ↗</button></section>';
  try{
    const d=await api('/bots');
    const mb=$('#metricBots'); if(mb) mb.textContent=d.bots.length;
    const fb=$('#featuredBots'); if(fb) fb.innerHTML=d.bots.slice(0,3).map(card).join('')||empty('Nothing published yet','Approved bots will appear here. Submit yours and it will enter the review queue.');
  }catch(e){ const fb=$('#featuredBots'); if(fb) fb.innerHTML=empty('Could not load bots',esc(e.message)) }
}

async function store(){
  app.innerHTML='<section class="page-wrap">'+shellTitle('BOT DIRECTORY','Explore bots','Find your next favourite tool, assistant or automation.','<button class="btn btn-primary" data-action="submitbot">＋ Submit a bot</button>')+'<div class="search-panel"><div class="search-box"><span>⌕</span><input id="botSearch" placeholder="Search by bot name, feature or keyword…"></div><select id="botCategory"><option value="All">All categories</option><option>WhatsApp</option><option>Telegram</option><option>Discord</option><option>AI</option><option>Other</option></select></div><div class="results-line"><span id="resultCount">Loading listings…</span><span class="review-note">Only owner-approved bots are public</span></div><div id="botResults" class="bot-grid">'+empty('Loading bots','Please wait…')+'</div></section>';
  const load=async()=>{
    const q=encodeURIComponent($('#botSearch').value), c=encodeURIComponent($('#botCategory').value);
    const d=await api('/bots?q='+q+'&category='+c);
    $('#resultCount').textContent=d.bots.length+' published '+(d.bots.length===1?'bot':'bots');
    $('#botResults').innerHTML=d.bots.map(card).join('')||empty('No matching bots','Try another search, or submit your own project for review.');
  };
  $('#botSearch').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>load().catch(e=>toast(e.message,'error')),250)});
  $('#botCategory').addEventListener('change',()=>load().catch(e=>toast(e.message,'error')));
  load().catch(e=>toast(e.message,'error'));
}

async function detail(id){
  try{
    const {bot:b}=await api('/bots/'+id);
    app.innerHTML='<section class="page-wrap"><button class="back-link" data-page="store">← Back to explore</button><div class="detail-grid"><article class="surface detail-main"><div class="detail-brand">'+(b.logo_url?'<img class="detail-avatar" src="'+esc(b.logo_url)+'" alt="">':'<div class="detail-avatar avatar-fallback">'+esc((b.name||'B')[0])+'</div>')+'<div><span class="category-tag">'+esc(b.category||'Other')+'</span><h1>'+esc(b.name)+'</h1><p>Built by '+esc(b.developer?.username||b.developer_name||'Developer')+'</p></div></div><div class="detail-description">'+esc(b.description||'')+'</div><h3>Features</h3><p class="muted">'+esc(b.features||'The developer has not added a feature list.')+'</p><div class="detail-actions"><button class="btn btn-outline" data-likebot="'+b.id+'">'+(b.liked?'♥ Liked':'♡ Like')+' · '+(b.likes||0)+'</button><button class="btn btn-quiet" data-report="bot:'+b.id+'">Report listing</button></div></article><aside class="surface get-card"><div class="eyebrow">READY TO TRY IT?</div><h2>Open this bot</h2><p>This bot is operated by its developer. BOTVERSE provides the listing and does not host or control external bot services.</p><a class="btn btn-primary btn-full" href="'+esc(b.access_url)+'" target="_blank" rel="noopener noreferrer">Visit bot ↗</a>'+(b.github_url?'<a class="repo-link" href="'+esc(b.github_url)+'" target="_blank" rel="noopener noreferrer">⌘ View source on GitHub</a>':'')+'<div class="added-date">Listed '+date(b.created_at)+'</div></aside></div></section>';
  }catch(e){toast(e.message,'error');go('store')}
}

async function dashboard(){
  if(!me){authModal('login');return}
  app.innerHTML='<section class="page-wrap">'+shellTitle('YOUR CONTROL ROOM','Developer workspace','Track your bots, manage your profile and follow every review.')+'<div class="dashboard-layout"><aside class="dash-side"><div class="profile-mini"><div class="profile-avatar">'+esc(me.username[0].toUpperCase())+'</div><div><strong>'+esc(me.username)+'</strong><span>'+(me.role==='owner'?'Platform owner':'Bot developer')+'</span></div></div><button class="dash-nav active" data-tab="bots">▦ My bots</button><button class="dash-nav" data-tab="profile">◎ Profile</button><button class="dash-nav" data-tab="notifications">♧ Notifications</button>'+(me.role==='owner'?'<button class="dash-nav owner-nav" data-page="admin">✦ Owner studio</button>':'')+'</aside><div class="dash-main"><div id="dashContent"><div class="boot"><span class="loader"></span> Loading workspace…</div></div></div></div></section>';
  showDashTab('bots');
}

async function showDashTab(tab){
  document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x.dataset.tab===tab));
  const el=$('#dashContent'); if(!el) return;
  try{
    if(tab==='bots'){
      const d=await api('/dashboard');
      const counts={all:d.bots.length,pending:d.bots.filter(x=>x.status==='pending').length,approved:d.bots.filter(x=>x.status==='approved').length,rejected:d.bots.filter(x=>x.status==='rejected').length};
      const visible=activeTab==='all'?d.bots:d.bots.filter(x=>x.status===activeTab);
      el.innerHTML='<div class="dash-heading"><div><h2>My submissions</h2><p>Every bot you submit is tracked here.</p></div><button class="btn btn-primary" data-action="submitbot">＋ Add a bot</button></div><div class="summary-cards">'+[['all','All bots'],['pending','In review'],['approved','Published'],['rejected','Needs changes']].map(([k,l])=>'<button class="summary-card '+(activeTab===k?'selected':'')+'" data-filter="'+k+'"><strong>'+counts[k]+'</strong><span>'+l+'</span></button>').join('')+'</div><div class="submission-list">'+(visible.map(b=>{
        const desc = String(b.description||'');
        return '<article class="submission-card"><div class="submission-top"><div><h3>'+esc(b.name)+'</h3><span class="muted small">'+esc(b.category)+' · Submitted '+date(b.created_at)+'</span></div><span class="status-pill '+esc(b.status)+'">'+(b.status==='pending'?'◷ In review':b.status==='approved'?'✓ Published':'! Rejected')+'</span></div><p>'+esc(desc.slice(0,210))+'</p>'+(b.status==='pending'?'<div class="status-explain">Your listing is saved. The owner must approve it before it appears in the public store.</div>':'')+(b.status==='rejected'?'<div class="review-feedback"><b>Review feedback</b><p>'+esc(b.rejection_reason||'No reason was provided. You can update and resubmit after contacting the owner.')+'</p></div>':'')+(b.status==='approved'?'<div class="published-link">✓ This bot is visible in the public store.</div>':'')+'</article>'
      }).join('')||empty('No submissions in this view',activeTab==='all'?'Submit your first bot to get started.':'Nothing here yet.'))+'</div>';
    } else if(tab==='profile'){
      const d=await api('/me');
      el.innerHTML='<div class="dash-heading"><div><h2>Public profile</h2><p>Tell the BOTVERSE community about yourself.</p></div></div><div class="surface form-surface"><div class="form-row"><label>Username</label><input class="input" value="'+esc(me.username)+'" disabled></div><div class="form-row"><label>About you</label><textarea class="input" id="bio" maxlength="240" placeholder="A short developer bio…">'+esc(d.user?.bio||'')+'</textarea></div><div class="form-row"><label>GitHub profile (optional)</label><input class="input" id="github" value="'+esc(d.user?.github||'')+'" placeholder="https://github.com/username"></div><div class="form-row"><label>Avatar URL (optional)</label><input class="input" id="avatar" value="'+esc(d.user?.avatar||'')+'" placeholder="https://…"></div><button class="btn btn-primary" data-action="saveprofile">Save profile</button></div>';
    } else {
      const d=await api('/dashboard');
      el.innerHTML='<div class="dash-heading"><div><h2>Notifications</h2><p>Updates about your listings and account.</p></div></div><div class="notification-list">'+((d.notifications||[]).map(n=>'<article class="notification-item"><span class="notification-dot"></span><div><strong>'+esc(n.message)+'</strong><span>'+date(n.created_at)+'</span></div></article>').join('')||empty('You are all caught up','There are no notifications yet.'))+'</div>';
      await api('/notifications/read',{method:'POST',body:'{}'}).catch(()=>{});
    }
  }catch(e){ el.innerHTML = empty('Could not load workspace', esc(e.message)) }
}

async function community(){
  app.innerHTML='<section class="page-wrap">'+shellTitle('BUILD IN PUBLIC','The community','Ideas, questions and conversations from people building bots.')+'<div class="community-layout"><section class="community-feed"><div class="surface composer"><div class="composer-avatar">'+(me?esc(me.username[0].toUpperCase()):'＋')+'</div><div class="composer-body"><textarea id="newPost" placeholder="'+(me?'Share what you are building, ask a question or start a discussion…':'Sign in to join the conversation…')+'"></textarea><div class="composer-foot"><span>Be kind. Share knowledge.</span><button class="btn btn-primary" data-action="post">Publish post ↗</button></div></div></div><div id="posts">'+empty('Loading conversations','Please wait…')+'</div></section><aside class="surface community-aside"><div class="eyebrow">COMMUNITY GUIDELINES</div><h3>Build better, together.</h3><p>Share useful knowledge, give constructive feedback and respect other developers.</p><div class="guideline">01 <span>Keep discussions respectful</span></div><div class="guideline">02 <span>No spam or harmful links</span></div><div class="guideline">03 <span>Report content that breaks the rules</span></div></aside></div></section>';
  try{
    const d=await api('/community');
    $('#posts').innerHTML=d.posts.map(p=>'<article class="surface post-card"><div class="post-author"><div class="composer-avatar">'+esc((p.username||'?')[0].toUpperCase())+'</div><div><strong>'+esc(p.username)+(p.role==='owner'?' ✦':'')+'</strong><span>'+date(p.created_at)+'</span></div></div><p class="post-body">'+esc(p.body)+'</p><div class="post-actions"><button data-likepost="'+p.id+'">♥ '+(p.likes||0)+'</button><button data-comments="'+p.id+'">Comments · '+(p.comments||0)+'</button><button data-report="post:'+p.id+'">Report</button>'+(me?.role==='owner'?'<button data-deletepost="'+p.id+'">Remove</button>':'')+'</div><div id="comments-'+p.id+'"></div><form data-commentform="'+p.id+'" style="display:none"><input class="input" name="comment" placeholder="Write a comment…" required><button class="btn btn-primary">Send</button></form></article>').join('')||empty('Start the conversation','There are no posts yet. Be the first to share an idea.');
  }catch(e){toast(e.message,'error')}
}

async function admin(){
  if(!me||me.role!=='owner'){toast('Owner access is not configured for this account. Set OWNER_EMAIL in Render to your signup email, then sign in again.','error');return}
  app.innerHTML='<section class="page-wrap">'+shellTitle('PLATFORM CONTROL','Owner studio','Review submissions and manage the BOTVERSE community.')+'<div id="adminContent"><div class="boot"><span class="loader"></span> Loading moderation queue…</div></div></section>';
  try{
    const d=await api('/admin');
    $('#adminContent').innerHTML='<div class="summary-cards admin-stats">'+Object.entries(d.stats||{}).map(([k,v])=>'<div class="summary-card"><strong>'+v+'</strong><span>'+esc(k)+'</span></div>').join('')+'</div>'
    +'<section class="admin-section"><div class="section-heading compact"><div><h2>Submission review</h2><p>Approve a bot to publish it in the public store.</p></div><span class="count-badge">'+(d.pending||[]).length+' waiting</span></div><div class="submission-list">'+((d.pending||[]).map(b=>'<article class="submission-card"><div class="submission-top"><div><h3>'+esc(b.name)+'</h3><span class="muted small">by '+esc(b.developer_name)+' · '+esc(b.developer_email||'')+'</span></div><span class="status-pill pending">◷ Pending</span></div><p>'+esc(b.description||'')+'</p><div class="admin-meta"><span>'+esc(b.category||'')+'</span><a href="'+esc(b.access_url)+'" target="_blank" rel="noopener">Open access URL ↗</a>'+(b.github_url?'<a href="'+esc(b.github_url)+'" target="_blank" rel="noopener">GitHub ↗</a>':'')+'</div><div class="admin-actions"><button class="btn btn-primary" data-review="'+b.id+':approved">✓ Approve & publish</button><button class="btn btn-danger" data-review="'+b.id+':rejected">Reject</button></div></article>').join('')||empty('Queue is clear','No bot submissions are waiting for review.'))+'</div></section>'
    +'<section class="admin-section"><div class="section-heading compact"><div><h2>Open reports</h2><p>Review community reports.</p></div></div><div class="submission-list">'+((d.reports||[]).map(r=>'<article class="submission-card"><h3>'+esc(r.target_type)+' #'+r.target_id+'</h3><p>'+esc(r.reason||'')+'</p><span class="muted small">Reported by '+esc(r.reporter||'')+'</span><div class="admin-actions"><button class="btn btn-outline" data-resolvereport="'+r.id+'">Mark resolved</button></div></article>').join('')||empty('No open reports','Your moderation inbox is clear.'))+'</div></section>'
    +'<section class="admin-section"><div class="section-heading compact"><div><h2>Members</h2><p>Manage community accounts.</p></div></div><div class="surface table-wrap"><table><thead><tr><th>Member</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>'+(d.users||[]).map(u=>'<tr><td>'+esc(u.username)+'</td><td>'+esc(u.email)+'</td><td>'+esc(u.role)+'</td><td>'+(u.suspended?'Suspended':'Active')+'</td><td>'+(u.role==='member'?'<button class="link-button" data-suspend="'+u.id+':'+(u.suspended?0:1)+'">'+(u.suspended?'Restore':'Suspend')+'</button>':'')+'</td></tr>').join('')+'</tbody></table></div></section>';
  }catch(e){toast(e.message,'error')}
}

function modal(title,content){
  modalRoot.innerHTML='<div class="modal-backdrop"><section class="modal"><button class="modal-x" data-close>×</button><div class="eyebrow">BOTVERSE ACCOUNT</div><h2>'+title+'</h2><div id="modalNotice"></div>'+content+'</section></div>';
}
function closeModal(){ modalRoot.innerHTML=''; }

function submitModal(){
  if(!me){authModal('login');return}
  modal('Submit your bot',
    '<p class="modal-intro">Your listing enters the review queue. It becomes public only after the BOTVERSE owner approves it.</p>'
    +'<form id="botForm"><div class="form-row"><label>Bot name *</label><input class="input" name="name" required maxlength="60" placeholder="e.g FACELESS X MD"></div>'
    +'<div class="form-row"><label>Bot logo URL (optional)</label><input class="input" name="logo_url" placeholder="https://…"></div>'
    +'<div class="form-row"><label>Short description *</label><textarea class="input" name="description" required maxlength="500" placeholder="What does your bot do?"></textarea></div>'
    +'<div class="form-row"><label>Features (optional)</label><textarea class="input" name="features" maxlength="500" placeholder="AI, music, games, group tools…"></textarea></div>'
    +'<div class="form-grid"><div class="form-row"><label>Pair / Access URL *</label><input class="input" name="access_url" required placeholder="https://your-pair-site.com"></div>'
    +'<div class="form-row"><label>GitHub repo (optional - skip if none)</label><input class="input" name="github_url" placeholder="https://github.com/you/bot"></div></div>'
    +'<div class="form-row"><label>Category</label><select class="input" name="category"><option>WhatsApp</option><option>Telegram</option><option>Discord</option><option>AI</option><option>Other</option></select></div>'
    +'<button class="btn btn-primary btn-full" type="submit">Submit for approval</button></form>');
  $('#botForm').onsubmit=async e=>{
    e.preventDefault();
    const btn=e.submitter; btn.disabled=true; btn.textContent='Submitting…';
    try{
      const body=Object.fromEntries(new FormData(e.target));
      await api('/bots',{method:'POST',body:JSON.stringify(body)});
      closeModal(); toast('Bot submitted! Waiting for owner approval.','success');
      if(me) dashboard();
    }catch(err){
      const n=$('#modalNotice'); if(n) n.innerHTML='<div class="inline-error">'+esc(err.message)+'</div>';
      btn.disabled=false; btn.textContent='Submit for approval';
    }
  };
}

function reportModal(target){
  if(!me){authModal('login');return}
  const [type,id]=String(target).split(':');
  modal('Report listing','<p class="modal-intro">Tell the owner why this '+esc(type)+' should be reviewed.</p><form id="reportForm"><div class="form-row"><label>Reason</label><textarea class="input" name="reason" required maxlength="300" placeholder="Broken link, scam, spam…"></textarea></div><button class="btn btn-danger btn-full">Send report</button></form>');
  $('#reportForm').onsubmit=async e=>{
    e.preventDefault();
    try{
      const body=Object.fromEntries(new FormData(e.target));
      await api('/reports',{method:'POST',body:JSON.stringify({target_type:type,target_id:id,reason:body.reason})});
      closeModal(); toast('Report sent. Owner will review it.','success');
    }catch(err){ toast(err.message,'error') }
  };
}

async function loadComments(postId, container){
  try{
    const d=await api('/community/'+postId+'/comments');
    container.innerHTML = (d.comments||[]).map(c=>'<div class="comment"><b>'+esc(c.username)+'</b> — '+esc(c.body)+'</div>').join('') || '<div class="comment muted">No comments yet.</div>';
  }catch(e){ container.innerHTML='<div class="comment">Could not load comments.</div>' }
}

// GLOBAL CLICK HANDLER - THIS WAS MISSING
document.addEventListener('click', async e=>{
  const closeBtn = e.target.closest('[data-close]');
  if(closeBtn){ closeModal(); return; }
  if(e.target.classList.contains('modal-backdrop')){ closeModal(); return; }

  const menuBtn = e.target.closest('.mobile-menu');
  if(menuBtn){ $('#nav')?.classList.toggle('open'); return; }

  const pageBtn = e.target.closest('[data-page]');
  if(pageBtn){ go(pageBtn.dataset.page); return; }

  const tabBtn = e.target.closest('[data-tab]');
  if(tabBtn){ showDashTab(tabBtn.dataset.tab); return; }

  const filterBtn = e.target.closest('[data-filter]');
  if(filterBtn){ activeTab = filterBtn.dataset.filter; showDashTab('bots'); return; }

  const botBtn = e.target.closest('[data-bot]');
  if(botBtn){ detail(botBtn.dataset.bot); return; }

  const actionBtn = e.target.closest('[data-action]');
  if(actionBtn){
    const a = actionBtn.dataset.action;
    if(a==='auth') authModal('login');
    else if(a==='register') authModal('register');
    else if(a==='submitbot') submitModal();
    else if(a==='post'){
      if(!me){authModal('login');return}
      const ta=$('#newPost'); const body=ta?.value.trim();
      if(!body){toast('Write something first.','error');return}
      try{ await api('/community',{method:'POST',body:JSON.stringify({body})}); toast('Post published!','success'); community(); }catch(err){toast(err.message,'error')}
      return;
    }
    else if(a==='saveprofile'){
      try{ await api('/me',{method:'PUT',body:JSON.stringify({bio:$('#bio')?.value||'',github:$('#github')?.value||'',avatar:$('#avatar')?.value||''})}); toast('Profile saved!','success'); }catch(err){toast(err.message,'error')}
      return;
    }
    else if(a==='logout'){
      try{ await api('/logout',{method:'POST',body:'{}'}); }catch{}
      me=null; account(); toast('Logged out.'); go('home'); return;
    }
    return;
  }

  const likeBot = e.target.closest('[data-likebot]');
  if(likeBot){
    if(!me){authModal('login');return}
    try{
      const d=await api('/bots/'+likeBot.dataset.likebot+'/like',{method:'POST',body:'{}'});
      toast(d.liked?'Liked!':'Like removed.','success');
      detail(likeBot.dataset.likebot);
    }catch(err){toast(err.message,'error')}
    return;
  }

  const likePost = e.target.closest('[data-likepost]');
  if(likePost){
    if(!me){authModal('login');return}
    try{ await api('/community/'+likePost.dataset.likepost+'/like',{method:'POST',body:'{}'}); community(); }catch(err){toast(err.message,'error')}
    return;
  }

  const cBtn = e.target.closest('[data-comments]');
  if(cBtn){
    const id=cBtn.dataset.comments;
    const form=document.querySelector('[data-commentform="'+id+'"]');
    const box=$('#comments-'+id);
    if(form) form.style.display = form.style.display==='none'?'flex':'none';
    if(box && !openComments.has(id)){ openComments.add(id); loadComments(id, box); }
    return;
  }

  const rep = e.target.closest('[data-report]');
  if(rep){ reportModal(rep.dataset.report); return; }

  const delPost = e.target.closest('[data-deletepost]');
  if(delPost){
    if(!confirm('Remove this post?')) return;
    try{ await api('/community/'+delPost.dataset.deletepost,{method:'DELETE'}); toast('Post removed.','success'); community(); }catch(err){toast(err.message,'error')}
    return;
  }

  const rev = e.target.closest('[data-review]');
  if(rev){
    const [id,status]=rev.dataset.review.split(':');
    let reason='';
    if(status==='rejected'){ reason = prompt('Rejection reason (optional):') || ''; }
    try{ await api('/admin/bots/'+id+'/review',{method:'POST',body:JSON.stringify({status,rejection_reason:reason})}); toast(status==='approved'?'Bot approved and published!':'Bot rejected.','success'); admin(); }catch(err){toast(err.message,'error')}
    return;
  }

  const resRep = e.target.closest('[data-resolvereport]');
  if(resRep){
    try{ await api('/admin/reports/'+resRep.dataset.resolvereport+'/resolve',{method:'POST',body:'{}'}); toast('Report resolved.','success'); admin(); }catch(err){toast(err.message,'error')}
    return;
  }

  const sus = e.target.closest('[data-suspend]');
  if(sus){
    const [id,val]=sus.dataset.suspend.split(':');
    try{ await api('/admin/users/'+id+'/suspend',{method:'POST',body:JSON.stringify({suspended:val==='1'})}); toast('User updated.','success'); admin(); }catch(err){toast(err.message,'error')}
    return;
  }
});

// Comment forms
document.addEventListener('submit', async e=>{
  const f=e.target.closest('[data-commentform]');
  if(!f) return;
  e.preventDefault();
  if(!me){authModal('login');return}
  const id=f.dataset.commentform;
  const input=f.querySelector('input[name="comment"]');
  const body=input?.value.trim(); if(!body) return;
  try{ await api('/community/'+id+'/comments',{method:'POST',body:JSON.stringify({body})}); input.value=''; const box=$('#comments-'+id); if(box) loadComments(id,box); toast('Comment added!','success'); }catch(err){toast(err.message,'error')}
});

// Init
(async()=>{
  try{ const d=await api('/me'); me=d.user||null; }catch{ me=null; }
  account();
  home();
})();
