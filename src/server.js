'use strict';
const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const production = process.env.NODE_ENV === 'production';
const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, 'bothub.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE,
 email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'member', bio TEXT NOT NULL DEFAULT '',
 github TEXT NOT NULL DEFAULT '', avatar TEXT NOT NULL DEFAULT '',
 suspended INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS bots (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 name TEXT NOT NULL, logo_url TEXT NOT NULL DEFAULT '', description TEXT NOT NULL,
 access_url TEXT NOT NULL, github_url TEXT NOT NULL DEFAULT '',
 category TEXT NOT NULL DEFAULT 'WhatsApp', features TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending', featured INTEGER NOT NULL DEFAULT 0,
 rejection_reason TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS bot_likes (
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 bot_id INTEGER NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
 PRIMARY KEY(user_id, bot_id)
);
CREATE TABLE IF NOT EXISTS posts (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS comments (
 id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS post_likes (
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 PRIMARY KEY(user_id, post_id)
);
CREATE TABLE IF NOT EXISTS reports (
 id INTEGER PRIMARY KEY AUTOINCREMENT, reporter_id INTEGER NOT NULL REFERENCES users(id),
 target_type TEXT NOT NULL, target_id INTEGER NOT NULL, reason TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS notifications (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 message TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_bots_status ON bots(status);
CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC);
`);

// Generate a secure fallback so the service can boot even if Render has no SESSION_SECRET.
// Set SESSION_SECRET in Render for a stable secret across restarts.
const configuredSecret = process.env.SESSION_SECRET;
const secret = configuredSecret && configuredSecret.length >= 32
  ? configuredSecret
  : crypto.randomBytes(48).toString('hex');
if (production && (!configuredSecret || configuredSecret.length < 32)) {
  console.warn('SESSION_SECRET is not configured; using a temporary secure secret for this process. Set SESSION_SECRET in Render to keep sessions valid across restarts.');
}
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: dataDir, concurrentDB: true }),
  secret: secret || 'local-development-only-change-this-secret-before-deploying',
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: production, maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: production ? '1h' : 0 }));

const OWNER_EMAIL = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
const clean = (v, max = 5000) => String(v ?? '').trim().slice(0, max);
const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const httpUrl = v => { try { const u = new URL(v); return ['http:', 'https:'].includes(u.protocol) ? u.toString() : null; } catch { return null; } };
const publicUser = u => ({ id:u.id, username:u.username, role:u.role, bio:u.bio, github:u.github, avatar:u.avatar, created_at:u.created_at });
const userById = id => db.prepare('SELECT * FROM users WHERE id=?').get(id);
function auth(req,res,next) {
  const u = req.session.userId && userById(req.session.userId);
  if (!u || u.suspended) return res.status(401).json({ error: 'Please sign in to continue.' });
  req.user = u; next();
}
function owner(req,res,next) {
  if (!req.user || req.user.role !== 'owner') return res.status(403).json({ error:'Owner access required.' });
  if (!req.session.ownerVerified) return res.status(423).json({ error:'Owner PIN verification is required.' });
  next();
}
function notify(userId, message) {
  db.prepare('INSERT INTO notifications(user_id,message) VALUES(?,?)').run(userId, message);
}
function botView(row, userId) {
  return { ...row, liked: !!(userId && db.prepare('SELECT 1 FROM bot_likes WHERE user_id=? AND bot_id=?').get(userId,row.id)),
    likes: db.prepare('SELECT count(*) n FROM bot_likes WHERE bot_id=?').get(row.id).n,
    developer: db.prepare('SELECT id,username,role FROM users WHERE id=?').get(row.user_id) };
}
app.get('/api/health', (req,res) => res.json({ status:'ok', service:'BotHub' }));
app.get('/api/me', (req,res) => {
  let u = req.session.userId && userById(req.session.userId);
  if (!u || u.suspended) return res.json({ user:null });
  // Promote the configured platform owner, including accounts created before OWNER_EMAIL was set.
  if (OWNER_EMAIL && u.email.toLowerCase() === OWNER_EMAIL && u.role !== 'owner') {
    db.prepare("UPDATE users SET role='owner' WHERE id=?").run(u.id);
    u = userById(u.id);
  }
  res.json({ user:{...publicUser(u), owner_verified:u.role==='owner' && !!req.session.ownerVerified}, unread:db.prepare('SELECT count(*) n FROM notifications WHERE user_id=? AND read=0').get(u.id).n });
});
app.post('/api/register', rateLimit({windowMs:60*60*1000,limit:10}), async (req,res) => {
  const username=clean(req.body.username,24), email=clean(req.body.email,254).toLowerCase(), password=String(req.body.password||'');
  if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) return res.status(400).json({error:'Username must be 3–24 letters, numbers or underscores.'});
  if (!emailOk(email)) return res.status(400).json({error:'Enter a valid email address.'});
  if (password.length < 10 || password.length > 128) return res.status(400).json({error:'Password must be 10–128 characters.'});
  if (db.prepare('SELECT 1 FROM users WHERE lower(email)=? OR lower(username)=?').get(email,username.toLowerCase())) return res.status(409).json({error:'That email or username is already registered.'});
  const role = OWNER_EMAIL && email === OWNER_EMAIL ? 'owner' : 'member';
  const hash = await bcrypt.hash(password,12);
  try {
    const result=db.prepare('INSERT INTO users(username,email,password_hash,role) VALUES(?,?,?,?)').run(username,email,hash,role);
    req.session.userId=Number(result.lastInsertRowid);
    res.status(201).json({user:publicUser(userById(req.session.userId))});
  } catch { res.status(409).json({error:'Could not create this account. Check that the email and username are unique.'}); }
});
app.post('/api/login', rateLimit({windowMs:15*60*1000,limit:15}), async (req,res) => {
  const email=clean(req.body.email,254).toLowerCase(), password=String(req.body.password||'');
  const u=db.prepare('SELECT * FROM users WHERE lower(email)=?').get(email);
  if (!u || !(await bcrypt.compare(password,u.password_hash))) return res.status(401).json({error:'Email or password is incorrect.'});
  if (u.suspended) return res.status(403).json({error:'This account is suspended. Contact the BotHub team.'});
  if (OWNER_EMAIL && u.email.toLowerCase() === OWNER_EMAIL && u.role !== 'owner') {
    db.prepare("UPDATE users SET role='owner' WHERE id=?").run(u.id);
  }
  const signedInUser = userById(u.id);
  req.session.regenerate(err => {
    if (err) return res.status(500).json({error:'Could not start your session.'});
    req.session.userId=signedInUser.id; res.json({user:publicUser(signedInUser)});
  });
});
app.post('/api/admin/unlock',auth,rateLimit({windowMs:15*60*1000,limit:8}), (req,res)=>{
  if(req.user.role!=='owner')return res.status(403).json({error:'Owner access required.'});
  const configured=process.env.OWNER_PIN;
  const supplied=String(req.body.pin||'');
  if(!configured)return res.status(503).json({error:'Owner PIN is not configured. Add OWNER_PIN in the Render environment settings.'});
  const a=Buffer.from(supplied),b=Buffer.from(configured);
  if(a.length!==b.length || !crypto.timingSafeEqual(a,b))return res.status(401).json({error:'Incorrect owner PIN.'});
  req.session.ownerVerified=true;
  res.json({ok:true,owner_verified:true});
});
app.post('/api/admin/lock',auth,(req,res)=>{req.session.ownerVerified=false;res.json({ok:true});});
app.post('/api/logout',(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/api/bots',(req,res)=>{
  const q=clean(req.query.q,100), category=clean(req.query.category,40);
  let sql=`SELECT b.*,u.username developer_name FROM bots b JOIN users u ON u.id=b.user_id WHERE b.status='approved'`;
  const args=[];
  if(q){sql+=' AND (b.name LIKE ? OR b.description LIKE ? OR b.features LIKE ?)';args.push('%'+q+'%','%'+q+'%','%'+q+'%');}
  if(category && category!=='All'){sql+=' AND b.category=?';args.push(category);}
  sql+=' ORDER BY b.featured DESC,b.created_at DESC LIMIT 100';
  res.json({bots:db.prepare(sql).all(...args).map(b=>botView(b,req.session.userId))});
});
app.get('/api/bots/:id',(req,res)=>{
  const b=db.prepare(`SELECT b.*,u.username developer_name FROM bots b JOIN users u ON u.id=b.user_id WHERE b.id=? AND b.status='approved'`).get(Number(req.params.id));
  if(!b)return res.status(404).json({error:'Bot listing not found.'});
  res.json({bot:botView(b,req.session.userId)});
});
app.post('/api/bots',auth,(req,res)=>{
  const name=clean(req.body.name,60),description=clean(req.body.description,3000),access=httpUrl(clean(req.body.access_url,500));
  const logo=clean(req.body.logo_url,500),github=clean(req.body.github_url,500),category=clean(req.body.category,40)||'WhatsApp',features=clean(req.body.features,1000);
  if(name.length<2||description.length<20||!access)return res.status(400).json({error:'Enter a bot name, a description of at least 20 characters and a valid access URL.'});
  if(logo && !httpUrl(logo))return res.status(400).json({error:'Logo URL must be a valid HTTP or HTTPS URL.'});
  if(github && !/^https:\/\/(www\.)?github\.com\//i.test(github))return res.status(400).json({error:'GitHub URL must point to github.com.'});
  const result=db.prepare('INSERT INTO bots(user_id,name,logo_url,description,access_url,github_url,category,features) VALUES(?,?,?,?,?,?,?,?)').run(req.user.id,name,logo,description,access,github,category,features);
  res.status(201).json({id:Number(result.lastInsertRowid),status:'pending',message:'Your bot has been submitted for owner review.'});
});
app.get('/api/dashboard',auth,(req,res)=>{
  const bots=db.prepare('SELECT * FROM bots WHERE user_id=? ORDER BY created_at DESC').all(req.user.id);
  const posts=db.prepare('SELECT count(*) n FROM posts WHERE user_id=?').get(req.user.id).n;
  const comments=db.prepare('SELECT count(*) n FROM comments WHERE user_id=?').get(req.user.id).n;
  const likes=db.prepare('SELECT count(*) n FROM bot_likes l JOIN bots b ON b.id=l.bot_id WHERE b.user_id=?').get(req.user.id).n;
  const counts=db.prepare("SELECT status,count(*) n FROM bots WHERE user_id=? GROUP BY status").all(req.user.id).reduce((o,x)=>(o[x.status]=x.n,o),{});
  res.json({bots,postCount:posts,commentCount:comments,likes,counts,notifications:db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 30').all(req.user.id)});
});
// Developers can edit their own listings. Any meaningful edit returns the listing to owner review.
app.patch('/api/dashboard/bots/:id',auth,(req,res)=>{
  const id=Number(req.params.id);
  const bot=db.prepare('SELECT * FROM bots WHERE id=? AND user_id=?').get(id,req.user.id);
  if(!bot)return res.status(404).json({error:'Bot listing not found in your workspace.'});
  const name=clean(req.body.name ?? bot.name,60);
  const description=clean(req.body.description ?? bot.description,3000);
  const access=httpUrl(clean(req.body.access_url ?? bot.access_url,500));
  const logo=clean(req.body.logo_url ?? bot.logo_url,500);
  const github=clean(req.body.github_url ?? bot.github_url,500);
  const category=clean(req.body.category ?? bot.category,40)||'Other';
  const features=clean(req.body.features ?? bot.features,1000);
  if(name.length<2||description.length<20||!access)return res.status(400).json({error:'Enter a name, a description of at least 20 characters and a valid access URL.'});
  if(logo&&!httpUrl(logo))return res.status(400).json({error:'Logo URL must be HTTP or HTTPS.'});
  if(github&&!/^https:\/\/(www\.)?github\.com\//i.test(github))return res.status(400).json({error:'GitHub URL must point to github.com.'});
  db.prepare("UPDATE bots SET name=?,description=?,access_url=?,logo_url=?,github_url=?,category=?,features=?,status='pending',rejection_reason='',updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?")
    .run(name,description,access,logo,github,category,features,id,req.user.id);
  res.json({ok:true,status:'pending',message:'Changes saved and sent for owner review.'});
});
app.delete('/api/dashboard/bots/:id',auth,(req,res)=>{
  const result=db.prepare("DELETE FROM bots WHERE id=? AND user_id=? AND status IN ('pending','rejected')").run(Number(req.params.id),req.user.id);
  if(!result.changes)return res.status(409).json({error:'Only your pending or rejected listings can be deleted.'});
  res.json({ok:true});
});
app.patch('/api/profile',auth,(req,res)=>{
  const bio=clean(req.body.bio,240),github=clean(req.body.github,300),avatar=clean(req.body.avatar,500);
  if(github && !/^https:\/\/(www\.)?github\.com\//i.test(github))return res.status(400).json({error:'GitHub profile must use github.com.'});
  if(avatar && !httpUrl(avatar))return res.status(400).json({error:'Avatar must be a valid HTTP or HTTPS URL.'});
  db.prepare('UPDATE users SET bio=?,github=?,avatar=? WHERE id=?').run(bio,github,avatar,req.user.id);
  res.json({user:publicUser(userById(req.user.id))});
});
app.post('/api/bots/:id/like',auth,(req,res)=>{
  const id=Number(req.params.id),b=db.prepare("SELECT id FROM bots WHERE id=? AND status='approved'").get(id);
  if(!b)return res.status(404).json({error:'Bot not found.'});
  const exists=db.prepare('SELECT 1 FROM bot_likes WHERE user_id=? AND bot_id=?').get(req.user.id,id);
  exists?db.prepare('DELETE FROM bot_likes WHERE user_id=? AND bot_id=?').run(req.user.id,id):db.prepare('INSERT INTO bot_likes(user_id,bot_id) VALUES(?,?)').run(req.user.id,id);
  res.json({liked:!exists,likes:db.prepare('SELECT count(*) n FROM bot_likes WHERE bot_id=?').get(id).n});
});
app.get('/api/community',(req,res)=>{
  const posts=db.prepare(`SELECT p.*,u.username,u.role,u.avatar,
    (SELECT count(*) FROM post_likes l WHERE l.post_id=p.id) likes,
    (SELECT count(*) FROM comments c WHERE c.post_id=p.id) comments,
    (SELECT count(*) FROM post_likes l WHERE l.post_id=p.id AND l.user_id=?) liked
    FROM posts p JOIN users u ON u.id=p.user_id ORDER BY p.id DESC LIMIT 100`).all(req.session.userId||0);
  res.json({posts});
});
app.post('/api/community',auth,(req,res)=>{
  const body=clean(req.body.body,2000);
  if(body.length<2)return res.status(400).json({error:'Write something before posting.'});
  const r=db.prepare('INSERT INTO posts(user_id,body) VALUES(?,?)').run(req.user.id,body);
  res.status(201).json({id:Number(r.lastInsertRowid)});
});
app.get('/api/community/:id/comments',(req,res)=>{
  res.json({comments:db.prepare('SELECT c.*,u.username,u.role FROM comments c JOIN users u ON u.id=c.user_id WHERE c.post_id=? ORDER BY c.id ASC').all(Number(req.params.id))});
});
app.post('/api/community/:id/comments',auth,(req,res)=>{
  const post=Number(req.params.id),body=clean(req.body.body,1000);
  if(!db.prepare('SELECT 1 FROM posts WHERE id=?').get(post))return res.status(404).json({error:'Post not found.'});
  if(body.length<1)return res.status(400).json({error:'Comment cannot be empty.'});
  db.prepare('INSERT INTO comments(post_id,user_id,body) VALUES(?,?,?)').run(post,req.user.id,body);
  res.status(201).json({ok:true});
});
app.post('/api/community/:id/like',auth,(req,res)=>{
  const id=Number(req.params.id);if(!db.prepare('SELECT 1 FROM posts WHERE id=?').get(id))return res.status(404).json({error:'Post not found.'});
  const found=db.prepare('SELECT 1 FROM post_likes WHERE user_id=? AND post_id=?').get(req.user.id,id);
  found?db.prepare('DELETE FROM post_likes WHERE user_id=? AND post_id=?').run(req.user.id,id):db.prepare('INSERT INTO post_likes(user_id,post_id) VALUES(?,?)').run(req.user.id,id);
  res.json({liked:!found,likes:db.prepare('SELECT count(*) n FROM post_likes WHERE post_id=?').get(id).n});
});
app.post('/api/report',auth,(req,res)=>{
  const type=clean(req.body.target_type,20),id=Number(req.body.target_id),reason=clean(req.body.reason,500);
  if(!['bot','post','comment'].includes(type)||!Number.isInteger(id)||id<1||reason.length<5)return res.status(400).json({error:'Choose a valid item and explain the report.'});
  db.prepare('INSERT INTO reports(reporter_id,target_type,target_id,reason) VALUES(?,?,?,?)').run(req.user.id,type,id,reason);
  res.json({ok:true});
});
app.get('/api/notifications',auth,(req,res)=>res.json({items:db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50').all(req.user.id)}));
app.post('/api/notifications/read',auth,(req,res)=>{db.prepare('UPDATE notifications SET read=1 WHERE user_id=?').run(req.user.id);res.json({ok:true});});

app.get('/api/admin',auth,owner,(req,res)=>{
  const pending=db.prepare("SELECT b.*,u.username developer_name,u.email developer_email FROM bots b JOIN users u ON u.id=b.user_id WHERE b.status='pending' ORDER BY b.id").all();
  const allBots=db.prepare("SELECT b.*,u.username developer_name,u.email developer_email FROM bots b JOIN users u ON u.id=b.user_id ORDER BY b.updated_at DESC,b.id DESC LIMIT 250").all();
  const reports=db.prepare("SELECT r.*,u.username reporter FROM reports r JOIN users u ON u.id=r.reporter_id WHERE r.status='open' ORDER BY r.id DESC").all();
  const users=db.prepare('SELECT id,username,email,role,suspended,created_at FROM users ORDER BY id DESC LIMIT 250').all();
  const recentPosts=db.prepare('SELECT p.id,p.body,p.created_at,u.username FROM posts p JOIN users u ON u.id=p.user_id ORDER BY p.id DESC LIMIT 50').all();
  const stats={users:db.prepare('SELECT count(*) n FROM users').get().n,bots:db.prepare('SELECT count(*) n FROM bots').get().n,approved:db.prepare("SELECT count(*) n FROM bots WHERE status='approved'").get().n,pending:pending.length,posts:db.prepare('SELECT count(*) n FROM posts').get().n,reports:reports.length};
  res.json({pending,allBots,reports,users,recentPosts,stats});
});
app.patch('/api/admin/bots/:id',auth,owner,(req,res)=>{
  const id=Number(req.params.id),status=clean(req.body.status,20);
  if(!['approved','rejected','removed'].includes(status))return res.status(400).json({error:'Invalid moderation action.'});
  const b=db.prepare('SELECT * FROM bots WHERE id=?').get(id);if(!b)return res.status(404).json({error:'Bot not found.'});
  if(status==='removed')db.prepare("UPDATE bots SET status='removed',updated_at=CURRENT_TIMESTAMP WHERE id=?").run(id);
  else db.prepare('UPDATE bots SET status=?,rejection_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(status, status==='rejected'?clean(req.body.reason,500):'',id);
  notify(b.user_id, status==='approved'?'Your BotHub listing was approved.':status==='rejected'?'Your BotHub listing was rejected.':'Your BotHub listing was removed by an owner.');
  res.json({ok:true});
});
app.patch('/api/admin/users/:id',auth,owner,(req,res)=>{
  const id=Number(req.params.id),suspended=!!req.body.suspended;
  if(id===req.user.id)return res.status(400).json({error:'You cannot suspend your own owner account.'});
  const target=userById(id);if(!target)return res.status(404).json({error:'User not found.'});
  if(target.role==='owner')return res.status(403).json({error:'Owner accounts cannot be suspended here.'});
  db.prepare('UPDATE users SET suspended=? WHERE id=?').run(suspended?1:0,id);
  res.json({ok:true});
});
app.patch('/api/admin/reports/:id',auth,owner,(req,res)=>{
  db.prepare("UPDATE reports SET status='resolved' WHERE id=?").run(Number(req.params.id));res.json({ok:true});
});
app.delete('/api/admin/posts/:id',auth,owner,(req,res)=>{db.prepare('DELETE FROM posts WHERE id=?').run(Number(req.params.id));res.json({ok:true});});
app.patch('/api/admin/bots/:id/feature',auth,owner,(req,res)=>{db.prepare('UPDATE bots SET featured=? WHERE id=?').run(req.body.featured?1:0,Number(req.params.id));res.json({ok:true});});

app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'..','public','index.html')));
app.use((err,req,res,next)=>{console.error(err);res.status(500).json({error:'An unexpected server error occurred.'});});
const port=Number(process.env.PORT)||3000;
app.listen(port,'0.0.0.0',()=>console.log(`BotHub listening on 0.0.0.0:${port}`));
