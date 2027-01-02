// Saanjh standalone server — zero dependencies (Node 22+ built-ins only)
// DB: SQLite via node:sqlite (swap DATABASE layer for Postgres when hosted at scale)
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const { DatabaseSync } = require('node:sqlite');
const PORT = process.env.PORT || 8080;
const ROOT = __dirname, PUB = path.join(ROOT, 'public'), DATA = process.env.DATA_DIR || path.join(ROOT, 'data'), UP = path.join(DATA, 'uploads');
fs.mkdirSync(UP, { recursive: true });
// copy seed reels into persistent uploads if missing (volume-safe)
try { const seedDir = path.join(ROOT, 'data', 'uploads'); if (seedDir !== UP && fs.existsSync(seedDir)) for (const f of fs.readdirSync(seedDir)) { const d = path.join(UP, f); if (!fs.existsSync(d)) fs.copyFileSync(path.join(seedDir, f), d); } } catch {}
const SECRET = process.env.SESSION_SECRET || (() => { const f = path.join(DATA, '.secret'); if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8'); const s = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(f, s, { mode: 0o600 }); return s; })();
const db = new DatabaseSync(process.env.DB_PATH || path.join(DATA, 'saanjh.db'));
// Speed: prepared-statement cache (har request te query dobara prepare nahi hundi)
const _stmts = new Map(), _prepare = db.prepare.bind(db);
db.prepare = sql => { let st = _stmts.get(sql); if (!st) { st = _prepare(sql); if (_stmts.size < 400) _stmts.set(sql, st); } return st; };
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL; PRAGMA cache_size=-8000; PRAGMA temp_store=MEMORY; PRAGMA mmap_size=67108864;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT, pass TEXT, avatar TEXT, bio TEXT DEFAULT '', country TEXT DEFAULT '', lang TEXT DEFAULT 'en', privacy TEXT DEFAULT 'public', is_owner INTEGER DEFAULT 0, created INTEGER);
CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), kind TEXT, media TEXT, caption TEXT DEFAULT '', created INTEGER);
CREATE TABLE IF NOT EXISTS stories(id INTEGER PRIMARY KEY, user_id INTEGER, media TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS likes(post_id INTEGER, user_id INTEGER, PRIMARY KEY(post_id,user_id));
CREATE TABLE IF NOT EXISTS saves(post_id INTEGER, user_id INTEGER, PRIMARY KEY(post_id,user_id));
CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY, post_id INTEGER, user_id INTEGER, text TEXT, created INTEGER, parent_id INTEGER);
CREATE TABLE IF NOT EXISTS follows(follower INTEGER, following INTEGER, PRIMARY KEY(follower,following));
CREATE TABLE IF NOT EXISTS follow_requests(follower INTEGER, following INTEGER, PRIMARY KEY(follower,following));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, from_id INTEGER, to_id INTEGER, text TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY, user_id INTEGER, actor_id INTEGER, type TEXT, ref_id INTEGER, text TEXT, seen INTEGER DEFAULT 0, created INTEGER);
CREATE TABLE IF NOT EXISTS story_views(story_id INTEGER, user_id INTEGER, created INTEGER, PRIMARY KEY(story_id,user_id));
CREATE TABLE IF NOT EXISTS post_views(post_id INTEGER, viewer_key TEXT, created INTEGER, PRIMARY KEY(post_id,viewer_key));
CREATE TABLE IF NOT EXISTS story_likes(story_id INTEGER, user_id INTEGER, PRIMARY KEY(story_id,user_id));
CREATE TABLE IF NOT EXISTS message_reactions(message_id INTEGER, user_id INTEGER, emoji TEXT, PRIMARY KEY(message_id,user_id));`);
const MUSIC = ['bhangra-beat','dhol-dhamaka','tumbi-tune','punjabi-party','romantic-slow','comedy-fun','bhangra-night','dhol-wedding','shagun-celebration','romantic-rain','sad-dil','sad-piano','party-bass','comedy-bounce','travel-road','boss-attitude','shanti-calm','birthday-party'];
if (!db.prepare('PRAGMA table_info(posts)').all().some(c => c.name === 'music')) db.exec("ALTER TABLE posts ADD COLUMN music TEXT DEFAULT ''");
if (!db.prepare('PRAGMA table_info(posts)').all().some(c => c.name === 'music_name')) db.exec("ALTER TABLE posts ADD COLUMN music_name TEXT DEFAULT ''");
if (!db.prepare('PRAGMA table_info(stories)').all().some(c => c.name === 'music')) db.exec("ALTER TABLE stories ADD COLUMN music TEXT DEFAULT ''");
if (!db.prepare('PRAGMA table_info(stories)').all().some(c => c.name === 'music_name')) db.exec("ALTER TABLE stories ADD COLUMN music_name TEXT DEFAULT ''");
if (!db.prepare('PRAGMA table_info(posts)').all().some(c => c.name === 'music_credit')) db.exec("ALTER TABLE posts ADD COLUMN music_credit TEXT DEFAULT ''");
if (!db.prepare('PRAGMA table_info(stories)').all().some(c => c.name === 'music_credit')) db.exec("ALTER TABLE stories ADD COLUMN music_credit TEXT DEFAULT ''");
// Spotify link card (2027-01-02): gaana Spotify te chalega, app vich nahi — sirf link card lagda hai
for (const t of ['posts','stories']) for (const c of ['spotify_url','spotify_name','spotify_thumb'])
  if (!db.prepare(`PRAGMA table_info(${t})`).all().some(x => x.name === c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} TEXT DEFAULT ''`);
if (!db.prepare('PRAGMA table_info(comments)').all().some(c => c.name === 'parent_id')) db.exec("ALTER TABLE comments ADD COLUMN parent_id INTEGER");
if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'last_seen')) db.exec("ALTER TABLE users ADD COLUMN last_seen INTEGER");
if (!db.prepare('PRAGMA table_info(messages)').all().some(c => c.name === 'post_id')) db.exec("ALTER TABLE messages ADD COLUMN post_id INTEGER");
if (!db.prepare('PRAGMA table_info(posts)').all().some(c => c.name === 'views')) db.exec("ALTER TABLE posts ADD COLUMN views INTEGER DEFAULT 0");
if (!db.prepare('PRAGMA table_info(posts)').all().some(c => c.name === 'pinned')) db.exec("ALTER TABLE posts ADD COLUMN pinned INTEGER DEFAULT 0");
if (!db.prepare('PRAGMA table_info(messages)').all().some(c => c.name === 'story_id')) db.exec("ALTER TABLE messages ADD COLUMN story_id INTEGER");
if (!db.prepare('PRAGMA table_info(messages)').all().some(c => c.name === 'seen')) { db.exec("ALTER TABLE messages ADD COLUMN seen INTEGER DEFAULT 0"); db.exec("UPDATE messages SET seen=1"); }
// Instagram-style settings (2027-01-02): per-user prefs JSON + blocks/close friends/collections/archive/deactivate
if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'settings')) db.exec("ALTER TABLE users ADD COLUMN settings TEXT DEFAULT '{}'");
if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'deactivated')) db.exec("ALTER TABLE users ADD COLUMN deactivated INTEGER DEFAULT 0");
if (!db.prepare('PRAGMA table_info(posts)').all().some(c => c.name === 'archived')) db.exec("ALTER TABLE posts ADD COLUMN archived INTEGER DEFAULT 0");
if (!db.prepare('PRAGMA table_info(stories)').all().some(c => c.name === 'close_only')) db.exec("ALTER TABLE stories ADD COLUMN close_only INTEGER DEFAULT 0");
db.exec(`CREATE TABLE IF NOT EXISTS blocks(blocker INTEGER, blocked INTEGER, PRIMARY KEY(blocker,blocked));
CREATE TABLE IF NOT EXISTS close_friends(user_id INTEGER, friend_id INTEGER, PRIMARY KEY(user_id,friend_id));
CREATE TABLE IF NOT EXISTS collections(id INTEGER PRIMARY KEY, user_id INTEGER, name TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS collection_posts(collection_id INTEGER, post_id INTEGER, PRIMARY KEY(collection_id,post_id));`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created DESC,id DESC);
CREATE INDEX IF NOT EXISTS idx_posts_user ON posts(user_id,created DESC);
CREATE INDEX IF NOT EXISTS idx_posts_kind ON posts(kind,created DESC);
CREATE INDEX IF NOT EXISTS idx_stories_created ON stories(created DESC);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id,created);
CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following);
CREATE INDEX IF NOT EXISTS idx_messages_to ON messages(to_id,seen,created DESC);
CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(from_id,to_id,created DESC);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id,seen,created DESC);`);
const NOTIF_TYPES = ['like','comment','follow','message','mention','live','story'];
const defaultSettings = () => ({ notif: Object.fromEntries(NOTIF_TYPES.map(k => [k, true])), activity_status: true, story_replies: 'everyone', comments: 'everyone', theme: 'dark' });
function userSettings(u) { const d = defaultSettings(); let raw = {};
  try { raw = JSON.parse((u && u.settings) || '{}') || {} } catch {}
  if (raw.notif) for (const k of NOTIF_TYPES) if (typeof raw.notif[k] === 'boolean') d.notif[k] = raw.notif[k];
  if (typeof raw.activity_status === 'boolean') d.activity_status = raw.activity_status;
  if (['everyone','followers','off'].includes(raw.story_replies)) d.story_replies = raw.story_replies;
  if (['everyone','followers','off'].includes(raw.comments)) d.comments = raw.comments;
  if (['dark','light'].includes(raw.theme)) d.theme = raw.theme;
  return d; }
const isBlockedPair = (a, b) => !!(a && b && a !== b && db.prepare('SELECT 1 FROM blocks WHERE (blocker=? AND blocked=?) OR (blocker=? AND blocked=?)').get(a, b, b, a));
const followsUser = (a, b) => !!(a && b && db.prepare('SELECT 1 FROM follows WHERE follower=? AND following=?').get(a, b));
function audienceOk(viewer, owner, mode) { if (!viewer) return mode === 'everyone'; if (viewer.id === owner.id) return true;
  if (mode === 'off') return false; if (mode === 'followers') return followsUser(viewer.id, owner.id); return true; }
const COUNTRIES = ['India', 'Hong Kong', 'Canada', 'China', 'United Kingdom', 'United States', 'Australia', 'Pakistan', 'Other'];
// No country default: only a country the user actually chose is stored; missing/invalid stays empty (hidden in UI).
const cleanCountry = v => COUNTRIES.includes(String(v || '').trim()) ? String(v).trim() : '';
const now = () => Date.now();
const hash = p => { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + crypto.scryptSync(p, s, 64).toString('hex'); };
const verify = (p, h) => { if (!h) return false; const [s, x] = h.split(':'); return crypto.timingSafeEqual(Buffer.from(x, 'hex'), crypto.scryptSync(p, s, 64)); };
const token = u => { const b = Buffer.from(JSON.stringify({ id: u.id, exp: now() + 30 * 864e5 })).toString('base64url'); return b + '.' + crypto.createHmac('sha256', SECRET).update(b).digest('base64url'); };
const authUser = req => { try { const t = (req.headers.authorization || '').replace('Bearer ', ''); const [b, sig] = t.split('.'); if (crypto.createHmac('sha256', SECRET).update(b).digest('base64url') !== sig) return null; const p = JSON.parse(Buffer.from(b, 'base64url')); if (p.exp < now()) return null; return db.prepare('SELECT * FROM users WHERE id=?').get(p.id) || null; } catch { return null; } };
// Online presence: seen within 2 minutes = online (green dot). Writes throttled to 30s per user.
const ONLINE_MS = 2 * 60e3;
const isOnline = u => !!(u && u.last_seen && now() - u.last_seen <= ONLINE_MS && userSettings(u).activity_status);
function touchSeen(u) { if (!u) return; const t = now();
  if (!u.last_seen || t - u.last_seen >= 30e3) { db.prepare('UPDATE users SET last_seen=? WHERE id=?').run(t, u.id); u.last_seen = t; } }
// --- Live (in-memory: ik server instance layi; host frame/heartbeat 20s na aave ta live aape band) ---
// Video: WebRTC mesh (host har viewer nu sidha stream, STUN only) + frame fallback server to.
const lives = new Map();
const LIVE_TTL_MS = 20e3;
function liveActive(l) { if (!l || l.ended) return false;
  if (now() - l.updated > LIVE_TTL_MS) { l.ended = true; l.endedAt = now(); return false; } return true; }
function pruneLives() { for (const [id, l] of lives) { liveActive(l); if (l.ended && now() - (l.endedAt || 0) > 120e3) lives.delete(id); } }
function liveOfUser(userId) { pruneLives(); for (const l of lives.values()) if (l.hostId === userId && liveActive(l)) return l; return null; }
function liveViewerCount(l) { const t = now(); let n = 0;
  for (const [k, ts] of l.viewers) { if (t - ts > 12e3) l.viewers.delete(k); else if (k !== 'u:' + l.hostId) n++; } return n; }
function liveRow(l, viewer) { const host = db.prepare('SELECT * FROM users WHERE id=?').get(l.hostId);
  return { id: l.id, title: l.title, started: l.started, ended: !liveActive(l), viewers: liveViewerCount(l),
    hearts: l.hearts, frame_seq: l.frameSeq, host: host ? { id: host.id, username: host.username, name: host.name, avatar: host.avatar, is_online: isOnline(host) } : null,
    comments: l.comments.slice(-50) }; }
function visibleLives(viewer) { pruneLives(); return [...lives.values()].filter(l => liveActive(l))
  .filter(l => { const h = db.prepare('SELECT * FROM users WHERE id=?').get(l.hostId); return h && canSee(viewer, h); })
  .sort((a, b) => b.started - a.started).map(l => liveRow(l, viewer)); }
const pub = u => u && ({ id: u.id, username: u.username, name: u.name, avatar: u.avatar, bio: u.bio, country: u.country, lang: u.lang, privacy: u.privacy, is_owner: !!u.is_owner, is_live: !!liveOfUser(u.id), live_id: (liveOfUser(u.id) || {}).id || null,
  is_online: isOnline(u), last_seen: userSettings(u).activity_status ? (u.last_seen || null) : null, deactivated: !!u.deactivated,
  posts: db.prepare('SELECT COUNT(*) c FROM posts WHERE user_id=? AND COALESCE(archived,0)=0').get(u.id).c,
  total_views: db.prepare('SELECT COALESCE(SUM(views),0) c FROM posts WHERE user_id=?').get(u.id).c,
  followers: db.prepare('SELECT COUNT(*) c FROM follows WHERE following=?').get(u.id).c,
  following: db.prepare('SELECT COUNT(*) c FROM follows WHERE follower=?').get(u.id).c });
const mePub = u => ({ ...pub(u), settings: userSettings(u) });
// Notification prefs per type: off type = no notification row (message itself still delivered).
const NOTIF_GROUP = { like:'like', story_like:'like', comment:'comment', reply:'comment', follow:'follow', follow_request:'follow', follow_approved:'follow', message:'message', share:'message', message_reaction:'message', mention:'mention', live:'live', story_reply:'story' };
const notify = (uid, actor, type, ref, text) => { if (uid === actor) return;
  const to = db.prepare('SELECT settings FROM users WHERE id=?').get(uid);
  if (to && userSettings(to).notif[NOTIF_GROUP[type] || 'like'] === false) return;
  db.prepare('INSERT INTO notifications(user_id,actor_id,type,ref_id,text,created) VALUES(?,?,?,?,?,?)').run(uid, actor, type, ref || null, text, now()); };
const mentionsIn = text => [...new Set([...String(text||'').matchAll(/@([a-z0-9._]{3,30})/gi)].map(m=>m[1].toLowerCase()))];
function notifyMentions(text, actor, ref, where) { for (const name of mentionsIn(text)) { const u=db.prepare('SELECT id FROM users WHERE username=?').get(name); if(u) notify(u.id, actor.id, 'mention', ref, actor.username+' mentioned you in '+where); } }
const hashtagsIn = text => [...new Set([...String(text||'').matchAll(/#([\p{L}\p{N}_]{1,50})/gu)].map(m=>m[1].toLowerCase()))];
const _trendCache = new Map();
function trendingHashtags(viewer, limit=12) { const ck = (viewer ? viewer.id : 0) + ':' + limit; const hit = _trendCache.get(ck); if (hit && now() - hit.at < 60e3) return hit.v; const v = trendingHashtagsRaw(viewer, limit); _trendCache.set(ck, { at: now(), v }); return v; }
function trendingHashtagsRaw(viewer, limit=12) { const counts=new Map();
 for(const post of db.prepare('SELECT caption,user_id FROM posts WHERE COALESCE(archived,0)=0 ORDER BY created DESC LIMIT 500').all()){ const o=db.prepare('SELECT * FROM users WHERE id=?').get(post.user_id); if(!o||!canSee(viewer,o))continue;
  for(const tag of hashtagsIn(post.caption)) counts.set(tag,(counts.get(tag)||0)+1); }
 return [...counts].map(([tag,count])=>({tag,count})).sort((a,b)=>b.count-a.count).slice(0,limit); }
const _sugCache = new Map();
function suggestedUsers(viewer, limit=12) { const ck = (viewer ? viewer.id : 0) + ':' + limit; const hit = _sugCache.get(ck); if (hit && now() - hit.at < 60e3) return hit.v; const v = suggestedUsersRaw(viewer, limit); _sugCache.set(ck, { at: now(), v }); return v; }
function suggestedUsersRaw(viewer, limit=12) { const rows=db.prepare('SELECT * FROM users WHERE id<>? AND COALESCE(deactivated,0)=0').all(viewer?viewer.id:-1).filter(u=>!viewer||!isBlockedPair(viewer.id,u.id));
 return rows.filter(u=>!viewer||!db.prepare('SELECT 1 FROM follows WHERE follower=? AND following=?').get(viewer.id,u.id))
  .map(u=>{ const mutual=viewer?db.prepare('SELECT COUNT(*) c FROM follows a JOIN follows b ON a.following=b.following WHERE a.follower=? AND b.follower=?').get(viewer.id,u.id).c:0;
   const followers=db.prepare('SELECT COUNT(*) c FROM follows WHERE following=?').get(u.id).c;
   const posts=db.prepare('SELECT COUNT(*) c FROM posts WHERE user_id=?').get(u.id).c;
   return {...pub(u),following:false,requested:viewer?!!db.prepare('SELECT 1 FROM follow_requests WHERE follower=? AND following=?').get(viewer.id,u.id):false,mutual,reason:mutual?mutual+' mutual follow':followers?followers+' followers':'New on Saanjh',score:mutual*10+followers*2+posts}; })
  .sort((a,b)=>b.score-a.score).slice(0,limit).map(({score,...u})=>u); }
const canSee = (viewer, owner) => { if (!owner) return false;
  if (viewer && viewer.id === owner.id) return true;
  if (owner.deactivated) return false;
  if (viewer && isBlockedPair(viewer.id, owner.id)) return false;
  return owner.privacy !== 'private' || (viewer && followsUser(viewer.id, owner.id)); };
function postRow(p, viewer) { const u = db.prepare('SELECT * FROM users WHERE id=?').get(p.user_id); return { ...p, views: p.views || 0, pinned: !!p.pinned, archived: !!p.archived, comments_allowed: u ? audienceOk(viewer, u, userSettings(u).comments) : false, hashtags: hashtagsIn(p.caption), user: pub(u),
  likes: db.prepare('SELECT COUNT(*) c FROM likes WHERE post_id=?').get(p.id).c,
  comments: db.prepare('SELECT COUNT(*) c FROM comments WHERE post_id=?').get(p.id).c,
  liked: viewer ? !!db.prepare('SELECT 1 FROM likes WHERE post_id=? AND user_id=?').get(p.id, viewer.id) : false,
  saved: viewer ? !!db.prepare('SELECT 1 FROM saves WHERE post_id=? AND user_id=?').get(p.id, viewer.id) : false }; }
// Speed: batch version — 20 posts layi ~6 queries, pehla har post te 9+ queries c (N+1)
function pubMany(users) { const ids = [...new Set(users.filter(Boolean).map(u => u.id))]; const out = new Map();
  if (!ids.length) return out;
  const ph = ids.map(() => '?').join(',');
  const cnt = (sql) => { const m = new Map(); for (const r of db.prepare(sql).all(...ids)) m.set(r.k, r.c); return m; };
  const posts = cnt(`SELECT user_id k,COUNT(*) c FROM posts WHERE COALESCE(archived,0)=0 AND user_id IN (${ph}) GROUP BY user_id`);
  const views = cnt(`SELECT user_id k,COALESCE(SUM(views),0) c FROM posts WHERE user_id IN (${ph}) GROUP BY user_id`);
  const fol = cnt(`SELECT following k,COUNT(*) c FROM follows WHERE following IN (${ph}) GROUP BY following`);
  const fing = cnt(`SELECT follower k,COUNT(*) c FROM follows WHERE follower IN (${ph}) GROUP BY follower`);
  for (const u of users) { if (!u || out.has(u.id)) continue; const live = liveOfUser(u.id);
    out.set(u.id, { id: u.id, username: u.username, name: u.name, avatar: u.avatar, bio: u.bio, country: u.country, lang: u.lang, privacy: u.privacy, is_owner: !!u.is_owner,
      is_live: !!live, live_id: live ? live.id : null, is_online: isOnline(u),
      last_seen: userSettings(u).activity_status ? (u.last_seen || null) : null, deactivated: !!u.deactivated,
      posts: posts.get(u.id) || 0, total_views: views.get(u.id) || 0, followers: fol.get(u.id) || 0, following: fing.get(u.id) || 0 }); }
  return out; }
function postRows(rows, viewer) { if (!rows.length) return [];
  const ids = rows.map(r => r.id), ph = ids.map(() => '?').join(',');
  const cnt = (sql) => { const m = new Map(); for (const r of db.prepare(sql).all(...ids)) m.set(r.k, r.c); return m; };
  const likes = cnt(`SELECT post_id k,COUNT(*) c FROM likes WHERE post_id IN (${ph}) GROUP BY post_id`);
  const comments = cnt(`SELECT post_id k,COUNT(*) c FROM comments WHERE post_id IN (${ph}) GROUP BY post_id`);
  const liked = viewer ? new Set(db.prepare(`SELECT post_id FROM likes WHERE user_id=? AND post_id IN (${ph})`).all(viewer.id, ...ids).map(r => r.post_id)) : new Set();
  const saved = viewer ? new Set(db.prepare(`SELECT post_id FROM saves WHERE user_id=? AND post_id IN (${ph})`).all(viewer.id, ...ids).map(r => r.post_id)) : new Set();
  const uids = [...new Set(rows.map(r => r.user_id))];
  const users = new Map(db.prepare(`SELECT * FROM users WHERE id IN (${uids.map(() => '?').join(',')})`).all(...uids).map(u => [u.id, u]));
  const pubs = pubMany([...users.values()]);
  return rows.map(p => { const u = users.get(p.user_id);
    return { ...p, views: p.views || 0, pinned: !!p.pinned, archived: !!p.archived,
      comments_allowed: u ? audienceOk(viewer, u, userSettings(u).comments) : false, hashtags: hashtagsIn(p.caption),
      user: pubs.get(p.user_id) || null, likes: likes.get(p.id) || 0, comments: comments.get(p.id) || 0,
      liked: liked.has(p.id), saved: saved.has(p.id) }; }); }
// Views: ik viewer (logged user ja guest session) ik post nu 6 ghante vich ik vaar count hunda hai.
const VIEW_DEDUPE_MS = 6 * 3600e3;
function recordView(post, viewer, sessionId, req) {
  let key;
  if (viewer) key = 'u:' + viewer.id;
  else if (/^[A-Za-z0-9_-]{8,64}$/.test(String(sessionId || ''))) key = 'g:' + sessionId;
  else key = 'g:' + crypto.createHash('sha256').update(String(req.socket?.remoteAddress || '') + '|' + String(req.headers['user-agent'] || '')).digest('hex').slice(0, 24);
  const prev = db.prepare('SELECT created FROM post_views WHERE post_id=? AND viewer_key=?').get(post.id, key);
  if (prev && now() - prev.created < VIEW_DEDUPE_MS) return { views: post.views || 0, counted: false };
  db.prepare('INSERT INTO post_views(post_id,viewer_key,created) VALUES(?,?,?) ON CONFLICT(post_id,viewer_key) DO UPDATE SET created=excluded.created').run(post.id, key, now());
  db.prepare('UPDATE posts SET views=COALESCE(views,0)+1 WHERE id=?').run(post.id);
  return { views: (post.views || 0) + 1, counted: true };
}
// Shared post in DM: lightweight card info + preview text for thread/list.
const sharePreview = post => post && post.kind === 'reel' ? '🎥 Reel share kiti' : '📷 Photo share kiti';
function sharedPost(post, viewer) { if (!post) return null;
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(post.user_id);
  if (!u || !canSee(viewer, u)) return null;
  return { id: post.id, kind: post.kind, media: post.media, caption: post.caption || '', views: post.views || 0,
    user: { username: u.username, name: u.name, avatar: u.avatar, is_online: isOnline(u) } }; }
function messageRow(m, viewer) { const post = m.post_id ? db.prepare('SELECT * FROM posts WHERE id=?').get(m.post_id) : null;
  const story = m.story_id ? db.prepare('SELECT s.*,u.username,u.avatar,u.privacy FROM stories s JOIN users u ON u.id=s.user_id WHERE s.id=?').get(m.story_id) : null;
  const reactions = db.prepare('SELECT emoji,COUNT(*) count,MAX(user_id=?) mine FROM message_reactions WHERE message_id=? GROUP BY emoji').all(viewer?viewer.id:-1,m.id).map(r=>({emoji:r.emoji,count:r.count,mine:!!r.mine}));
  return { ...m, post_id: m.post_id || null, story_id: m.story_id || null, post: sharedPost(post, viewer), reactions,
    story: story && canSee(viewer,{id:story.user_id,privacy:story.privacy}) ? {id:story.id,media:story.media,user:{username:story.username,avatar:story.avatar}} : null,
    preview: m.story_id ? '💬 Story reply' : m.post_id ? (post ? sharePreview(post) : '🔒 Private post') : null }; }
// Threaded comments: roots with replies nested (reply-to-reply flattens under its root, IG-style).
// Old flat comments (parent_id NULL) stay roots, so existing threads keep showing.
function threadedComments(postId) {
  const rows = db.prepare('SELECT c.*,u.username,u.avatar,u.last_seen,u.settings FROM comments c JOIN users u ON u.id=c.user_id WHERE c.post_id=? ORDER BY c.created,c.id').all(postId).map(c => { const { settings, ...rest } = c; return { ...rest, is_online: isOnline(c) }; });
  const byId = new Map(rows.map(c => [c.id, { ...c, parent_id: c.parent_id || null, replies: [] }]));
  const roots = [];
  for (const c of byId.values()) {
    const parent = c.parent_id ? byId.get(c.parent_id) : null;
    if (!parent) { roots.push(c); continue; }
    c.reply_to_username = parent.username;
    let root = parent, guard = 0;
    while (root.parent_id && byId.get(root.parent_id) && guard++ < 100) root = byId.get(root.parent_id);
    c.root_id = root.id; if (root === c) roots.push(c); else root.replies.push(c);
  }
  for (const r of roots) { r.root_id = r.id; r.reply_count = r.replies.length; }
  return { comments: roots, total: rows.length };
}
// seed owner + reels (idempotent)
if (!db.prepare("SELECT id FROM users WHERE username='gurpartapsinghhk'").get())
  db.prepare("INSERT INTO users(username,name,bio,country,lang,is_owner,created) VALUES('gurpartapsinghhk','Gurpartap Singh HK','Hong Kong 🇭🇰 | Punjab ❤️ Reels • Food • Daily Life','Hong Kong','pa',1,?)").run(now());
const owner = db.prepare("SELECT * FROM users WHERE username='gurpartapsinghhk'").get();
const seeds = [['seed-gurdwara-s.mp4','香港錫克廟 🙏 Hong Kong vich Gurdwara Waheguru ji #HongKong #香港'],['seed-tokwawan-s.mp4','土瓜灣夜晚 🇭🇰 To Kwa Wan night #香港 #HongKong'],['seed-dog1-s.mp4','Eh dog ta hero ban gaya 😂 Tuhanu kive lagga? #Comedy'],['seed-dog2-s.mp4','Badmash dog Part 2 😂 Follow for Part 3 🙏 #Comedy'],['seed-monkey-s.mp4','Baby monkey stole the banana 😂 Follow for more 🙏 #Comedy'],['seed-bhoot-s.mp4','The haunted bike scared everyone 😱 Follow for more 🙏 #Comedy #Action'],['seed-scooter-s.mp4','Scooter wali comedy 😂 Follow for more 🙏 #Comedy #Action'],['seed-boss-s.mp4','Boss entry 😎 Kehra look best hai? #Action #Punjabi #HongKong'],['seed-mafia-s.mp4','Boss entry 🔥 Follow for more 🙏 #Action #Punjabi #HongKong'],['seed-neon-s.mp4','Hong Kong di neon raat 🌃 Tuhanu kive lagdi hai? #HongKong #Punjabi'],['seed-gedi-s.mp4','Hong Kong di raat 🌃 Pind yaad aunda hai ❤️ #Punjabi #HongKong'],['seed-celestial-s.mp4','何文田半山壹號 ✨ Celestial Heights, Ho Man Tin, Hong Kong 😍 Follow for more 🙏 #Saanjh #HongKong #香港 #HoManTin']];
for (const [f, cap] of seeds) { const old = '/uploads/' + f.replace('-s.mp4', '.mp4'); if (db.prepare('SELECT id FROM posts WHERE media=?').get(old)) db.prepare('UPDATE posts SET media=? WHERE media=?').run('/uploads/' + f, old);
  else if (fs.existsSync(path.join(UP, f)) && !db.prepare('SELECT id FROM posts WHERE media=?').get('/uploads/' + f))
  db.prepare("INSERT INTO posts(user_id,kind,media,caption,created) VALUES(?,'reel',?,?,?)").run(owner.id, '/uploads/' + f, cap, now()); }

function send(res, code, obj) { const b = JSON.stringify(obj);
  const head = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type,Authorization', 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS' };
  if (b.length > 1024 && res._req && /gzip/.test(res._req.headers['accept-encoding'] || '')) {
    const gz = zlib.gzipSync(b, { level: 6 });
    res.writeHead(code, { ...head, 'Content-Encoding': 'gzip', 'Content-Length': gz.length, Vary: 'Accept-Encoding' }); return res.end(gz); }
  res.writeHead(code, { ...head, 'Content-Length': Buffer.byteLength(b) }); res.end(b); }
function body(req) { return new Promise((ok, no) => { let d = []; let n = 0; req.on('data', c => { n += c.length; if (n > 60e6) { no(new Error('too large')); req.destroy(); } d.push(c); }); req.on('end', () => ok(Buffer.concat(d))); req.on('error', no); }); }
async function json(req) { const b = await body(req); return b.length ? JSON.parse(b) : {}; }
// minimal multipart parser: returns {fields, file:{filename,data,mime}}
async function multipart(req) { const buf = await body(req); const ct = req.headers['content-type'] || ''; const m = ct.match(/boundary=(.+)$/); if (!m) throw new Error('no boundary');
  const boundary = Buffer.from('--' + m[1]); const fields = {}; const files = {}; let file = null; let i = buf.indexOf(boundary);
  while (i >= 0) { let j = buf.indexOf(boundary, i + boundary.length); if (j < 0) break; let part = buf.subarray(i + boundary.length + 2, j - 2); const sep = part.indexOf('\r\n\r\n');
    if (sep > 0) { const head = part.subarray(0, sep).toString(); const data = part.subarray(sep + 4);
      const name = (head.match(/name="([^"]+)"/) || [])[1]; const fn = (head.match(/filename="([^"]*)"/) || [])[1];
      if (fn) { const f = { filename: fn, data, mime: ((head.match(/Content-Type:\s*(.+)/i) || [])[1] || '').trim() }; if (name) files[name] = f; if (!file || name === 'file') file = f; } else if (name) fields[name] = data.toString(); }
    i = j; }
  return { fields, file, files }; }
function saveFile(file) { const ext = (path.extname(file.filename || '') || (file.mime.includes('video') ? '.mp4' : '.jpg')).toLowerCase().replace(/[^.a-z0-9]/g, '');
  if (!['.jpg','.jpeg','.png','.webp','.gif','.mp4','.mov','.webm'].includes(ext)) throw new Error('file type not allowed');
  const name = crypto.randomBytes(10).toString('hex') + ext; fs.writeFileSync(path.join(UP, name), file.data); return '/uploads/' + name; }
const AUDIO_EXTS = ['.mp3','.m4a','.ogg','.wav'];
const cleanSongName = n => String(n || '').split(/[\\/]/).pop().replace(/\.(mp3|m4a|ogg|wav)$/i, '').replace(/[_-]+/g, ' ').replace(/[\u0000-\u001f<>"]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Apna song';
function checkAudio(file) { const ext = path.extname(file.filename || '').toLowerCase();
  if (!AUDIO_EXTS.includes(ext)) throw new Error('Song type mp3/m4a/ogg/wav hona chahida hai');
  if (file.mime && !/^(audio\/|application\/octet-stream)/i.test(file.mime)) throw new Error('Song file audio honi chahidi hai');
  if (!file.data || !file.data.length) throw new Error('Song file khaali hai');
  if (file.data.length > 15e6) throw new Error('Song 15MB to vadda hai'); }
function saveAudio(file) { checkAudio(file); const ext = path.extname(file.filename).toLowerCase();
  const name = 'song-' + crypto.randomBytes(10).toString('hex') + ext; fs.writeFileSync(path.join(UP, name), file.data); return '/uploads/' + name; }
// --- Online vocal songs (legal, streamed from source, credit shown) ---
// ccMixter: no key, CC BY tracks only (commercial OK with credit). Jamendo: needs JAMENDO_CLIENT_ID.
const songCache = new Map();
async function fetchJson(url, ms = 9000) { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { signal: c.signal, headers: { 'User-Agent': 'SaanjhApp/1.0' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); } }
const durSec = s => { const m = String(s || '').match(/^(?:(\d+):)?(\d{1,2})$/); return m ? (+(m[1] || 0)) * 60 + (+m[2]) : 0; };
async function ccMixterSongs(q) {
  const params = new URLSearchParams({ f: 'json', limit: '30', sort: 'rank', lic: 'by', tags: 'vocals' });
  if (q) params.set('search', q);
  const d = await fetchJson('https://ccmixter.org/api/query?' + params);
  const out = [];
  for (const x of Array.isArray(d) ? d : []) {
    const tags = String(x.upload_tags || '') + ',' + String(x.upload_extra?.usertags || '');
    if (/instrumental|acappella|acapella|sample|stem/.test(tags) || x.upload_extra?.nsfw) continue;
    if (!/\/by\//.test(x.license_url || '')) continue; // CC BY only, no NC/ND/SA
    const f = (x.files || []).find(y => /\.mp3$/i.test(y.download_url || ''));
    if (!f) continue;
    const dur = durSec(f.file_format_info?.ps); if (dur && (dur < 25 || dur > 660)) continue;
    const title = String(x.upload_name || 'Song').replace(/_/g, ' ').slice(0, 80);
    const artist = String(x.user_real_name || x.user_name || 'ccMixter artist').slice(0, 60);
    out.push({ id: 'ccmixter-' + x.upload_id, source: 'ccMixter', title, artist, stream: f.download_url,
      credit: '"' + title + '" by ' + artist + ' — ccMixter (CC BY) ' + (x.file_page_url || ''),
      license: x.license_name || 'CC BY', page: x.file_page_url || '', duration: dur || null });
  }
  return out;
}
async function jamendoSongs(q) {
  const key = process.env.JAMENDO_CLIENT_ID; if (!key) return [];
  const params = new URLSearchParams({ client_id: key, format: 'json', limit: '25', order: 'popularity_total',
    search: q || 'punjabi', audioformat: 'mp32', include: 'licenses', groupby: 'artist_id' });
  const d = await fetchJson('https://api.jamendo.com/v3.0/tracks/?' + params);
  const out = [];
  for (const x of d.results || []) {
    const lic = String(x.license_ccurl || '');
    if (/by-nc|by-nd/.test(lic) || !x.audio) continue; // keep commercial-safe CC only
    const title = String(x.name || 'Song').slice(0, 80), artist = String(x.artist_name || 'Jamendo artist').slice(0, 60);
    out.push({ id: 'jamendo-' + x.id, source: 'Jamendo', title, artist, stream: x.audio,
      credit: '"' + title + '" by ' + artist + ' — Jamendo ' + (x.shareurl || ''),
      license: lic || 'CC', page: x.shareurl || '', duration: x.duration || null });
  }
  return out;
}
const SONG_EXPAND={punjabi:['party','dance','pop'],bhangra:['party','dance'],hindi:['love','romantic','pop'],bollywood:['love','party','pop'],india:['love','pop'],trending:[''],popular:[''],wedding:['love','party'],birthday:['party','happy'],attitude:['rap','hip hop'],romantic:['love','romantic'],dance:['dance'],party:['party','dance'],love:['love','romantic'],sad:['sad'],pop:['pop']};
async function onlineSongs(q) {
  const key=q.toLowerCase(); const hit=songCache.get(key);
  if(hit&&Date.now()-hit.at<10*60e3)return hit.songs;
  const terms=SONG_EXPAND[key]||[q];
  const jobs=[jamendoSongs(q),...terms.map(t=>ccMixterSongs(t))];
  const settled=await Promise.allSettled(jobs);
  const seen=new Set(),songs=[];
  for(const r of settled)if(r.status==='fulfilled')for(const x of r.value)if(!seen.has(x.stream)){seen.add(x.stream);songs.push(x)}
  // reel-friendly first: 30s-5min, then rest
  songs.sort((a,b)=>((a.duration&&a.duration>=30&&a.duration<=330)?0:1)-((b.duration&&b.duration>=30&&b.duration<=330)?0:1));
  let top=songs.slice(0,30);
  if(!top.length&&key){const fb=await Promise.allSettled([ccMixterSongs('pop'),ccMixterSongs('love')]);
    for(const r of fb)if(r.status==='fulfilled')for(const x of r.value)if(!seen.has(x.stream)){seen.add(x.stream);top.push({...x,fallback:true})}
    top=top.slice(0,30)}
  if(top.length)songCache.set(key,{at:Date.now(),songs:top});
  return top;
}
const ONLINE_HOSTS = /(^|\.)(ccmixter\.org|jamendo\.com|soundfreely\.com)$/i;
function validOnlineMusic(u) { try { const x = new URL(String(u || ''));
  return x.protocol === 'https:' && ONLINE_HOSTS.test(x.hostname) && /\.(mp3|m4a|ogg|wav)(\?|$)/i.test(x.pathname + x.search) && String(u).length < 600 ? x.href : ''; } catch { return ''; } }
const cleanMusicName = n => String(n || '').replace(/[\u0000-\u001f<>"]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
// Spotify link: share text vichon link kadh ke normalize karo (track/album/playlist/artist/episode/show)
function validSpotify(u) { const m = String(u || '').match(/(?:open\.spotify\.com\/(?:intl-[a-z]{2}\/)?|spotify:)(track|album|playlist|artist|episode|show)[\/:]([A-Za-z0-9]{10,30})/i);
  return m ? 'https://open.spotify.com/' + m[1].toLowerCase() + '/' + m[2] : ''; }
const spotifyCache = new Map();
async function spotifyMeta(url) { const hit = spotifyCache.get(url); if (hit) return hit;
  let meta = { name: 'Spotify song', thumb: '' };
  try { const d = await fetchJson('https://open.spotify.com/oembed?url=' + encodeURIComponent(url), 4000);
    if (d && d.title) meta.name = cleanMusicName(d.title) || meta.name;
    try { const t = new URL(d.thumbnail_url || ''); if (t.protocol === 'https:' && /(^|\.)(scdn\.co|spotifycdn\.com)$/i.test(t.hostname)) meta.thumb = t.href; } catch {}
  } catch {}
  spotifyCache.set(url, meta); return meta; }
const MIME = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.jpg':'image/jpeg', '.mp4':'video/mp4', '.webm':'video/webm', '.json':'application/json', '.svg':'image/svg+xml', '.mp3':'audio/mpeg', '.m4a':'audio/mp4', '.ogg':'audio/ogg', '.wav':'audio/wav', '.jpeg':'image/jpeg', '.webp':'image/webp', '.gif':'image/gif', '.mov':'video/quicktime', '.webmanifest':'application/manifest+json' };
const _gzCache = new Map(); // file -> {mtime, buf} gzip kiti static file (index.html 152KB -> ~35KB)
function serveFile(res, file) { if (!fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
  const st = fs.statSync(file), ext = path.extname(file).toLowerCase();
  const etag = '"' + st.size + '-' + Math.floor(st.mtimeMs) + '"';
  const revalidate = ['.html', '.webmanifest'].includes(ext) || path.basename(file) === 'sw.js';
  const cache = path.basename(file) === 'sw.js' ? 'no-store' : revalidate ? 'no-cache' : 'public, max-age=604800, immutable';
  if (res._req && res._req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag, 'Cache-Control': cache }); return res.end(); }
  const type = MIME[ext] || 'application/octet-stream';
  const gzippable = ['.html', '.js', '.css', '.json', '.svg', '.webmanifest'].includes(ext);
  if (gzippable && res._req && /gzip/.test(res._req.headers['accept-encoding'] || '')) {
    let hit = _gzCache.get(file);
    if (!hit || hit.mtime !== st.mtimeMs) { hit = { mtime: st.mtimeMs, buf: zlib.gzipSync(fs.readFileSync(file), { level: 9 }) }; _gzCache.set(file, hit); }
    res.writeHead(200, { 'Content-Type': type, 'Content-Encoding': 'gzip', 'Content-Length': hit.buf.length, ETag: etag, 'Cache-Control': cache, Vary: 'Accept-Encoding' });
    return res.end(hit.buf); }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', ETag: etag, 'Cache-Control': cache });
  fs.createReadStream(file).pipe(res); }

// Speed: cursor pagination — feed/reels 20-20 karke, sara 100 ikko vaari nahi
function pagePosts(me, url, kind) { const limit = Math.min(50, Math.max(1, +url.searchParams.get('limit') || 20));
  const cur = (url.searchParams.get('before') || '').split(':').map(Number);
  const hasCur = cur.length === 2 && cur.every(Number.isFinite);
  const where = ['COALESCE(archived,0)=0']; const args = [];
  if (kind) { where.push('kind=?'); args.push(kind); }
  if (hasCur) { where.push('(created<? OR (created=? AND id<?))'); args.push(cur[0], cur[0], cur[1]); }
  const raw = db.prepare(`SELECT * FROM posts WHERE ${where.join(' AND ')} ORDER BY created DESC,id DESC LIMIT ?`).all(...args, limit * 4);
  const owners = new Map(); const ownerOf = id => { if (!owners.has(id)) owners.set(id, db.prepare('SELECT * FROM users WHERE id=?').get(id)); return owners.get(id); };
  const visible = raw.filter(r => canSee(me, ownerOf(r.user_id)));
  const page = visible.slice(0, limit);
  let next = null;
  if (visible.length > limit) { const l = page[page.length - 1]; next = l.created + ':' + l.id; }
  else if (raw.length === limit * 4) { const l = raw[raw.length - 1]; next = l.created + ':' + l.id; }
  return { posts: postRows(page, me), next_cursor: next, first: !hasCur }; }
const server = http.createServer(async (req, res) => { res._req = req;
  const url = new URL(req.url, 'http://x'); const p = url.pathname; const me = authUser(req);
  if (me && p.startsWith('/api/')) touchSeen(me);
  if (req.method === 'OPTIONS') return send(res, 200, {});
  try {
    if (p === '/' || p === '/index.html') return serveFile(res, path.join(PUB, 'index.html'));
    if (p === '/logo.png') return serveFile(res, path.join(PUB, 'logo.png'));
    if (['/manifest.webmanifest','/sw.js','/icon-192.png','/icon-512.png'].includes(p)) return serveFile(res, path.join(PUB, path.basename(p)));
    if (p.startsWith('/music/')) { const name = path.basename(p); if (!MUSIC.includes(name.replace('.mp3',''))) { res.writeHead(404); return res.end('not found'); } return serveFile(res, path.join(PUB, 'music', name)); }
    if (p.startsWith('/uploads/')) { const f = path.join(UP, path.basename(p)); // range support for video
      if (req.headers.range && fs.existsSync(f)) { const st = fs.statSync(f); const [a, b] = req.headers.range.replace('bytes=', '').split('-'); const start = +a || 0, end = b ? +b : st.size - 1;
        res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'public, max-age=604800, immutable' });
        return fs.createReadStream(f, { start, end }).pipe(res); }
      return serveFile(res, f); }
    if (p === '/api/song-stream' && req.method === 'GET') { const target = validOnlineMusic(url.searchParams.get('u') || '');
      if (!target) return send(res, 400, { error: 'song url not allowed' });
      // ccMixter blocks hotlinking (403 without its own referer); proxy-stream, do not store
      const upstream = await fetch(target, { headers: { 'User-Agent': 'SaanjhApp/1.0', Referer: 'https://ccmixter.org/', ...(req.headers.range ? { Range: req.headers.range } : {}) } });
      if (!upstream.ok && upstream.status !== 206) return send(res, 502, { error: 'song stream failed' });
      const headers = { 'Content-Type': upstream.headers.get('content-type') || 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=86400' };
      for (const h of ['content-length', 'content-range']) if (upstream.headers.get(h)) headers[h] = upstream.headers.get(h);
      res.writeHead(upstream.status, headers);
      const reader = upstream.body.getReader();
      while (true) { const { done, value } = await reader.read(); if (done) break; res.write(Buffer.from(value)); }
      return res.end(); }
    if (p === '/api/health') return send(res, 200, { ok: true, app: 'Saanjh', users: db.prepare('SELECT COUNT(*) c FROM users').get().c, posts: db.prepare('SELECT COUNT(*) c FROM posts').get().c });
    if (p === '/api/presence' && (req.method === 'POST' || req.method === 'GET')) { // heartbeat (logged in) + status check (guest-safe)
      let usernames = [];
      if (req.method === 'POST') { try { usernames = (await json(req)).usernames || []; } catch {} }
      else usernames = (url.searchParams.get('usernames') || '').split(',').filter(Boolean);
      const users = {};
      for (const name of [...new Set(usernames.map(x => String(x).toLowerCase()).filter(x => /^[\w.]{1,30}$/.test(x)))].slice(0, 100)) {
        const u = db.prepare('SELECT username,last_seen,settings,deactivated FROM users WHERE username=?').get(name);
        if (u && !u.deactivated) users[u.username] = { is_online: isOnline(u), last_seen: userSettings(u).activity_status ? (u.last_seen || null) : null }; }
      return send(res, 200, { ok: true, is_online: me ? isOnline(me) : false, last_seen: me && userSettings(me).activity_status ? (me.last_seen || null) : null, users }); }
    if (p === '/api/signup' && req.method === 'POST') { const { username, name, password, country, lang } = await json(req);
      if (!/^[a-z0-9._]{3,30}$/i.test(username || '') || !password || password.length < 6) return send(res, 400, { error: 'Username 3+ letters, password 6+ characters' });
      if (db.prepare('SELECT id FROM users WHERE username=?').get(username.toLowerCase())) return send(res, 409, { error: 'Username already taken' });
      const r = db.prepare('INSERT INTO users(username,name,pass,country,lang,created,last_seen) VALUES(?,?,?,?,?,?,?)').run(username.toLowerCase(), name || username, hash(password), cleanCountry(country), lang || 'en', now(), now());
      const u = db.prepare('SELECT * FROM users WHERE id=?').get(r.lastInsertRowid); return send(res, 200, { token: token(u), user: mePub(u) }); }
    if (p === '/api/login' && req.method === 'POST') { const { username, password } = await json(req);
      const u = db.prepare('SELECT * FROM users WHERE username=?').get((username || '').toLowerCase());
      if (!u || !verify(password || '', u.pass)) return send(res, 401, { error: u && !u.pass ? 'Owner account: set password with setup code first' : 'Wrong username or password' });
      const reactivated = !!u.deactivated;
      db.prepare('UPDATE users SET last_seen=?,deactivated=0 WHERE id=?').run(now(), u.id); u.last_seen = now(); u.deactivated = 0;
      return send(res, 200, { token: token(u), user: mePub(u), reactivated }); }
    if (p === '/api/owner-setup' && req.method === 'POST') { const { code, password } = await json(req);
      if (!process.env.OWNER_SETUP_CODE || code !== process.env.OWNER_SETUP_CODE) return send(res, 403, { error: 'Setup code wrong or not set on server' });
      if (!password || password.length < 6) return send(res, 400, { error: 'Password 6+ characters' });
      db.prepare("UPDATE users SET pass=?,last_seen=? WHERE username='gurpartapsinghhk'").run(hash(password), now());
      const u = db.prepare("SELECT * FROM users WHERE username='gurpartapsinghhk'").get(); return send(res, 200, { token: token(u), user: mePub(u) }); }
    if (p === '/api/me') { if (!me) return send(res, 401, { error: 'login first' }); return send(res, 200, { user: mePub(me) }); }
    if (p === '/api/feed') { const pg = pagePosts(me, url, null);
      if (!pg.first) return send(res, 200, { posts: pg.posts, next_cursor: pg.next_cursor, stories: [], lives: [] });
      const stories = db.prepare('SELECT s.*,u.username,u.avatar,u.privacy,u.last_seen,u.settings,u.deactivated FROM stories s JOIN users u ON u.id=s.user_id WHERE s.created>? ORDER BY s.created DESC').all(now() - 864e5)
        .filter(s => canSee(me, { id: s.user_id, privacy: s.privacy, deactivated: s.deactivated }))
        .filter(s => !s.close_only || (me && (me.id === s.user_id || db.prepare('SELECT 1 FROM close_friends WHERE user_id=? AND friend_id=?').get(s.user_id, me.id))))
        .map(({ privacy, settings, deactivated, ...s }) => ({ ...s, close_only: !!s.close_only, is_online: isOnline({ ...s, settings }), likes: db.prepare('SELECT COUNT(*) c FROM story_likes WHERE story_id=?').get(s.id).c, liked: me ? !!db.prepare('SELECT 1 FROM story_likes WHERE story_id=? AND user_id=?').get(s.id, me.id) : false, seen: me ? !!db.prepare('SELECT 1 FROM story_views WHERE story_id=? AND user_id=?').get(s.id, me.id) : false }));
      return send(res, 200, { posts: pg.posts, next_cursor: pg.next_cursor, stories, lives: visibleLives(me), suggestions: suggestedUsers(me) }); }
    if (p === '/api/reels') { const pg = pagePosts(me, url, 'reel'); return send(res, 200, { posts: pg.posts, next_cursor: pg.next_cursor }); }
    if (p === '/api/explore') { const q = '%' + (url.searchParams.get('q') || '') + '%';
      const users = db.prepare('SELECT * FROM users WHERE (username LIKE ? OR name LIKE ?) AND COALESCE(deactivated,0)=0 LIMIT 30').all(q, q).filter(u=>!me||u.id===me.id||!isBlockedPair(me.id,u.id)).map(u=>({...pub(u),following:me?!!db.prepare('SELECT 1 FROM follows WHERE follower=? AND following=?').get(me.id,u.id):false,requested:me?!!db.prepare('SELECT 1 FROM follow_requests WHERE follower=? AND following=?').get(me.id,u.id):false}));
      const posts = postRows(db.prepare('SELECT * FROM posts WHERE caption LIKE ? AND COALESCE(archived,0)=0 ORDER BY created DESC LIMIT 30').all(q)
        .filter(r => canSee(me, db.prepare('SELECT * FROM users WHERE id=?').get(r.user_id))), me);
      return send(res, 200, { users, posts, hashtags: trendingHashtags(me), suggestions: suggestedUsers(me) }); }
    let m;
    if (p === '/api/suggestions') return send(res, 200, { users: suggestedUsers(me) });
    if (m = p.match(/^\/api\/hashtags\/(.+)$/)) { const tag=decodeURIComponent(m[1]).replace(/^#/,'').toLowerCase();
      const posts=db.prepare('SELECT * FROM posts WHERE COALESCE(archived,0)=0 ORDER BY created DESC LIMIT 200').all().filter(r=>hashtagsIn(r.caption).includes(tag)&&canSee(me,db.prepare('SELECT * FROM users WHERE id=?').get(r.user_id))); const postsOut=postRows(posts.slice(0,60),me);
      return send(res,200,{tag,count:posts.length,posts:postsOut,hashtags:trendingHashtags(me)}); }
    if (m = p.match(/^\/api\/users\/([\w.]+)$/)) { const u = db.prepare('SELECT * FROM users WHERE username=?').get(m[1].toLowerCase());
      if (!u) return send(res, 404, { error: 'user not found' });
      const visible = canSee(me, u);
      const posts = visible ? postRows(db.prepare('SELECT * FROM posts WHERE user_id=? AND COALESCE(archived,0)=0 ORDER BY COALESCE(pinned,0) DESC, created DESC LIMIT 60').all(u.id), me) : [];
      return send(res, 200, { user: pub(u), posts, private: !visible, blocked_by_me: me ? !!db.prepare('SELECT 1 FROM blocks WHERE blocker=? AND blocked=?').get(me.id, u.id) : false,
        following: me ? !!db.prepare('SELECT 1 FROM follows WHERE follower=? AND following=?').get(me.id, u.id) : false,
        requested: me ? !!db.prepare('SELECT 1 FROM follow_requests WHERE follower=? AND following=?').get(me.id, u.id) : false }); }
    if (m = p.match(/^\/api\/users\/([\w.]+)\/(followers|following)$/)) { const u = db.prepare('SELECT * FROM users WHERE username=?').get(m[1].toLowerCase());
      if (!u) return send(res, 404, { error: 'user not found' });
      if (!canSee(me, u)) return send(res, 403, { error: 'private account' });
      const rows = (m[2] === 'followers' ? db.prepare('SELECT u.* FROM follows f JOIN users u ON u.id=f.follower WHERE f.following=?').all(u.id)
        : db.prepare('SELECT u.* FROM follows f JOIN users u ON u.id=f.following WHERE f.follower=?').all(u.id))
        .filter(x => !x.deactivated && (!me || x.id === me.id || !isBlockedPair(me.id, x.id)));
      return send(res, 200, { users: rows.map(pub) }); }
    if ((m = p.match(/^\/api\/posts\/(\d+)$/)) && req.method === 'GET') { const post = db.prepare('SELECT * FROM posts WHERE id=?').get(+m[1]); if (!post) return send(res, 404, { error: 'post not found' });
      const owner = db.prepare('SELECT * FROM users WHERE id=?').get(post.user_id); if (!canSee(me, owner) || (post.archived && (!me || me.id !== post.user_id))) return send(res, 403, { error: 'private account' });
      return send(res, 200, { post: postRow(post, me) }); }
    if ((m = p.match(/^\/api\/posts\/(\d+)\/view$/)) && req.method === 'POST') { const post = db.prepare('SELECT * FROM posts WHERE id=?').get(+m[1]); if (!post) return send(res, 404, { error: 'post not found' });
      const owner = db.prepare('SELECT * FROM users WHERE id=?').get(post.user_id); if (!owner || !canSee(me, owner) || (post.archived && (!me || me.id !== post.user_id))) return send(res, 403, { error: 'private account' });
      let sessionId = ''; try { sessionId = (await json(req)).session_id || ''; } catch {}
      const r = recordView(post, me, sessionId, req);
      return send(res, 200, { ok: true, id: post.id, views: r.views, counted: r.counted }); }
    if ((m = p.match(/^\/api\/posts\/(\d+)\/comments$/)) && req.method === 'GET') { const post = db.prepare('SELECT * FROM posts WHERE id=?').get(+m[1]); if (!post) return send(res, 404, { error: 'post not found' });
      const owner = db.prepare('SELECT * FROM users WHERE id=?').get(post.user_id);
      if (!owner || !canSee(me, owner) || (post.archived && (!me || me.id !== post.user_id))) return send(res, 403, { error: 'private account' });
      return send(res, 200, { ...threadedComments(post.id), comments_allowed: audienceOk(me, owner, userSettings(owner).comments) }); }
    // --- Live endpoints (guest vekh sakda hai je host public hai; comment/host layi login) ---
    if (p === '/api/live' && req.method === 'GET') return send(res, 200, { lives: visibleLives(me) });
    if (p === '/api/live/start' && req.method === 'POST') { if (!me) return send(res, 401, { error: 'login first' });
      const { title } = await json(req).catch(() => ({}));
      const old = liveOfUser(me.id); if (old) { old.ended = true; old.endedAt = now(); }
      const live = { id: crypto.randomBytes(9).toString('base64url'), hostId: me.id,
        title: String(title || '').replace(/[\u0000-\u001f<>"]/g, '').trim().slice(0, 80),
        started: now(), updated: now(), ended: false, endedAt: 0, frame: null, frameSeq: 0,
        comments: [], commentSeq: 0, hearts: 0, viewers: new Map(), signals: [], signalSeq: 0 };
      lives.set(live.id, live);
      for (const f of db.prepare('SELECT follower FROM follows WHERE following=?').all(me.id))
        notify(f.follower, me.id, 'live', me.id, me.username + ' is live 🔴' + (live.title ? ' ' + live.title : ''));
      return send(res, 200, { live: liveRow(live, me) }); }
    if ((m = p.match(/^\/api\/live\/([A-Za-z0-9_-]+)(?:\/(frame|end|heartbeat|comments|like|signal|signals))?$/))) {
      pruneLives(); const live = lives.get(m[1]); const action = m[2] || '';
      if (!live) return send(res, 404, { error: 'live nahi milya' });
      const host = db.prepare('SELECT * FROM users WHERE id=?').get(live.hostId);
      const isHost = !!(me && me.id === live.hostId);
      if (!isHost && (!host || !canSee(me, host))) return send(res, 403, { error: 'private account' });
      if (!action && req.method === 'GET') {
        const vk = me && !isHost ? 'u:' + me.id : (/^[A-Za-z0-9_-]{4,64}$/.test(url.searchParams.get('viewer') || '') ? 'g:' + url.searchParams.get('viewer') : '');
        if (vk && liveActive(live)) live.viewers.set(vk, now());
        return send(res, 200, { live: liveRow(live, me) }); }
      if (action === 'frame' && req.method === 'GET') {
        if (!liveActive(live)) return send(res, 410, { error: 'live band ho gaya' });
        if (!live.frame) return send(res, 404, { error: 'frame aje nahi aaya' });
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': live.frame.length, 'Cache-Control': 'no-store', 'X-Frame-Seq': String(live.frameSeq), 'Access-Control-Allow-Origin': '*' });
        return res.end(live.frame); }
      if (action === 'frame' && req.method === 'POST') {
        if (!isHost) return send(res, 403, { error: 'sirf host frame bhej sakda hai' });
        if (!liveActive(live)) return send(res, 410, { error: 'live band ho gaya' });
        const { image } = await json(req);
        const mm = String(image || '').match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
        if (!mm || mm[1].length > 400e3) return send(res, 400, { error: 'frame galat ja vadda hai' });
        live.frame = Buffer.from(mm[1], 'base64'); live.frameSeq++; live.updated = now();
        return send(res, 200, { ok: true, frame_seq: live.frameSeq, viewers: liveViewerCount(live) }); }
      if (action === 'heartbeat' && req.method === 'POST') {
        if (!isHost) return send(res, 403, { error: 'sirf host' });
        if (!liveActive(live)) return send(res, 410, { error: 'live band ho gaya' });
        live.updated = now(); return send(res, 200, { ok: true, viewers: liveViewerCount(live), hearts: live.hearts }); }
      if (action === 'end' && req.method === 'POST') {
        if (!isHost) return send(res, 403, { error: 'sirf host live band kar sakda hai' });
        live.ended = true; live.endedAt = now(); live.frame = null;
        return send(res, 200, { ok: true, ended: true, viewers: liveViewerCount(live), hearts: live.hearts }); }
      if (action === 'comments' && req.method === 'POST') {
        if (!me) return send(res, 401, { error: 'login first' });
        if (!liveActive(live)) return send(res, 410, { error: 'live band ho gaya' });
        const { text } = await json(req); const clean = String(text || '').trim().slice(0, 200);
        if (!clean) return send(res, 400, { error: 'comment empty' });
        const c = { id: ++live.commentSeq, username: me.username, avatar: me.avatar, text: clean, created: now() };
        live.comments.push(c); if (live.comments.length > 200) live.comments.splice(0, live.comments.length - 200);
        return send(res, 200, { comment: c, comments: live.comments.slice(-50) }); }
      if (action === 'like' && req.method === 'POST') {
        if (!liveActive(live)) return send(res, 410, { error: 'live band ho gaya' });
        live.hearts++; return send(res, 200, { ok: true, hearts: live.hearts }); }
      if (action === 'signal' && req.method === 'POST') {
        if (!liveActive(live)) return send(res, 410, { error: 'live band ho gaya' });
        const { from, to, type, data } = await json(req);
        const okId = v => v === 'host' || /^[A-Za-z0-9_-]{4,64}$/.test(String(v || ''));
        if (!okId(from) || !okId(to) || from === to || !['offer', 'answer', 'ice', 'bye'].includes(type))
          return send(res, 400, { error: 'signal galat hai' });
        if (from === 'host' && !isHost) return send(res, 403, { error: 'sirf host' });
        if (JSON.stringify(data || {}).length > 20000) return send(res, 400, { error: 'signal vadda hai' });
        if (isHost) live.updated = now();
        const sig = { id: ++live.signalSeq, from, to, type, data: data || {}, created: now() };
        live.signals.push(sig);
        live.signals = live.signals.filter(x => now() - x.created < 90e3).slice(-500);
        return send(res, 200, { ok: true, id: sig.id }); }
      if (action === 'signals' && req.method === 'GET') {
        const who = url.searchParams.get('for') || '';
        if (who === 'host' && !isHost) return send(res, 403, { error: 'sirf host' });
        if (!/^(host|[A-Za-z0-9_-]{4,64})$/.test(who)) return send(res, 400, { error: 'for galat hai' });
        const since = +url.searchParams.get('since') || 0;
        if (isHost && liveActive(live)) live.updated = now();
        return send(res, 200, { signals: live.signals.filter(x => x.to === who && x.id > since), ended: !liveActive(live) }); }
      return send(res, 404, { error: 'not found' }); }
    // auth required below
    if (!me) return send(res, 401, { error: 'login first' });
    if (p === '/api/admin/stats' && req.method === 'GET') { if (!me.is_owner) return send(res, 403, { error: 'owner only' });
      const users = db.prepare('SELECT * FROM users ORDER BY created DESC, id DESC').all().map(u => ({ id: u.id, username: u.username, name: u.name, avatar: u.avatar, country: u.country, lang: u.lang, privacy: u.privacy, is_owner: !!u.is_owner, deactivated: !!u.deactivated, joined: u.created || null, is_online: isOnline(u), last_seen: userSettings(u).activity_status ? (u.last_seen || null) : null,
        posts: db.prepare('SELECT COUNT(*) c FROM posts WHERE user_id=?').get(u.id).c,
        views: db.prepare('SELECT COALESCE(SUM(views),0) c FROM posts WHERE user_id=?').get(u.id).c,
        followers: db.prepare('SELECT COUNT(*) c FROM follows WHERE following=?').get(u.id).c,
        following: db.prepare('SELECT COUNT(*) c FROM follows WHERE follower=?').get(u.id).c }));
      return send(res, 200, { totalUsers: users.length, onlineUsers: users.filter(u => u.is_online).length,
        totalPosts: db.prepare('SELECT COUNT(*) c FROM posts').get().c,
        totalReels: db.prepare("SELECT COUNT(*) c FROM posts WHERE kind='reel'").get().c,
        totalViews: db.prepare('SELECT COALESCE(SUM(views),0) c FROM posts').get().c,
        users }); }
    if ((m = p.match(/^\/api\/stories\/(\d+)\/seen$/)) && req.method === 'POST') { const story = db.prepare('SELECT * FROM stories WHERE id=?').get(+m[1]);
      if (!story) return send(res, 404, { error: 'story not found' });
      const owner = db.prepare('SELECT * FROM users WHERE id=?').get(story.user_id);
      if (!owner || !canSee(me, owner)) return send(res, 403, { error: 'private account' });
      if (story.close_only && me.id !== story.user_id && !db.prepare('SELECT 1 FROM close_friends WHERE user_id=? AND friend_id=?').get(story.user_id, me.id)) return send(res, 403, { error: 'close friends story' });
      db.prepare('INSERT OR IGNORE INTO story_views VALUES(?,?,?)').run(story.id, me.id, now());
      return send(res, 200, { ok: true, seen: true }); }
    if (p === '/api/songs' && req.method === 'GET') { const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
      const songs = await onlineSongs(q);
      return send(res, 200, { songs, jamendo: !!process.env.JAMENDO_CLIENT_ID,
        note: songs.some(x=>x.fallback)?'Eh naam te song nahi milya, trending songs dikha rahe haan':'' }); }
    if (p === '/api/profile' && req.method === 'PUT') { const { name, bio, country, lang, privacy } = await json(req);
      db.prepare('UPDATE users SET name=?,bio=?,country=?,lang=?,privacy=? WHERE id=?').run(name ?? me.name, bio ?? me.bio, country === undefined ? (me.country || '') : (String(country).trim() === (me.country || '') ? (me.country || '') : cleanCountry(country)), lang ?? me.lang, privacy === 'private' ? 'private' : 'public', me.id);
      return send(res, 200, { user: mePub(db.prepare('SELECT * FROM users WHERE id=?').get(me.id)) }); }
    if (p === '/api/profile/photo' && req.method === 'POST') { const { file } = await multipart(req); if (!file) return send(res, 400, { error: 'photo needed' });
      const media = saveFile(file); db.prepare('UPDATE users SET avatar=? WHERE id=?').run(media, me.id);
      return send(res, 200, { user: mePub(db.prepare('SELECT * FROM users WHERE id=?').get(me.id)) }); }
    if (p === '/api/password' && req.method === 'POST') { const { oldPassword, newPassword } = await json(req);
      if (me.pass && !verify(oldPassword || '', me.pass)) return send(res, 401, { error: 'old password wrong' });
      if (!newPassword || newPassword.length < 6) return send(res, 400, { error: 'Password 6+ characters' });
      db.prepare('UPDATE users SET pass=? WHERE id=?').run(hash(newPassword), me.id); return send(res, 200, { ok: true }); }
    if (p === '/api/posts' && req.method === 'POST') { const { fields, file, files } = await multipart(req); if (!file) return send(res, 400, { error: 'photo/video needed' });
      const audio = files.audio || null;
      let media, music = MUSIC.includes(fields.music) ? fields.music : '', musicName = '', musicCredit = '';
      const online = validOnlineMusic(fields.music_url);
      let spotifyUrl = '', spotifyName = '', spotifyThumb = '';
      if (String(fields.spotify_url || '').trim()) { spotifyUrl = validSpotify(fields.spotify_url);
        if (!spotifyUrl) return send(res, 400, { error: 'Spotify link sahi nahi hai. Spotify app cho gaane da link copy karke paste karo.' });
        const meta = await spotifyMeta(spotifyUrl); spotifyName = meta.name; spotifyThumb = meta.thumb; }
      try { if (audio) checkAudio(audio); media = saveFile(file);
        if (audio) { music = saveAudio(audio); musicName = cleanSongName(fields.music_name || audio.filename); }
        else if (online) { music = online; musicName = cleanMusicName(fields.music_name) || 'Online song'; musicCredit = cleanMusicName(fields.music_credit).slice(0, 300); } }
      catch (e) { return send(res, 400, { error: e.message }); }
      const kind = fields.kind === 'story' ? 'story' : (file.mime.includes('video') || /\.(mp4|mov|webm)$/i.test(media) ? 'reel' : 'photo');
      if (kind === 'story') { const closeOnly = fields.audience === 'close' ? 1 : 0; const r = db.prepare('INSERT INTO stories(user_id,media,music,music_name,music_credit,created,close_only,spotify_url,spotify_name,spotify_thumb) VALUES(?,?,?,?,?,?,?,?,?,?)').run(me.id, media, music, musicName, musicCredit, now(), closeOnly, spotifyUrl, spotifyName, spotifyThumb); return send(res, 200, { id: r.lastInsertRowid, kind, music, music_name: musicName, music_credit: musicCredit, spotify_url: spotifyUrl, spotify_name: spotifyName, spotify_thumb: spotifyThumb, close_only: !!closeOnly }); }
      const r = db.prepare('INSERT INTO posts(user_id,kind,media,caption,music,music_name,music_credit,created,spotify_url,spotify_name,spotify_thumb) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(me.id, kind, media, fields.caption || '', music, musicName, musicCredit, now(), spotifyUrl, spotifyName, spotifyThumb);
      notifyMentions(fields.caption||'',me,r.lastInsertRowid,'a post'); return send(res, 200, { post: postRow(db.prepare('SELECT * FROM posts WHERE id=?').get(r.lastInsertRowid), me) }); }
    if ((m = p.match(/^\/api\/posts\/(\d+)$/)) && (req.method === 'PUT' || req.method === 'DELETE')) { const post=db.prepare('SELECT * FROM posts WHERE id=?').get(+m[1]); if(!post)return send(res,404,{error:'post not found'});
      if(post.user_id!==me.id)return send(res,403,{error:'sirf apni post badal sakde ho'});
      if(req.method==='DELETE'){ for(const t of ['likes','saves','comments','post_views','collection_posts'])db.prepare(`DELETE FROM ${t} WHERE post_id=?`).run(post.id);
        db.prepare('DELETE FROM posts WHERE id=?').run(post.id);
        if(post.media&&post.media.startsWith('/uploads/')&&!path.basename(post.media).startsWith('seed-'))try{fs.unlinkSync(path.join(UP,path.basename(post.media)))}catch{}
        return send(res,200,{ok:true,deleted:post.id}); }
      const {caption}=await json(req); const clean=String(caption??'').trim().slice(0,2200);
      const before=new Set(mentionsIn(post.caption));
      db.prepare('UPDATE posts SET caption=? WHERE id=?').run(clean,post.id);
      notifyMentions(mentionsIn(clean).filter(x=>!before.has(x)).map(x=>'@'+x).join(' '),me,post.id,'a post');
      return send(res,200,{post:postRow(db.prepare('SELECT * FROM posts WHERE id=?').get(post.id),me)}); }
    if ((m = p.match(/^\/api\/posts\/(\d+)\/pin$/)) && req.method === 'POST') { const post=db.prepare('SELECT * FROM posts WHERE id=?').get(+m[1]); if(!post)return send(res,404,{error:'post not found'});
      if(post.user_id!==me.id)return send(res,403,{error:'sirf apni post pin kar sakde ho'});
      if(!post.pinned && db.prepare('SELECT COUNT(*) c FROM posts WHERE user_id=? AND COALESCE(pinned,0)=1').get(me.id).c>=3)return send(res,400,{error:'Sirf 3 posts pin ho sakdiya ne'});
      db.prepare('UPDATE posts SET pinned=? WHERE id=?').run(post.pinned?0:1,post.id);
      return send(res,200,{post:postRow(db.prepare('SELECT * FROM posts WHERE id=?').get(post.id),me)}); }
    if ((m = p.match(/^\/api\/stories\/(\d+)\/(like|reply)$/)) && req.method === 'POST') { const story=db.prepare('SELECT * FROM stories WHERE id=?').get(+m[1]); if(!story)return send(res,404,{error:'story not found'});
      const owner=db.prepare('SELECT * FROM users WHERE id=?').get(story.user_id); if(!owner||!canSee(me,owner))return send(res,403,{error:'private account'});
      if(story.close_only&&me.id!==story.user_id&&!db.prepare('SELECT 1 FROM close_friends WHERE user_id=? AND friend_id=?').get(story.user_id,me.id))return send(res,403,{error:'close friends story'});
      if(m[2]==='like'){ if(story.user_id===me.id)return send(res,400,{error:'apni story like nahi'});
        if(db.prepare('SELECT 1 FROM story_likes WHERE story_id=? AND user_id=?').get(story.id,me.id))db.prepare('DELETE FROM story_likes WHERE story_id=? AND user_id=?').run(story.id,me.id);
        else{db.prepare('INSERT INTO story_likes VALUES(?,?)').run(story.id,me.id);notify(story.user_id,me.id,'story_like',story.id,me.username+' liked your story ❤️');}
        return send(res,200,{ok:true,likes:db.prepare('SELECT COUNT(*) c FROM story_likes WHERE story_id=?').get(story.id).c,liked:!!db.prepare('SELECT 1 FROM story_likes WHERE story_id=? AND user_id=?').get(story.id,me.id)}); }
      if(story.user_id===me.id)return send(res,400,{error:'apni story te reply nahi'});
      if(!audienceOk(me,owner,userSettings(owner).story_replies))return send(res,403,{error:'story replies band ne'});
      const {text}=await json(req); const clean=String(text||'').trim().slice(0,1000); if(!clean)return send(res,400,{error:'reply empty'});
      const r=db.prepare('INSERT INTO messages(from_id,to_id,text,created,story_id) VALUES(?,?,?,?,?)').run(me.id,story.user_id,clean,now(),story.id);
      notify(story.user_id,me.id,'story_reply',story.id,me.username+' replied to your story: '+clean.slice(0,60));
      return send(res,200,{id:r.lastInsertRowid,message:messageRow(db.prepare('SELECT * FROM messages WHERE id=?').get(r.lastInsertRowid),me)}); }
    if ((m = p.match(/^\/api\/messages\/(\d+)\/react$/)) && req.method === 'POST') { const msg=db.prepare('SELECT * FROM messages WHERE id=?').get(+m[1]); if(!msg)return send(res,404,{error:'message not found'});
      if(msg.from_id!==me.id&&msg.to_id!==me.id)return send(res,403,{error:'not your conversation'});
      const {emoji}=await json(req); const clean=['❤️','😂','🔥','👍','😮','😢'].includes(emoji)?emoji:'❤️';
      const old=db.prepare('SELECT emoji FROM message_reactions WHERE message_id=? AND user_id=?').get(msg.id,me.id);
      if(old&&old.emoji===clean)db.prepare('DELETE FROM message_reactions WHERE message_id=? AND user_id=?').run(msg.id,me.id);
      else{db.prepare('INSERT INTO message_reactions VALUES(?,?,?) ON CONFLICT(message_id,user_id) DO UPDATE SET emoji=excluded.emoji').run(msg.id,me.id,clean);
        notify(msg.from_id===me.id?msg.to_id:msg.from_id,me.id,'message_reaction',msg.id,me.username+' reacted '+clean+' to your message');}
      return send(res,200,{message:messageRow(msg,me)}); }
    if (m = p.match(/^\/api\/posts\/(\d+)\/(like|save)$/)) { const post = db.prepare('SELECT * FROM posts WHERE id=?').get(+m[1]); if (!post) return send(res, 404, { error: 'post not found' });
      const postOwner = db.prepare('SELECT * FROM users WHERE id=?').get(post.user_id);
      if (!postOwner || !canSee(me, postOwner) || (post.archived && me.id !== post.user_id)) return send(res, 403, { error: 'private account' });
      const table = m[2] === 'like' ? 'likes' : 'saves';
      if (db.prepare(`SELECT 1 FROM ${table} WHERE post_id=? AND user_id=?`).get(post.id, me.id)) db.prepare(`DELETE FROM ${table} WHERE post_id=? AND user_id=?`).run(post.id, me.id);
      else { db.prepare(`INSERT INTO ${table} VALUES(?,?)`).run(post.id, me.id); if (m[2] === 'like') notify(post.user_id, me.id, 'like', post.id, me.username + ' liked your post'); }
      return send(res, 200, { post: postRow(post, me) }); }
    if (m = p.match(/^\/api\/posts\/(\d+)\/comments$/)) { const post = db.prepare('SELECT * FROM posts WHERE id=?').get(+m[1]); if (!post) return send(res, 404, { error: 'post not found' });
      const postOwner = db.prepare('SELECT * FROM users WHERE id=?').get(post.user_id);
      if (!postOwner || !canSee(me, postOwner) || (post.archived && me.id !== post.user_id)) return send(res, 403, { error: 'private account' });
      if (req.method === 'GET') return send(res, 200, { ...threadedComments(post.id), comments_allowed: audienceOk(me, postOwner, userSettings(postOwner).comments) });
      if (!audienceOk(me, postOwner, userSettings(postOwner).comments)) return send(res, 403, { error: 'comments band ne' });
      const { text, parent_id } = await json(req);
      const clean = String(text || '').trim(); if (!clean) return send(res, 400, { error: 'comment empty' });
      let parent = null;
      if (parent_id !== undefined && parent_id !== null && parent_id !== '') {
        if (!Number.isInteger(+parent_id) || +parent_id <= 0) return send(res, 400, { error: 'parent comment galat hai' });
        parent = db.prepare('SELECT c.*,u.username FROM comments c JOIN users u ON u.id=c.user_id WHERE c.id=? AND c.post_id=?').get(+parent_id, post.id);
        if (!parent) return send(res, 400, { error: 'parent comment nahi milya' });
      }
      const r = db.prepare('INSERT INTO comments(post_id,user_id,text,created,parent_id) VALUES(?,?,?,?,?)').run(post.id, me.id, clean, now(), parent ? parent.id : null);
      const comment = db.prepare('SELECT c.*,u.username,u.avatar,u.last_seen,u.settings FROM comments c JOIN users u ON u.id=c.user_id WHERE c.id=?').get(r.lastInsertRowid); comment.is_online = isOnline(comment); delete comment.settings;
      if (parent) { comment.reply_to_username = parent.username;
        let root = parent, guard = 0;
        while (root.parent_id && guard++ < 100) { const up = db.prepare('SELECT * FROM comments WHERE id=? AND post_id=?').get(root.parent_id, post.id); if (!up) break; root = up; }
        comment.root_id = root.id;
      } else comment.root_id = comment.id;
      if (parent) {
        notify(parent.user_id, me.id, 'reply', post.id, me.username + ' replied to your comment: ' + clean.slice(0, 60));
        if (post.user_id !== parent.user_id) notify(post.user_id, me.id, 'comment', post.id, me.username + ' commented: ' + clean.slice(0, 60));
      } else notify(post.user_id, me.id, 'comment', post.id, me.username + ' commented: ' + clean.slice(0, 60));
      notifyMentions(clean,me,post.id,'a comment');
      return send(res, 200, { id: r.lastInsertRowid, comment, total: db.prepare('SELECT COUNT(*) c FROM comments WHERE post_id=?').get(post.id).c }); }
    if (m = p.match(/^\/api\/users\/([\w.]+)\/follow$/)) { const u = db.prepare('SELECT * FROM users WHERE username=?').get(m[1].toLowerCase());
      if (!u || u.id === me.id) return send(res, 400, { error: 'cannot follow' });
      if (u.deactivated || isBlockedPair(me.id, u.id)) return send(res, 403, { error: 'eh user available nahi' });
      if (db.prepare('SELECT 1 FROM follows WHERE follower=? AND following=?').get(me.id, u.id)) { db.prepare('DELETE FROM follows WHERE follower=? AND following=?').run(me.id, u.id); return send(res, 200, { following: false }); }
      if (u.privacy === 'private') { db.prepare('INSERT OR IGNORE INTO follow_requests VALUES(?,?)').run(me.id, u.id); notify(u.id, me.id, 'follow_request', me.id, me.username + ' wants to follow you'); return send(res, 200, { requested: true }); }
      db.prepare('INSERT OR IGNORE INTO follows VALUES(?,?)').run(me.id, u.id); notify(u.id, me.id, 'follow', me.id, me.username + ' started following you');
      return send(res, 200, { following: true }); }
    if (m = p.match(/^\/api\/follow-requests\/(\d+)\/(approve|reject)$/)) { const fid = +m[1];
      db.prepare('DELETE FROM follow_requests WHERE follower=? AND following=?').run(fid, me.id);
      if (m[2] === 'approve') { db.prepare('INSERT OR IGNORE INTO follows VALUES(?,?)').run(fid, me.id); notify(fid, me.id, 'follow_approved', me.id, me.username + ' approved your follow request'); }
      return send(res, 200, { ok: true }); }
    if (p === '/api/notifications/count') { const row = db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND seen=0').get(me.id);
      const mrow = db.prepare('SELECT COUNT(*) c FROM messages WHERE to_id=? AND seen=0').get(me.id);
      const ln = db.prepare('SELECT n.id,n.type,n.text,n.created,u.username FROM notifications n LEFT JOIN users u ON u.id=n.actor_id WHERE n.user_id=? AND n.seen=0 AND n.type<>\'message\' ORDER BY n.created DESC,n.id DESC LIMIT 1').get(me.id);
      const lm = userSettings(me).notif.message === false ? null : db.prepare('SELECT m.id,m.text,m.created,u.username FROM messages m LEFT JOIN users u ON u.id=m.from_id WHERE m.to_id=? AND m.seen=0 ORDER BY m.created DESC,m.id DESC LIMIT 1').get(me.id);
      const latest = !ln && !lm ? null : (lm && (!ln || lm.created >= ln.created)
        ? { kind: 'message', id: lm.id, username: lm.username, text: lm.username + ' ne message kita ✈', created: lm.created }
        : { kind: 'notification', id: ln.id, type: ln.type, username: ln.username, text: ln.text, created: ln.created });
      return send(res, 200, { unread: row.c, messages_unread: mrow.c, latest }); }
    if (p === '/api/notifications') { const rows = db.prepare('SELECT n.*,u.username,u.avatar,u.last_seen,u.settings FROM notifications n LEFT JOIN users u ON u.id=n.actor_id WHERE n.user_id=? ORDER BY n.created DESC LIMIT 100').all(me.id).map(n => { const { settings, ...rest } = n; return { ...rest, is_online: isOnline(n) }; });
      const unread = rows.filter(n => !n.seen).length;
      db.prepare('UPDATE notifications SET seen=1 WHERE user_id=?').run(me.id); return send(res, 200, { notifications: rows, unread }); }
    if (p === '/api/messages' && req.method === 'GET') { const rows = db.prepare(`SELECT u.id,u.username,u.avatar,u.name,u.last_seen,u.settings,
      (SELECT text FROM messages WHERE (from_id=u.id AND to_id=?) OR (from_id=? AND to_id=u.id) ORDER BY created DESC, id DESC LIMIT 1) last,
      (SELECT post_id FROM messages WHERE (from_id=u.id AND to_id=?) OR (from_id=? AND to_id=u.id) ORDER BY created DESC, id DESC LIMIT 1) last_post_id,
      (SELECT COUNT(*) FROM messages WHERE from_id=u.id AND to_id=? AND seen=0) unread
      FROM users u WHERE u.id IN (SELECT from_id FROM messages WHERE to_id=? UNION SELECT to_id FROM messages WHERE from_id=?)`).all(me.id, me.id, me.id, me.id, me.id, me.id, me.id);
      return send(res, 200, { conversations: rows.map(c => { const post = c.last_post_id ? db.prepare('SELECT * FROM posts WHERE id=?').get(c.last_post_id) : null;
        const { settings, ...rest } = c;
        return { ...rest, is_online: isOnline(c), last_seen: userSettings(c).activity_status ? (c.last_seen || null) : null, last: c.last_post_id ? (post ? sharePreview(post) : '🔒 Private post') : c.last }; }) }); }
    if ((m = p.match(/^\/api\/messages\/([\w.]+)\/read$/)) && req.method === 'POST') { const u = db.prepare('SELECT * FROM users WHERE username=?').get(m[1].toLowerCase());
      if (!u) return send(res, 404, { error: 'user not found' });
      db.prepare('UPDATE messages SET seen=1 WHERE from_id=? AND to_id=? AND seen=0').run(u.id, me.id);
      return send(res, 200, { ok: true }); }
    if (m = p.match(/^\/api\/messages\/([\w.]+)$/)) { const u = db.prepare('SELECT * FROM users WHERE username=?').get(m[1].toLowerCase());
      if (!u) return send(res, 404, { error: 'user not found' });
      if (req.method === 'GET') { db.prepare('UPDATE messages SET seen=1 WHERE from_id=? AND to_id=? AND seen=0').run(u.id, me.id);
        return send(res, 200, { user: pub(u), messages: db.prepare('SELECT * FROM messages WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?) ORDER BY created, id').all(me.id, u.id, u.id, me.id).map(x => messageRow(x, me)) }); }
      if (isBlockedPair(me.id, u.id)) return send(res, 403, { error: 'eh user nu message nahi ja sakda (blocked)' });
      if (u.deactivated) return send(res, 403, { error: 'eh account band hai' });
      const { text, post_id } = await json(req);
      const clean = String(text || '').trim().slice(0, 2000);
      let post = null;
      if (post_id !== undefined && post_id !== null && post_id !== '') {
        if (!Number.isInteger(+post_id) || +post_id <= 0) return send(res, 400, { error: 'post galat hai' });
        post = db.prepare('SELECT * FROM posts WHERE id=?').get(+post_id);
        if (!post) return send(res, 400, { error: 'post nahi milya' });
        const postOwner = db.prepare('SELECT * FROM users WHERE id=?').get(post.user_id);
        if (!postOwner || !canSee(me, postOwner)) return send(res, 400, { error: 'eh post private hai, share nahi ho sakdi' });
      }
      if (!clean && !post) return send(res, 400, { error: 'message empty' });
      const stored = clean || sharePreview(post);
      const r = db.prepare('INSERT INTO messages(from_id,to_id,text,created,post_id) VALUES(?,?,?,?,?)').run(me.id, u.id, stored, now(), post ? post.id : null);
      if (post) notify(u.id, me.id, 'share', post.id, me.username + ' ne tuhanu ' + (post.kind === 'reel' ? 'reel' : 'photo') + ' share kiti');
      else notify(u.id, me.id, 'message', me.id, me.username + ' sent you a message');
      const msg = db.prepare('SELECT * FROM messages WHERE id=?').get(r.lastInsertRowid);
      return send(res, 200, { id: r.lastInsertRowid, message: messageRow(msg, me) }); }
    // --- Instagram-style settings: prefs, blocked, close friends, archive, collections, data, deactivate/delete ---
    const userBrief = u => ({ id: u.id, username: u.username, name: u.name, avatar: u.avatar, is_online: isOnline(u) });
    const collectionRow = c => ({ id: c.id, name: c.name, created: c.created,
      count: db.prepare('SELECT COUNT(*) c FROM collection_posts WHERE collection_id=?').get(c.id).c,
      cover: (db.prepare('SELECT p.media,p.kind FROM collection_posts cp JOIN posts p ON p.id=cp.post_id WHERE cp.collection_id=? ORDER BY p.created DESC LIMIT 1').get(c.id) || {}).media || null });
    if (p === '/api/settings' && req.method === 'GET') {
      return send(res, 200, { settings: userSettings(me), privacy: me.privacy, lang: me.lang,
        blocked: db.prepare('SELECT u.* FROM blocks b JOIN users u ON u.id=b.blocked WHERE b.blocker=?').all(me.id).map(userBrief),
        close_friends: db.prepare('SELECT u.* FROM close_friends cf JOIN users u ON u.id=cf.friend_id WHERE cf.user_id=?').all(me.id).map(userBrief),
        following: db.prepare('SELECT u.* FROM follows f JOIN users u ON u.id=f.following WHERE f.follower=?').all(me.id).filter(u => !u.deactivated).map(userBrief),
        collections: db.prepare('SELECT * FROM collections WHERE user_id=? ORDER BY created DESC').all(me.id).map(collectionRow),
        archived: postRows(db.prepare('SELECT * FROM posts WHERE user_id=? AND COALESCE(archived,0)=1 ORDER BY created DESC').all(me.id), me),
        saved: db.prepare('SELECT p.* FROM saves s JOIN posts p ON p.id=s.post_id WHERE s.user_id=? ORDER BY p.created DESC').all(me.id)
          .filter(r => { const o = db.prepare('SELECT * FROM users WHERE id=?').get(r.user_id); return o && canSee(me, o) && (!r.archived || r.user_id === me.id); }).map(r => postRow(r, me)) }); }
    if (p === '/api/settings' && req.method === 'PUT') { const bodyIn = await json(req); const cur = userSettings(me);
      if (bodyIn.notif) for (const k of NOTIF_TYPES) if (typeof bodyIn.notif[k] === 'boolean') cur.notif[k] = bodyIn.notif[k];
      if (typeof bodyIn.activity_status === 'boolean') cur.activity_status = bodyIn.activity_status;
      if (['everyone','followers','off'].includes(bodyIn.story_replies)) cur.story_replies = bodyIn.story_replies;
      if (['everyone','followers','off'].includes(bodyIn.comments)) cur.comments = bodyIn.comments;
      if (['dark','light'].includes(bodyIn.theme)) cur.theme = bodyIn.theme;
      db.prepare('UPDATE users SET settings=? WHERE id=?').run(JSON.stringify(cur), me.id);
      const fresh = db.prepare('SELECT * FROM users WHERE id=?').get(me.id);
      return send(res, 200, { settings: userSettings(fresh), user: mePub(fresh) }); }
    if ((m = p.match(/^\/api\/users\/([\w.]+)\/(block|close-friend)$/)) && req.method === 'POST') {
      const u = db.prepare('SELECT * FROM users WHERE username=?').get(m[1].toLowerCase());
      if (!u || u.id === me.id) return send(res, 400, { error: 'eh user nahi' });
      if (m[2] === 'block') {
        if (db.prepare('SELECT 1 FROM blocks WHERE blocker=? AND blocked=?').get(me.id, u.id)) {
          db.prepare('DELETE FROM blocks WHERE blocker=? AND blocked=?').run(me.id, u.id);
          return send(res, 200, { blocked: false }); }
        db.prepare('INSERT OR IGNORE INTO blocks VALUES(?,?)').run(me.id, u.id);
        db.prepare('DELETE FROM follows WHERE (follower=? AND following=?) OR (follower=? AND following=?)').run(me.id, u.id, u.id, me.id);
        db.prepare('DELETE FROM follow_requests WHERE (follower=? AND following=?) OR (follower=? AND following=?)').run(me.id, u.id, u.id, me.id);
        db.prepare('DELETE FROM close_friends WHERE (user_id=? AND friend_id=?) OR (user_id=? AND friend_id=?)').run(me.id, u.id, u.id, me.id);
        return send(res, 200, { blocked: true }); }
      if (isBlockedPair(me.id, u.id)) return send(res, 403, { error: 'blocked user close friend nahi ban sakda' });
      if (db.prepare('SELECT 1 FROM close_friends WHERE user_id=? AND friend_id=?').get(me.id, u.id)) {
        db.prepare('DELETE FROM close_friends WHERE user_id=? AND friend_id=?').run(me.id, u.id);
        return send(res, 200, { close_friend: false }); }
      db.prepare('INSERT OR IGNORE INTO close_friends VALUES(?,?)').run(me.id, u.id);
      return send(res, 200, { close_friend: true }); }
    if ((m = p.match(/^\/api\/posts\/(\d+)\/archive$/)) && req.method === 'POST') {
      const post = db.prepare('SELECT * FROM posts WHERE id=?').get(+m[1]);
      if (!post) return send(res, 404, { error: 'post not found' });
      if (post.user_id !== me.id) return send(res, 403, { error: 'sirf apni post archive kar sakde ho' });
      db.prepare('UPDATE posts SET archived=?,pinned=CASE WHEN ?=1 THEN 0 ELSE pinned END WHERE id=?').run(post.archived ? 0 : 1, post.archived ? 0 : 1, post.id);
      return send(res, 200, { post: postRow(db.prepare('SELECT * FROM posts WHERE id=?').get(post.id), me) }); }
    if (p === '/api/collections' && req.method === 'POST') { const { name } = await json(req);
      const clean = String(name || '').trim().slice(0, 60);
      if (!clean) return send(res, 400, { error: 'collection da naam likho' });
      const r = db.prepare('INSERT INTO collections(user_id,name,created) VALUES(?,?,?)').run(me.id, clean, now());
      return send(res, 200, { collection: collectionRow(db.prepare('SELECT * FROM collections WHERE id=?').get(r.lastInsertRowid)) }); }
    if ((m = p.match(/^\/api\/collections\/(\d+)$/))) {
      const col = db.prepare('SELECT * FROM collections WHERE id=?').get(+m[1]);
      if (!col || col.user_id !== me.id) return send(res, 404, { error: 'collection nahi milya' });
      if (req.method === 'DELETE') { db.prepare('DELETE FROM collection_posts WHERE collection_id=?').run(col.id);
        db.prepare('DELETE FROM collections WHERE id=?').run(col.id); return send(res, 200, { ok: true, deleted: col.id }); }
      if (req.method === 'GET') { const posts = db.prepare('SELECT p.* FROM collection_posts cp JOIN posts p ON p.id=cp.post_id WHERE cp.collection_id=? ORDER BY p.created DESC').all(col.id)
          .filter(r => { const o = db.prepare('SELECT * FROM users WHERE id=?').get(r.user_id); return o && canSee(me, o) && (!r.archived || r.user_id === me.id); }).map(r => postRow(r, me));
        return send(res, 200, { collection: collectionRow(col), posts }); }
      return send(res, 404, { error: 'not found' }); }
    if ((m = p.match(/^\/api\/collections\/(\d+)\/posts\/(\d+)$/)) && req.method === 'POST') {
      const col = db.prepare('SELECT * FROM collections WHERE id=?').get(+m[1]);
      if (!col || col.user_id !== me.id) return send(res, 404, { error: 'collection nahi milya' });
      const post = db.prepare('SELECT * FROM posts WHERE id=?').get(+m[2]);
      if (!post) return send(res, 404, { error: 'post not found' });
      const o = db.prepare('SELECT * FROM users WHERE id=?').get(post.user_id);
      if (!o || !canSee(me, o) || (post.archived && post.user_id !== me.id)) return send(res, 403, { error: 'private account' });
      if (db.prepare('SELECT 1 FROM collection_posts WHERE collection_id=? AND post_id=?').get(col.id, post.id)) {
        db.prepare('DELETE FROM collection_posts WHERE collection_id=? AND post_id=?').run(col.id, post.id);
        return send(res, 200, { in_collection: false, collection: collectionRow(col) }); }
      db.prepare('INSERT OR IGNORE INTO collection_posts VALUES(?,?)').run(col.id, post.id);
      db.prepare('INSERT OR IGNORE INTO saves VALUES(?,?)').run(post.id, me.id);
      return send(res, 200, { in_collection: true, collection: collectionRow(col) }); }
    if (p === '/api/account/export' && req.method === 'GET') {
      const strip = rows => rows.map(({ pass, settings, ...r }) => r);
      const data = { app: 'Saanjh', exported_at: new Date().toISOString(),
        profile: { ...mePub(me) },
        posts: strip(db.prepare('SELECT * FROM posts WHERE user_id=? ORDER BY created').all(me.id)),
        stories: strip(db.prepare('SELECT * FROM stories WHERE user_id=? ORDER BY created').all(me.id)),
        comments: strip(db.prepare('SELECT * FROM comments WHERE user_id=? ORDER BY created').all(me.id)),
        liked_post_ids: db.prepare('SELECT post_id FROM likes WHERE user_id=?').all(me.id).map(r => r.post_id),
        saved_post_ids: db.prepare('SELECT post_id FROM saves WHERE user_id=?').all(me.id).map(r => r.post_id),
        following: db.prepare('SELECT u.username FROM follows f JOIN users u ON u.id=f.following WHERE f.follower=?').all(me.id).map(r => r.username),
        followers: db.prepare('SELECT u.username FROM follows f JOIN users u ON u.id=f.follower WHERE f.following=?').all(me.id).map(r => r.username),
        messages: strip(db.prepare('SELECT * FROM messages WHERE from_id=? OR to_id=? ORDER BY created').all(me.id, me.id)),
        notifications: strip(db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY created').all(me.id)),
        blocked: db.prepare('SELECT u.username FROM blocks b JOIN users u ON u.id=b.blocked WHERE b.blocker=?').all(me.id).map(r => r.username),
        close_friends: db.prepare('SELECT u.username FROM close_friends cf JOIN users u ON u.id=cf.friend_id WHERE cf.user_id=?').all(me.id).map(r => r.username),
        collections: db.prepare('SELECT * FROM collections WHERE user_id=?').all(me.id).map(c => ({ ...collectionRow(c),
          post_ids: db.prepare('SELECT post_id FROM collection_posts WHERE collection_id=?').all(c.id).map(r => r.post_id) })) };
      const b = JSON.stringify(data, null, 2);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="saanjh-data-' + me.username + '.json"', 'Access-Control-Allow-Origin': '*' });
      return res.end(b); }
    if (p === '/api/account/deactivate' && req.method === 'POST') { const { password, confirm } = await json(req);
      if (me.is_owner) return send(res, 403, { error: 'Owner account deactivate nahi ho sakda' });
      if (confirm !== 'DEACTIVATE') return send(res, 400, { error: 'confirm vich DEACTIVATE likho' });
      if (me.pass && !verify(password || '', me.pass)) return send(res, 401, { error: 'password galat hai' });
      db.prepare('UPDATE users SET deactivated=1 WHERE id=?').run(me.id);
      return send(res, 200, { ok: true, deactivated: true, note: 'Dubara login karan te account aape wapis aa jayega' }); }
    if (p === '/api/account/delete' && req.method === 'POST') { const { password, confirm } = await json(req);
      if (me.is_owner) return send(res, 403, { error: 'Owner account delete nahi ho sakda' });
      if (confirm !== 'DELETE') return send(res, 400, { error: 'confirm vich DELETE likho' });
      if (me.pass && !verify(password || '', me.pass)) return send(res, 401, { error: 'password galat hai' });
      const myPosts = db.prepare('SELECT id,media FROM posts WHERE user_id=?').all(me.id);
      const myStories = db.prepare('SELECT media FROM stories WHERE user_id=?').all(me.id);
      for (const post of myPosts) for (const t of ['likes','saves','comments','post_views','collection_posts']) db.prepare(`DELETE FROM ${t} WHERE post_id=?`).run(post.id);
      db.prepare('DELETE FROM message_reactions WHERE user_id=? OR message_id IN (SELECT id FROM messages WHERE from_id=? OR to_id=?)').run(me.id, me.id, me.id);
      db.prepare('DELETE FROM messages WHERE from_id=? OR to_id=?').run(me.id, me.id);
      db.prepare('DELETE FROM notifications WHERE user_id=? OR actor_id=?').run(me.id, me.id);
      db.prepare('DELETE FROM comments WHERE user_id=?').run(me.id);
      db.prepare('DELETE FROM likes WHERE user_id=?').run(me.id);
      db.prepare('DELETE FROM saves WHERE user_id=?').run(me.id);
      db.prepare('DELETE FROM story_likes WHERE user_id=? OR story_id IN (SELECT id FROM stories WHERE user_id=?)').run(me.id, me.id);
      db.prepare('DELETE FROM story_views WHERE user_id=? OR story_id IN (SELECT id FROM stories WHERE user_id=?)').run(me.id, me.id);
      db.prepare('DELETE FROM follows WHERE follower=? OR following=?').run(me.id, me.id);
      db.prepare('DELETE FROM follow_requests WHERE follower=? OR following=?').run(me.id, me.id);
      db.prepare('DELETE FROM blocks WHERE blocker=? OR blocked=?').run(me.id, me.id);
      db.prepare('DELETE FROM close_friends WHERE user_id=? OR friend_id=?').run(me.id, me.id);
      db.prepare('DELETE FROM collection_posts WHERE collection_id IN (SELECT id FROM collections WHERE user_id=?)').run(me.id);
      db.prepare('DELETE FROM collections WHERE user_id=?').run(me.id);
      db.prepare('DELETE FROM stories WHERE user_id=?').run(me.id);
      db.prepare('DELETE FROM posts WHERE user_id=?').run(me.id);
      db.prepare('DELETE FROM users WHERE id=?').run(me.id);
      for (const f of [...myPosts.map(x => x.media), ...myStories.map(x => x.media), me.avatar])
        if (f && f.startsWith('/uploads/') && !path.basename(f).startsWith('seed-')) try { fs.unlinkSync(path.join(UP, path.basename(f))) } catch {}
      return send(res, 200, { ok: true, deleted: true }); }
    return send(res, 404, { error: 'not found' });
  } catch (e) { console.error(e); return send(res, 500, { error: String(e.message || e) }); }
});
server.keepAliveTimeout = 65000; server.headersTimeout = 66000;
if (require.main === module) server.listen(PORT, () => console.log('Saanjh running http://localhost:' + PORT));
module.exports = server;
