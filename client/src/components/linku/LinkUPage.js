import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import toast from 'react-hot-toast';
import {
  Heart, Plus, X, ImageIcon, Trash2, Send,
  Sparkles, MessageCircle, ChevronUp, ChevronDown,
} from 'lucide-react';
import {
  getExplorePosts, getFeedPosts, createPost, likePost, deletePost,
} from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { Avatar } from '../ui';
import './linku.css';

// ─── URL helper (fixes Render mixed-content) ──────────────────────────────────
const toRelative = url => url ? url.replace(/^https?:\/\/[^/]+/, '') : url;

const normalizePost = (p) => ({
  ...p,
  _liked: Array.isArray(p.likes) && p.likes.some(id => id?.toString() === (window.__myId || '')),
  media: (p.media || []).map(m => ({ ...m, url: toRelative(m.url) })),
});

// ─── Main page ────────────────────────────────────────────────────────────────
export default function LinkUPage() {
  const [posts, setPosts]           = useState([]);
  const [loading, setLoading]       = useState(true);
  const [activeTab, setActiveTab]   = useState('explore');
  const [showCreate, setShowCreate] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const pageRef    = useRef(1);
  const hasMoreRef = useRef(true);
  const loadingRef = useRef(false);
  const { user }   = useAuth();
  const navigate   = useNavigate();

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchPosts = useCallback(async (tab, pageNum, append) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    if (!append) setLoading(true);
    try {
      const res = tab === 'feed'
        ? await getFeedPosts(pageNum)
        : await getExplorePosts(pageNum);
      const raw = res.data.posts || [];
      const seeded = raw.map(normalizePost);
      setPosts(prev => append ? [...prev, ...seeded] : seeded);
      hasMoreRef.current = raw.length >= 20;
    } catch {
      if (!append) setPosts([]);
    } finally {
      setLoading(false);
      loadingRef.current = false;
    }
  }, []);

  useEffect(() => {
    setCurrentIdx(0);
    pageRef.current = 1;
    hasMoreRef.current = true;
    fetchPosts(activeTab, 1, false);
  }, [activeTab, fetchPosts]);

  // ── Navigate ───────────────────────────────────────────────────────────────
  const goTo = useCallback((nextIdx, postsArr) => {
    const arr = postsArr || [];
    if (nextIdx < 0 || nextIdx >= arr.length) return;
    setCurrentIdx(nextIdx);
    // Preload next page
    if (nextIdx >= arr.length - 3 && hasMoreRef.current && !loadingRef.current) {
      pageRef.current += 1;
      fetchPosts(activeTab, pageRef.current, true);
    }
  }, [activeTab, fetchPosts]);

  // ── Like ───────────────────────────────────────────────────────────────────
  const handleLike = useCallback(async (postId) => {
    setPosts(prev => prev.map(p => p._id === postId
      ? { ...p, _liked: !p._liked, likes_count: Math.max(0, (p.likes_count || 0) + (p._liked ? -1 : 1)) }
      : p
    ));
    try {
      const res = await likePost(postId);
      setPosts(prev => prev.map(p => p._id === postId
        ? { ...p, _liked: res.data.liked, likes_count: res.data.likes_count }
        : p
      ));
    } catch { /* silently keep optimistic */ }
  }, []);

  // ── Delete ─────────────────────────────────────────────────────────────────
  const handleDelete = useCallback(async (postId) => {
    if (!window.confirm('Delete this post?')) return;
    try {
      await deletePost(postId);
      setPosts(prev => {
        const idx = prev.findIndex(p => p._id === postId);
        const next = prev.filter(p => p._id !== postId);
        setCurrentIdx(i => Math.min(Math.max(0, i > idx ? i - 1 : i), next.length - 1));
        return next;
      });
      toast.success('Deleted');
    } catch { toast.error('Failed to delete'); }
  }, []);

  // ── Post created ───────────────────────────────────────────────────────────
  const handlePostCreated = useCallback((post) => {
    const clean = normalizePost({ ...post, likes: [], likes_count: 0 });
    setPosts(prev => [clean, ...prev]);
    setCurrentIdx(0);
    setShowCreate(false);
    toast.success('Posted! ✨');
  }, []);

  return (
    <div className="lk-page">
      {/* Top bar */}
      <div className="lk-topbar">
        <div className="lk-logo"><Sparkles size={16} /> LinkU</div>
        <div className="lk-tabs">
          <button
            className={`lk-tab${activeTab === 'explore' ? ' on' : ''}`}
            onClick={() => setActiveTab('explore')}
          >Explore</button>
          <button
            className={`lk-tab${activeTab === 'feed' ? ' on' : ''}`}
            onClick={() => setActiveTab('feed')}
          >Following</button>
        </div>
        <button className="lk-post-btn" onClick={() => setShowCreate(true)}>
          <Plus size={20} />
        </button>
      </div>

      {/* Body */}
      {loading ? (
        <div className="lk-loading">
          <div className="lk-spinner" />
          <span>Loading…</span>
        </div>
      ) : posts.length === 0 ? (
        <div className="lk-empty">
          <div className="lk-empty-icon">✦</div>
          <h3>{activeTab === 'feed' ? 'No posts from people you follow' : 'No posts yet'}</h3>
          <p>{activeTab === 'feed'
            ? 'Follow people on Discover to see their posts here.'
            : 'Be the first to share something!'
          }</p>
          <button className="lk-cta" onClick={() => setShowCreate(true)}>
            <Plus size={15} /> Create Post
          </button>
        </div>
      ) : (
        <ReelStack
          posts={posts}
          currentIdx={currentIdx}
          myId={user?._id}
          onGo={(dir) => goTo(currentIdx + dir, posts)}
          onLike={handleLike}
          onDelete={handleDelete}
          onUser={(username) => navigate(`/u/${username}`)}
          onMessage={(userId) => navigate(`/messages/${userId}`)}
        />
      )}

      {showCreate && (
        <CreateSheet onClose={() => setShowCreate(false)} onDone={handlePostCreated} />
      )}
    </div>
  );
}

// ─── Reel Stack (handles all touch/keyboard logic) ────────────────────────────
function ReelStack({ posts, currentIdx, myId, onGo, onLike, onDelete, onUser, onMessage }) {
  const containerRef   = useRef(null);
  const dragStartY     = useRef(null);
  const dragCurrent    = useRef(0);
  const isDragging     = useRef(false);
  const [dragOffset, setDragOffset] = useState(0);  // live px drag offset
  const [transitioning, setTransitioning] = useState(false);

  const DRAG_THRESHOLD = 55;  // px to trigger swipe
  const MAX_DRAG = 120;       // max rubber-band distance

  // Keyboard nav
  useEffect(() => {
    const h = (e) => {
      if (e.key === 'ArrowDown' || e.key === 'j') onGo(1);
      if (e.key === 'ArrowUp'   || e.key === 'k') onGo(-1);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onGo]);

  // Touch handlers — attached directly so we can call preventDefault
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onStart = (e) => {
      dragStartY.current  = e.touches[0].clientY;
      dragCurrent.current = e.touches[0].clientY;
      isDragging.current  = true;
      setDragOffset(0);
    };

    const onMove = (e) => {
      if (!isDragging.current || dragStartY.current === null) return;
      e.preventDefault(); // stops browser scroll
      const dy = dragStartY.current - e.touches[0].clientY;
      dragCurrent.current = e.touches[0].clientY;

      // Rubber-band at edges
      let clamped = dy;
      if (dy < 0 && currentIdx === 0)           clamped = -Math.min(Math.abs(dy) * 0.25, MAX_DRAG);
      if (dy > 0 && currentIdx === posts.length - 1) clamped =  Math.min(dy * 0.25, MAX_DRAG);

      setDragOffset(-clamped);  // negative = card moves up visually when swiping up
    };

    const onEnd = () => {
      if (!isDragging.current) return;
      isDragging.current = false;
      const dy = dragStartY.current - dragCurrent.current;
      dragStartY.current = null;

      if (dy > DRAG_THRESHOLD && currentIdx < posts.length - 1) {
        setTransitioning(true);
        setDragOffset(0);
        onGo(1);
        setTimeout(() => setTransitioning(false), 380);
      } else if (dy < -DRAG_THRESHOLD && currentIdx > 0) {
        setTransitioning(true);
        setDragOffset(0);
        onGo(-1);
        setTimeout(() => setTransitioning(false), 380);
      } else {
        // Snap back
        setDragOffset(0);
      }
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove',  onMove,  { passive: false }); // must be non-passive to preventDefault
    el.addEventListener('touchend',   onEnd,   { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove',  onMove);
      el.removeEventListener('touchend',   onEnd);
    };
  }, [currentIdx, posts.length, onGo]);

  return (
    <div className="lk-stack" ref={containerRef}>
      {posts.map((post, i) => {
        const rel = i - currentIdx;
        if (Math.abs(rel) > 1) return null; // only render prev/current/next

        // Base position + live drag delta
        const baseY   = rel * 100;   // percent
        const dragPx  = rel === 0 ? dragOffset : rel === 1 ? dragOffset : 0;
        const opacity = rel === 0 ? 1 : 0.0; // adjacent cards invisible until needed
        const scale   = rel === 0 ? 1 : 0.96;

        return (
          <PostCard
            key={post._id}
            post={post}
            isActive={rel === 0}
            baseY={baseY}
            dragPx={dragPx}
            opacity={opacity}
            scale={scale}
            transitioning={transitioning}
            myId={myId}
            onLike={onLike}
            onDelete={onDelete}
            onUser={onUser}
            onMessage={onMessage}
          />
        );
      })}

      {/* Scroll progress indicator */}
      <div className="lk-progress">
        {posts.slice(Math.max(0, currentIdx - 2), currentIdx + 3).map((_, i) => {
          const real = Math.max(0, currentIdx - 2) + i;
          return <div key={real} className={`lk-pip${real === currentIdx ? ' on' : ''}`} />;
        })}
      </div>

      {/* Arrow buttons (desktop / accessibility) */}
      <div className="lk-arrows">
        <button
          className="lk-arrow"
          onClick={() => onGo(-1)}
          disabled={currentIdx === 0}
          aria-label="Previous post"
        ><ChevronUp size={18} /></button>
        <button
          className="lk-arrow"
          onClick={() => onGo(1)}
          disabled={currentIdx >= posts.length - 1}
          aria-label="Next post"
        ><ChevronDown size={18} /></button>
      </div>
    </div>
  );
}

// ─── Single post card ─────────────────────────────────────────────────────────
function PostCard({
  post, isActive, baseY, dragPx, opacity, scale, transitioning,
  myId, onLike, onDelete, onUser, onMessage,
}) {
  const videoRef  = useRef(null);
  const [showHeart, setShowHeart] = useState(false);
  const tapTimer  = useRef(null);
  const media     = post.media?.[0];
  const isOwn     = (post.user_id?._id || post.user_id)?.toString() === myId?.toString();

  // Video play / pause
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (isActive) {
      v.currentTime = 0;
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [isActive]);

  // Double-tap to like
  const handleTap = useCallback(() => {
    if (tapTimer.current) {
      clearTimeout(tapTimer.current);
      tapTimer.current = null;
      onLike(post._id);
      setShowHeart(true);
      setTimeout(() => setShowHeart(false), 750);
    } else {
      tapTimer.current = setTimeout(() => { tapTimer.current = null; }, 280);
    }
  }, [post._id, onLike]);

  // CSS transform — combines % position + live px drag
  const tf = transitioning
    ? `translateY(${baseY}%) scale(${scale})`
    : `translateY(calc(${baseY}% + ${dragPx}px)) scale(${scale})`;

  const transition = transitioning
    ? 'transform 0.38s cubic-bezier(0.25,0.46,0.45,0.94), opacity 0.3s ease'
    : dragPx !== 0
    ? 'none'  // no transition while dragging
    : 'transform 0.38s cubic-bezier(0.25,0.46,0.45,0.94), opacity 0.3s ease';

  return (
    <div
      className="lk-card"
      style={{ transform: tf, opacity, transition }}
      onClick={handleTap}
    >
      {/* Background */}
      {media?.type === 'video' ? (
        <video
          ref={videoRef}
          src={media.url}
          className="lk-media"
          loop playsInline muted
          preload="auto"
        />
      ) : media?.type === 'image' ? (
        <img src={media.url} alt="" className="lk-media" draggable={false} />
      ) : (
        <div className="lk-textbg"><p>{post.caption}</p></div>
      )}

      <div className="lk-vignette-top" />
      <div className="lk-vignette-bot" />

      {showHeart && <div className="lk-heart-burst">❤️</div>}

      {/* Bottom info */}
      <div className="lk-info" onClick={e => e.stopPropagation()}>
        <div className="lk-user" onClick={() => onUser(post.user_id?.username)}>
          <Avatar src={post.user_id?.avatar_url} name={post.user_id?.name} size={38} />
          <div className="lk-user-text">
            <b className="lk-name">{post.user_id?.name}</b>
            <span className="lk-handle">@{post.user_id?.username}</span>
          </div>
        </div>
        {post.caption && media && (
          <p className="lk-caption">{post.caption}</p>
        )}
        {post.created_at && (
          <span className="lk-time">
            {formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}
          </span>
        )}
      </div>

      {/* Right actions */}
      <div className="lk-actions" onClick={e => e.stopPropagation()}>
        <button
          className={`lk-act${post._liked ? ' liked' : ''}`}
          onClick={() => onLike(post._id)}
        >
          <span className="lk-act-icon">
            <Heart size={28} fill={post._liked ? 'currentColor' : 'none'} strokeWidth={1.6} />
          </span>
          <span className="lk-act-label">{post.likes_count || 0}</span>
        </button>

        {!isOwn && (
          <button className="lk-act" onClick={() => onMessage(post.user_id?._id)}>
            <span className="lk-act-icon"><MessageCircle size={26} strokeWidth={1.6} /></span>
            <span className="lk-act-label">Chat</span>
          </button>
        )}

        {isOwn && (
          <button className="lk-act lk-act--del" onClick={() => onDelete(post._id)}>
            <span className="lk-act-icon"><Trash2 size={22} strokeWidth={1.6} /></span>
            <span className="lk-act-label">Delete</span>
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Create sheet ─────────────────────────────────────────────────────────────
function CreateSheet({ onClose, onDone }) {
  const [caption,  setCaption]  = useState('');
  const [files,    setFiles]    = useState([]);
  const [previews, setPreviews] = useState([]);
  const [loading,  setLoading]  = useState(false);
  const fileRef = useRef(null);

  const pickFiles = (e) => {
    const picked = Array.from(e.target.files || []).slice(0, 4);
    if (!picked.length) return;
    setFiles(picked);
    setPreviews(picked.map(f => ({
      url:  URL.createObjectURL(f),
      type: f.type.startsWith('video') ? 'video' : 'image',
    })));
  };

  const removeFile = (i) => {
    setFiles(f => f.filter((_, j) => j !== i));
    setPreviews(p => p.filter((_, j) => j !== i));
  };

  const submit = async () => {
    if (!caption.trim() && files.length === 0) {
      toast.error('Add a photo, video, or caption'); return;
    }
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('caption', caption.trim());
      files.forEach(f => fd.append('media', f));
      const res = await createPost(fd);
      onDone(res.data.post);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Post failed');
      setLoading(false);
    }
  };

  return (
    <div className="cs-overlay" onClick={onClose}>
      <div className="cs-sheet" onClick={e => e.stopPropagation()}>
        <div className="cs-handle" />

        <div className="cs-head">
          <span className="cs-title">✦ New Post</span>
          <button className="cs-close" onClick={onClose}><X size={20} /></button>
        </div>

        {/* Media previews */}
        {previews.length > 0 && (
          <div className="cs-previews">
            {previews.map((p, i) => (
              <div key={i} className="cs-prev">
                {p.type === 'video'
                  ? <video src={p.url} className="cs-prev-media" muted playsInline />
                  : <img src={p.url} alt="" className="cs-prev-media" />}
                <button className="cs-prev-rm" onClick={() => removeFile(i)}>
                  <X size={11} />
                </button>
              </div>
            ))}
            {previews.length < 4 && (
              <button className="cs-prev-add" onClick={() => fileRef.current?.click()}>
                <Plus size={20} />
              </button>
            )}
          </div>
        )}

        <textarea
          className="cs-text"
          placeholder="What's on your mind? ✨"
          value={caption}
          onChange={e => setCaption(e.target.value)}
          maxLength={500}
          rows={previews.length > 0 ? 3 : 5}
          autoFocus
        />
        <span className="cs-count">{caption.length} / 500</span>

        <div className="cs-bar">
          <button className="cs-media-btn" onClick={() => fileRef.current?.click()}>
            <ImageIcon size={17} />
            <span>{previews.length > 0 ? `${previews.length} file${previews.length > 1 ? 's' : ''}` : 'Add Photo / Video'}</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,video/*"
            multiple
            style={{ display: 'none' }}
            onChange={pickFiles}
          />
          <button className="cs-post-btn" onClick={submit} disabled={loading}>
            {loading ? <span className="cs-spin" /> : <><Send size={15} /> Post</>}
          </button>
        </div>
      </div>
    </div>
  );
}
