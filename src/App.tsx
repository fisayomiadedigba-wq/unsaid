import { useState, useEffect } from 'react'
import { auth, db, updateFirebaseProfile, signIn, signUp, signInWithGoogle, signOut } from './lib/firebase'
import { collection, query, orderBy, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, where, getDocs } from 'firebase/firestore'
import { onAuthStateChanged } from 'firebase/auth'
import { uploadImage } from './lib/cloudinary'
import { sendNotificationEmail } from './lib/brevo'

function Icon({ name, size = 20, className = '' }: { name: string; size?: number; className?: string }) {
  const paths: Record<string, React.ReactNode> = {
    home: <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
    heart: <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />,
    message: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
    arrow: <path d="M5 12h14M12 5l7 7-7 7" />,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>,
    moon: <path d="M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10Z" />,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    image: <><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8" cy="8" r="1" /><path d="m3 17 5-5 4 4 4-6 5 7" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>,
    trash: <><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" /></>,
    bookmark: <path d="M6 3h12v18l-6-4-6 4Z" />,
    more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
    flag: <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{paths[name]}</svg>
}

type Comment = { id: string; name: string; text: string; userId: string; replies: { name: string; text: string; userId: string }[] }
type Post = { id: string; name: string; handle: string; avatar: string; color: string; time: string; topic: string; text: string; likes: number; liked: boolean; saved: boolean; own?: boolean; image?: string; comments: Comment[]; userId?: string; createdAt?: any }

const initialPosts: Post[] = []
const topics = ['All confessions', 'Life', 'Relationships', 'Little joys', 'Work & dreams', 'Off my chest']

function Avatar({ letter, color = '#e8e5dc', small = false }: { letter: string; color?: string; small?: boolean }) {
  return <span className={`inline-flex shrink-0 items-center justify-center rounded-full font-serif text-[#51463d] ${small ? 'size-8 text-lg' : 'size-11 text-2xl'}`} style={{ backgroundColor: color }}>{letter}</span>
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}><div className="w-full max-w-md rounded-xl bg-[var(--card)] p-6 shadow-xl" onClick={e => e.stopPropagation()}><div className="mb-4 flex items-center justify-between"><h2 className="font-serif text-xl">{title}</h2><button onClick={onClose} className="icon-button"><Icon name="close" /></button></div>{children}</div></div>
}

export default function App() {
  const [view, setView] = useState('Feed')
  const [topic, setTopic] = useState('All confessions')
  const [sort, setSort] = useState('Latest')
  const [dark, setDark] = useState(false)
  const [posts, setPosts] = useState<Post[]>(initialPosts)
  const [modal, setModal] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [postTopic, setPostTopic] = useState('Life')
  const [image, setImage] = useState('')
  const [imageError, setImageError] = useState('')
  const [expanded, setExpanded] = useState<string[]>([])
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [commentText, setCommentText] = useState<Record<string, string>>({})
  const [preferences, setPreferences] = useState([true, true, false])
  const [contactSent, setContactSent] = useState(false)
  const [toast, setToast] = useState('')
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [notifications, setNotifications] = useState([
    { id: '1', type: 'like', message: 'Someone felt your confession', read: false, time: '2 min ago', postId: '1' },
    { id: '2', type: 'reply', message: 'New reply to your confession', read: false, time: '15 min ago', postId: '1' },
    { id: '3', type: 'like', message: 'Someone felt your confession', read: true, time: '1 hour ago', postId: '2' },
  ])
  const [visiblePosts, setVisiblePosts] = useState(8)
  const [pushEnabled, setPushEnabled] = useState(false)
  const unreadCount = notifications.filter(n => !n.read).length
  const [profile, setProfile] = useState({ name: 'a quiet soul', bio: 'Finding a little meaning in the everyday.', email: '' })
  const [draftName, setDraftName] = useState('')
  const [draftBio, setDraftBio] = useState('')
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [reportModalOpen, setReportModalOpen] = useState(false)
  const [reportPostId, setReportPostId] = useState('')
  const [reportReason, setReportReason] = useState('')
  const [reportOtherText, setReportOtherText] = useState('')
  const [adminView, setAdminView] = useState(false)
  const [allUsers, setAllUsers] = useState<any[]>([])
  const [allReports, setAllReports] = useState<any[]>([])
  
  useEffect(() => { if (toast) { const timer = setTimeout(() => setToast(''), 3500); return () => clearTimeout(timer) } }, [toast])

  // Hash-based routing for /admin
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '')
      if (hash === 'admin' && user?.email === 'admin@spill.com') {
        setView('Admin')
        setAdminView(true)
      } else if (hash === 'admin') {
        window.location.hash = ''
      } else {
        setAdminView(false)
      }
    }
    window.addEventListener('hashchange', handleHashChange)
    handleHashChange()
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [user])

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser)
      if (currentUser) {
        const displayName = currentUser.displayName || currentUser.email?.split('@')[0] || 'Anonymous'
        setProfile({ name: displayName, bio: 'Finding a little meaning in the everyday.', email: currentUser.email || '' })
      } else {
        setProfile({ name: 'a quiet soul', bio: 'Finding a little meaning in the everyday.', email: '' })
      }
      setLoading(false)
    })
    return () => unsubscribe()
  }, [])

  useEffect(() => {
    const q = query(collection(db, 'posts'), orderBy('createdAt', 'desc'))
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const postsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Post))
      setPosts(postsData)
    })
    return () => unsubscribe()
  }, [])

  useEffect(() => {
    if (user?.email === 'admin@spill.com') {
      const reportsQuery = query(collection(db, 'reports'), orderBy('createdAt', 'desc'))
      const unsubscribeReports = onSnapshot(reportsQuery, (snapshot) => {
        const reportsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))
        setAllReports(reportsData)
      })
      
      const usersQuery = query(collection(db, 'users'), orderBy('createdAt', 'desc'))
      const unsubscribeUsers = onSnapshot(usersQuery, (snapshot) => {
        const usersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))
        setAllUsers(usersData)
      })
      
      return () => {
        unsubscribeReports()
        unsubscribeUsers()
      }
    }
  }, [user])
  
  const update = (id: string, fn: (p: Post) => Post) => setPosts(ps => ps.map(p => p.id === id ? fn(p) : p))
  const navigate = (page: string) => { setView(page); setTopic('All confessions'); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const filtered = posts.filter(p => (view !== 'My confessions' || p.userId === user?.uid) && (view !== 'Saved confessions' || p.saved) && (topic === 'All confessions' || p.topic === topic)).sort((a, b) => sort === 'Popular' ? b.likes - a.likes : (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0))
  
  const addComment = async (post: Post) => {
    if (!user) { setModal('profile'); return }
    const value = commentText[post.id]?.trim(); if (!value) return
    const newComment: Comment = {
      id: Date.now().toString(),
      name: profile.name,
      text: value,
      userId: user?.uid || 'anonymous',
      replies: replyTo ? post.comments.find(c => c.id === replyTo)?.replies || [] : []
    }
    const updatedComments = replyTo
      ? post.comments.map(c => c.id === replyTo ? { ...c, replies: [...c.replies, { name: profile.name, text: value, userId: user?.uid || 'anonymous' }] } : c)
      : [...post.comments, newComment]
    await updateDoc(doc(db, 'posts', post.id), { comments: updatedComments })
    setCommentText(v => ({ ...v, [post.id]: '' })); setReplyTo(null)
    if (post.userId !== user?.uid && preferences[0]) {
      sendNotificationEmail((post.userId?.split('@')[0] || 'user'), post.name, 'reply', post.text.slice(0, 50))
    }
  }
  
  return <div data-theme={dark ? 'dark' : 'light'} className="min-h-screen bg-gray-900 flex items-center justify-center p-4">
    <div className="relative w-[430px] h-[932px] bg-[var(--bg)] text-[var(--ink)] overflow-hidden rounded-[50px] shadow-2xl border-8 border-gray-800">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[120px] h-[35px] bg-gray-800 rounded-b-2xl z-50"></div>
      <div className="h-full overflow-y-auto overflow-x-hidden">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-[242px] flex-col border-r border-[var(--line)] bg-[var(--sidebar)] px-7 py-9 lg:flex">
      <button onClick={() => navigate('Feed')} className="flex w-fit items-start font-serif text-[43px] font-bold leading-none tracking-[-2px]">spill<span className="text-[var(--accent)]">.</span><span className="ml-1 mt-0.5 text-[var(--accent)]"><Icon name="message" size={17} /></span></button>
      <p className="mt-3 text-[13px] text-[var(--muted)]">A little less alone.</p>
      <nav className="mt-14 space-y-2">{([{ label: 'Feed', icon: 'home' }, { label: 'My confessions', icon: 'user' }, { label: 'Saved confessions', icon: 'bookmark' }] as const).map(item => <button key={item.label} onClick={() => navigate(item.label)} className={`flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-sm ${view === item.label ? 'bg-[var(--redwash)] font-semibold text-[var(--accent)]' : 'text-[var(--muted)] hover:bg-[var(--hover)]'}`}><Icon name={item.icon} size={19} />{item.label}{item.label === 'Feed' && <span className="ml-auto size-1.5 rounded-full bg-[var(--accent)]" />}</button>)}{user?.email === 'admin@spill.com' && <button onClick={() => window.location.hash = 'admin'} className="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-sm text-[var(--muted)] hover:bg-[var(--hover)]"><Icon name="user" size={19} />Admin</button>}</nav>
      <button onClick={() => { if (!user) { setModal('profile'); return } setModal('compose') }} className="primary mt-7 flex items-center justify-center gap-2"><Icon name="plus" size={18} />Share a confession</button>
      <div className="mt-auto"><div className="mb-7 border-b border-[var(--line)] pb-6"><p className="font-serif text-lg italic leading-relaxed">"There is no greater agony than bearing an untold story inside you."</p><p className="mt-3 text-xs tracking-wide text-[var(--muted)]">— MAYA ANGELOU</p></div><button onClick={() => setModal('preferences')} className="flex min-h-11 items-center gap-3 text-sm text-[var(--muted)]"><Icon name="bell" size={18} />Notifications{unreadCount > 0 && <span className="ml-auto size-2 rounded-full bg-[var(--accent)]" />}</button><button onClick={() => setDark(!dark)} className="flex min-h-11 w-full items-center gap-3 text-sm text-[var(--muted)]"><Icon name={dark ? 'moon' : 'sun'} size={18} />{dark ? 'Dark appearance' : 'Light appearance'}<span className="ml-auto text-xs">↔</span></button><div className="mt-5 flex flex-wrap gap-x-4 gap-y-1">{['About', 'Terms', 'Privacy', 'Contact us'].map(page => <button key={page} onClick={() => navigate(page)} className="min-h-8 text-xs text-[var(--muted)] hover:underline">{page}</button>)}</div><p className="mt-4 text-xs text-[var(--muted)]">© {new Date().getFullYear()} Unsaid. A space for you.</p></div>
    </aside>
    <div className="lg:ml-[242px]">
      <header className="flex h-[83px] items-center justify-between border-b border-[var(--line)] px-5 sm:px-10 xl:px-12"><div className="flex items-center gap-3"><button className="font-serif text-3xl font-bold lg:hidden" onClick={() => navigate('Feed')}>spill<span className="text-[var(--accent)]">.</span></button><span className="hidden text-sm text-[var(--muted)] lg:inline">A safe space for the things left unsaid.</span><span className="hidden items-center gap-1.5 rounded-full border border-[var(--line)] px-2.5 py-1 text-xs text-[var(--muted)] sm:flex"><span className="size-1.5 rounded-full bg-[#6c8263]" /> Be yourself here</span></div><div className="flex items-center gap-2 sm:gap-4"><button onClick={() => setModal('preferences')} className="icon-button relative" aria-label="Notifications"><Icon name="bell" />{unreadCount > 0 && <span className="absolute right-3 top-2.5 size-1.5 rounded-full bg-[var(--accent)]" />}</button><div className="h-6 border-l border-[var(--line)]" /><div className="relative"><button onClick={() => setProfileDropdownOpen(v => !v)} className="flex items-center gap-2.5 text-sm"><Avatar letter={profile.name[0]} small /><span className="hidden sm:inline">{user ? profile.name : "Sign in"}</span><span className="text-[var(--muted)]">⌄</span></button>{profileDropdownOpen && <div className="absolute right-0 top-full mt-2 w-48 rounded-xl border border-[var(--line)] bg-[var(--card)] p-2 shadow-lg">{user ? <><button onClick={() => { setDraftName(profile.name); setDraftBio(profile.bio); setProfileDropdownOpen(false); setModal('profile') }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-[var(--muted)] hover:bg-[var(--hover)]"><Icon name="user" size={16} />Edit profile</button><button onClick={async () => { await signOut(); setUser(null); setProfileDropdownOpen(false); setToast('Signed out') }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-[var(--muted)] hover:bg-[var(--hover)]"><Icon name="close" size={16} />Sign out</button><button onClick={() => { setProfileDropdownOpen(false); setModal('delete-account') }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-[var(--accent)] hover:bg-[var(--hover)]"><Icon name="trash" size={16} />Delete account</button></> : <button onClick={() => { setProfileDropdownOpen(false); setModal('profile') }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-[var(--muted)] hover:bg-[var(--hover)]"><Icon name="user" size={16} />Sign in</button>}</div>}</div></div></header>
      <div className="mx-auto max-w-[1240px] px-5 pb-16 pt-9 sm:px-10 xl:px-12">
        {/* Top Banner Placeholder - Mobile Only */}
        <div className="mb-6 lg:hidden w-full rounded-xl border-2 border-dashed border-[var(--line)] bg-[var(--card)] flex items-center justify-center text-sm text-[var(--muted)]" style={{ height: '250px', maxWidth: '300px', margin: '0 auto 1.5rem auto' }}>
          Banner Placeholder (300x250)
        </div>
        <div className="mb-6 flex gap-2 overflow-x-auto lg:hidden">{['Feed', 'My confessions', 'Saved confessions'].map(page => <button key={page} className={`shrink-0 rounded-full px-4 py-3 text-sm ${view === page ? 'bg-[var(--redwash)] text-[var(--accent)]' : 'bg-[var(--card)]'}`} onClick={() => navigate(page)}>{page}</button>)}</div>
        {['Feed', 'My confessions', 'Saved confessions'].includes(view) ? <>
          <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_270px]">
            <main className="min-w-0">
              <button onClick={() => { if (!user) { setModal('profile'); return } setModal('compose') }} className="mb-7 flex w-full items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 text-left shadow-[0_2px_4px_#00000002]"><Avatar letter={profile.name[0]} /><span className="flex-1 text-sm text-[var(--muted)]">{user ? "What's been on your mind?" : "Sign in to share a confession"}</span><span className="flex size-10 items-center justify-center rounded-full bg-[var(--accent)] text-white"><Icon name="plus" /></span></button>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)]"><div className="flex gap-5">{['All confessions', 'Following your heart'].slice(0, 1).map(t => <button key={t} onClick={() => setTopic('All confessions')} className="min-h-12 border-b-2 border-[var(--accent)] text-sm font-semibold">{view === 'Feed' ? 'The confession feed' : view}</button>)}<span className="my-auto rounded-md bg-[var(--hover)] px-2 py-0.5 text-xs text-[var(--muted)]">{filtered.length}</span></div><div className="flex items-center gap-4"><span className="text-xs text-[var(--muted)]">{posts.filter(p => p.saved).length} saved</span><label className="flex items-center gap-1 text-sm text-[var(--muted)]"><span className="sr-only">Sort confessions</span><select value={sort} onChange={e => setSort(e.target.value)} className="min-h-11 cursor-pointer bg-transparent pr-1"><option>Latest</option><option>Popular</option></select></label></div></div>
              <div className="mb-5 flex flex-wrap gap-2 xl:hidden">{topics.map(t => <button key={t} onClick={() => setTopic(t)} className={`rounded-full px-3 py-2.5 text-sm ${topic === t ? 'bg-[var(--redwash)] text-[var(--accent)]' : 'bg-[var(--card)]'}`}>{t}</button>)}</div>
              <div className="space-y-5">{filtered.length === 0 && <div className="rounded-xl border border-dashed border-[var(--line)] p-10 text-center"><Icon name="message" className="mx-auto mb-4 text-[var(--accent)]" size={30} /><h2 className="font-serif text-2xl">A little quiet here.</h2><p className="mt-2 text-sm text-[var(--muted)]">{view === 'Saved confessions' ? 'Tap the bookmark on a confession to keep it here.' : 'Be the first to share a thought in this space.'}</p><button className="primary mt-5" onClick={() => { if (!user) { setModal('profile'); return } setModal('compose') }}>Share a confession</button></div>}
                {filtered.slice(0, visiblePosts).map((post, index) => (
                  <>
                    <article key={post.id} id={`post-${post.id}`} className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--card)]"><div className="px-5 pt-5 sm:px-6"><div className="flex items-center gap-3"><Avatar letter={post.userId === user?.uid ? profile.name[0] : post.avatar} color={post.color} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{post.userId === user?.uid ? profile.name : post.name}{post.userId === user?.uid && <span className="ml-2 text-xs font-normal text-[var(--muted)]">you</span>}</p><p className="mt-1 text-xs text-[var(--muted)]">{post.time} <span className="px-1">·</span> <span>{post.topic}</span></p></div>{post.userId === user?.uid ? <button onClick={() => setModal(`delete:${post.id}`)} className="icon-button text-[var(--muted)]" aria-label="Delete your confession"><Icon name="trash" size={17} /></button> : <span className="rounded-full bg-[var(--tag)] px-2.5 py-1 text-xs text-[var(--muted)]">{post.topic}</span>}</div><p className="mb-5 mt-5 whitespace-pre-line text-[15px] leading-[1.85]">{post.text}</p></div>
                      {post.image && <div className="mx-5 mb-4 overflow-hidden rounded-lg bg-[var(--hover)] sm:mx-6"><img src={post.image} alt="A quiet moment over a cup of coffee" className="h-[290px] w-full object-cover" onError={e => { e.currentTarget.style.display = 'none'; e.currentTarget.parentElement!.innerText = 'Image unavailable — a quiet moment worth sharing.' }} /></div>}
                      <div className="mx-5 flex items-center gap-5 border-t border-[var(--line)] py-2 sm:mx-6"><button onClick={async () => { if (!user) { setModal('profile'); return } const newLiked = !post.liked; const newLikes = post.likes + (post.liked ? -1 : 1); await updateDoc(doc(db, 'posts', post.id), { liked: newLiked, likes: newLikes }); update(post.id, p => ({ ...p, liked: newLiked, likes: newLikes })); if (newLiked && post.userId !== user?.uid && preferences[1]) { sendNotificationEmail((post.userId?.split('@')[0] || 'user'), post.name, 'like', post.text.slice(0, 50)) } }} aria-label={`${post.liked ? 'Unlike' : 'Like'} confession`} aria-pressed={post.liked} className={`flex min-h-11 items-center gap-2 text-sm ${post.liked ? 'text-[var(--accent)]' : 'text-[var(--muted)]'}`}><Icon name="heart" size={18} className={post.liked ? 'fill-current' : ''} />{post.likes}<span className="hidden text-xs sm:inline">felt this</span></button><button onClick={() => setExpanded(v => v.includes(post.id) ? v.filter(id => id !== post.id) : [...v, post.id])} aria-expanded={expanded.includes(post.id)} className="flex min-h-11 items-center gap-2 text-sm text-[var(--muted)]"><Icon name="message" size={18} />{post.comments.reduce((n, c) => n + 1 + c.replies.length, 0)}<span className="hidden text-xs sm:inline">comments</span></button><button className={`icon-button ${post.saved ? 'text-[var(--accent)]' : 'text-[var(--muted)]'}`} aria-label={post.saved ? 'Unsave confession' : 'Save confession'} aria-pressed={post.saved} onClick={async () => { const newSaved = !post.saved; await updateDoc(doc(db, 'posts', post.id), { saved: newSaved }); update(post.id, p => ({ ...p, saved: newSaved })) }}><Icon name="bookmark" size={18} className={post.saved ? 'fill-current' : ''} /></button><button className="icon-button text-[var(--muted)]" aria-label="Report confession" onClick={() => { setReportPostId(post.id); setReportReason(''); setReportOtherText(''); setReportModalOpen(true) }}><Icon name="flag" size={18} /></button></div>
                      {expanded.includes(post.id) && <section aria-label="Comments" className="border-t border-[var(--line)] bg-[var(--subtle)] p-5 sm:px-6"><div className="space-y-5">{post.comments.map(c => <div key={c.id}><div className="flex gap-2.5"><Avatar small letter={c.name[0]} /><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{c.name}</p><p className="mt-1 text-sm leading-6">{c.text}</p><button className="min-h-11 text-xs font-semibold text-[var(--muted)]" onClick={() => setReplyTo(c.id)}>Reply</button>{c.replies.map((r, i) => <div key={i} className="mb-3 border-l-2 border-[var(--line)] pl-4"><p className="text-sm font-semibold">{r.name}</p><p className="mt-1 text-sm leading-6">{r.text}</p></div>)}</div></div></div>)}</div>{replyTo && post.comments.some(c => c.id === replyTo) && <div className="mb-2 flex items-center justify-between text-xs text-[var(--accent)]">Replying to {post.comments.find(c => c.id === replyTo)?.name}<button onClick={() => setReplyTo(null)} className="icon-button" aria-label="Cancel reply"><Icon name="close" size={16} /></button></div>}<form onSubmit={async (e) => { e.preventDefault(); addComment(post) }} className="mt-3 flex items-center gap-2"><input aria-label="Your comment" placeholder="Leave a little kindness…" className="field min-w-0 flex-1" value={commentText[post.id] || ''} onChange={e => setCommentText(v => ({ ...v, [post.id]: e.target.value }))} required maxLength={1500} /><button type="submit" aria-label="Send comment" className="icon-button bg-[var(--accent)] text-white"><Icon name="arrow" size={18} /></button></form></section>}
                    </article>
                    {(index + 1) % 3 === 0 && <div className="lg:hidden w-full rounded-xl border-2 border-dashed border-[var(--line)] bg-[var(--card)] flex items-center justify-center text-sm text-[var(--muted)]" style={{ height: '250px', maxWidth: '300px', margin: '0 auto' }}>Native Banner Placeholder (300x250)</div>}
                  </>
                ))}
                {visiblePosts < filtered.length && <button onClick={() => setVisiblePosts(v => v + 8)} className="primary w-full">Load more confessions</button>}
              </div>
              {/* Bottom Banner Placeholder - Mobile Only */}
              <div className="mt-6 lg:hidden w-full rounded-xl border-2 border-dashed border-[var(--line)] bg-[var(--card)] flex items-center justify-center text-sm text-[var(--muted)]" style={{ height: '250px', maxWidth: '300px', margin: '0 auto' }}>
                Banner Placeholder (300x250)
              </div>
            </main>
            <aside className="hidden space-y-5 xl:block">
              <section className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5"><h2 className="mb-3 text-sm font-semibold">Find your kind of feeling</h2><div className="space-y-1">{topics.map((t, i) => <button key={t} onClick={() => setTopic(t)} className={`flex min-h-10 w-full items-center gap-3 rounded-md px-2 text-sm ${topic === t ? 'bg-[var(--redwash)] text-[var(--accent)]' : 'text-[var(--muted)] hover:bg-[var(--hover)]'}`}><span className="w-4 text-center font-serif text-lg">{['#', '☼', '♡', '✧', '↗', '≈'][i]}</span>{t}{topic === t && <span className="ml-auto size-1.5 rounded-full bg-[var(--accent)]" />}</button>)}</div></section>
              <section className="relative overflow-hidden rounded-xl bg-[var(--note)] p-6"><span className="absolute right-5 top-3 rotate-12 font-serif text-5xl text-[var(--accent)]">❞</span><p className="mb-4 text-xs font-semibold uppercase tracking-[1.5px] text-[var(--accent)]">A gentle reminder</p><p className="max-w-48 font-serif text-[25px] leading-[1.4]">You don't have to have it all figured out to belong here.</p><div className="mt-5 h-px w-8 bg-[var(--accent)]" /><p className="mt-4 text-xs text-[var(--muted)]">Come as you are. That's enough.</p></section>
              <p className="px-1 text-xs leading-5 text-[var(--muted)]">A kind space, not a crisis service.<br />If you're struggling, please reach out to someone you trust.</p>
            </aside>
          </div>
        </> : view === 'Admin' && user?.email === 'admin@spill.com' ? (
          <main className="mx-auto max-w-4xl py-5">
            <button onClick={() => { window.location.hash = ''; navigate('Feed') }} className="mb-8 min-h-11 text-sm text-[var(--muted)]">← Back to the feed</button>
            <p className="mb-3 text-xs font-semibold uppercase tracking-[2px] text-[var(--accent)]">ADMIN DASHBOARD</p>
            <h1 className="font-serif text-5xl">Admin Panel</h1>
            <div className="mt-8 grid gap-6 md:grid-cols-2">
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
                <h2 className="mb-4 text-lg font-semibold">Total Sign-ups</h2>
                <p className="text-3xl font-bold text-[var(--accent)]">{allUsers.length}</p>
                <p className="mt-2 text-sm text-[var(--muted)]">Registered users</p>
              </div>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
                <h2 className="mb-4 text-lg font-semibold">Reports</h2>
                <p className="text-3xl font-bold text-[var(--accent)]">{allReports.length}</p>
                <p className="mt-2 text-sm text-[var(--muted)]">Pending reports</p>
              </div>
            </div>
            <div className="mt-8 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
              <h2 className="mb-4 text-lg font-semibold">Recent Reports</h2>
              {allReports.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No reports yet.</p>
              ) : (
                <div className="space-y-3">
                  {allReports.map((report: any) => (
                    <div key={report.id} className="flex items-center justify-between rounded-lg border border-[var(--line)] p-4">
                      <div>
                        <p className="text-sm font-semibold">{report.reason}</p>
                        <p className="mt-1 text-xs text-[var(--muted)]">{report.details || 'No details'}</p>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={async () => {
                          await deleteDoc(doc(db, 'reports', report.id))
                          setAllReports(r => r.filter((r: any) => r.id !== report.id))
                          setToast('Report dismissed')
                        }} className="min-h-8 rounded-lg border border-[var(--line)] px-3 text-xs text-[var(--muted)]">Dismiss</button>
                        <button onClick={async () => {
                          try {
                            await deleteDoc(doc(db, 'posts', report.postId))
                            await deleteDoc(doc(db, 'reports', report.id))
                            setAllReports(r => r.filter((r: any) => r.id !== report.id))
                            setPosts(p => p.filter((post: Post) => post.id !== report.postId))
                            setToast('Post deleted')
                          } catch (error) {
                            console.error('Error deleting post:', error)
                            setToast('Failed to delete post')
                          }
                        }} className="min-h-8 rounded-lg bg-[var(--accent)] px-3 text-xs text-white">Delete Post</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </main>
        ) : (
          <main className="mx-auto max-w-2xl py-5">
            <button onClick={() => navigate('Feed')} className="mb-8 min-h-11 text-sm text-[var(--muted)]">← Back to the feed</button>
            <p className="mb-3 text-xs font-semibold uppercase tracking-[2px] text-[var(--accent)]">THE SPILL SPACE</p>
            <h1 className="font-serif text-5xl">We're listening.</h1>
            <p className="mb-10 mt-5 leading-7 text-[var(--muted)]">A question, a thought, a little feedback? Leave us a note.</p>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
              <p className="text-sm text-[var(--muted)]">Demo only — this form does not send messages.</p>
              <button className="primary mt-5">Send a little note</button>
            </div>
          </main>
        )}
        <footer className="mt-10 flex flex-wrap items-center justify-center gap-5 border-t border-[var(--line)] pt-6 lg:hidden">{['About', 'Terms', 'Privacy', 'Contact us'].map(page => <button key={page} onClick={() => navigate(page)} className="min-h-11 text-sm text-[var(--muted)]">{page}</button>)}<button onClick={() => setDark(!dark)} className="icon-button" aria-label="Toggle light and dark mode"><Icon name={dark ? 'sun' : 'moon'} /></button></footer>
      </div>
    </div>
    <button onClick={() => { if (!user) { setModal('profile'); return } setModal('compose') }} aria-label="Post a confession" className="fixed bottom-6 right-6 z-20 flex size-14 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-lg lg:hidden"><Icon name="plus" size={26} /></button>
    {modal === 'compose' && <Modal title="Leave a little unsaid. Said." onClose={() => setModal(null)}><p className="mb-5 text-sm leading-6 text-[var(--muted)]">Big feelings, small moments. There's room for all of it.</p><form onSubmit={async (e) => { e.preventDefault(); if (!user) { setModal(null); setModal('profile'); return } if (!text.trim()) return; await addDoc(collection(db, 'posts'), { name: profile.name, handle: profile.name.toLowerCase().replace(/\s/g, ''), avatar: profile.name[0], color: '#e8e5dc', time: 'Just now', topic: postTopic, text: text.trim(), likes: 0, liked: false, saved: false, image: image, comments: [], userId: user?.uid || 'anonymous', createdAt: serverTimestamp() }); setText(''); setImage(''); setModal(null); navigate('Feed'); setToast('Your words have found a little space.') }}><label className="sr-only" htmlFor="confession">Your confession</label><textarea id="confession" className="field min-h-44 w-full resize-y" placeholder="What's been on your mind?" value={text} onChange={e => setText(e.target.value)} maxLength={3000} required /><p className="mt-1 text-right text-xs text-[var(--muted)]">{text.length}/3000</p>{image && <div className="relative my-3"><img src={image} alt="Your attached image" className="max-h-52 w-full rounded-lg object-cover" /><button type="button" onClick={() => setImage('')} aria-label="Remove image" className="icon-button absolute right-2 top-2 bg-[var(--card)]"><Icon name="close" /></button></div>}<div className="my-4 flex flex-wrap items-center justify-between gap-3"><label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-[var(--muted)]"><Icon name="image" size={18} />Add an image<input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const file = e.target.files?.[0]; if (file) { if (file.size > 8 * 1024 * 1024) { setImageError('Choose an image smaller than 8 MB.'); return } setImageError(''); try { const url = await uploadImage(file); setImage(url) } catch (err) { setImageError('Failed to upload image') } } }} /></label><select aria-label="Confession topic" className="field text-sm" value={postTopic} onChange={e => setPostTopic(e.target.value)}>{topics.slice(1).map(t => <option key={t}>{t}</option>)}</select></div>{imageError && <p role="alert" className="mb-3 text-sm text-[var(--accent)]">{imageError}</p>}<button type="submit" className="primary w-full" disabled={!text.trim()}>Share your confession</button><p className="mt-3 text-center text-xs text-[var(--muted)]">Be honest. Be kind. Posts reset when you reload.</p></form></Modal>}
    {modal === 'preferences' && <div className="fixed inset-0 z-50 bg-[var(--bg)]"><header className="flex h-[83px] items-center justify-between border-b border-[var(--line)] px-5 sm:px-10 xl:px-12"><button onClick={() => setModal(null)} className="flex items-center gap-2 text-sm text-[var(--muted)]"><Icon name="arrow" size={18} />Back</button><h1 className="font-serif text-2xl">Notifications</h1><button onClick={() => setNotifications(n => n.map(notif => ({ ...notif, read: true })))} className="text-sm font-semibold text-[var(--accent)]">Mark all as read</button></header><div className="mx-auto max-w-2xl px-5 py-8 sm:px-10"><div className="space-y-3">{notifications.map(notif => <button key={notif.id} onClick={() => { setNotifications(n => n.map(n => n.id === notif.id ? { ...n, read: true } : n)); setModal(null); const post = posts.find(p => p.id === notif.postId); if (post) { setExpanded(v => [...v, post.id]); setTimeout(() => { const element = document.getElementById(`post-${post.id}`); element?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }, 100); } }} className="w-full text-left"><div className={`flex items-start gap-3 rounded-xl p-4 ${notif.read ? 'bg-[var(--card)]' : 'bg-[var(--redwash)]'}`}><Icon name={notif.type === 'like' ? 'heart' : 'message'} size={18} className={notif.type === 'like' ? 'text-[var(--accent)]' : ''} /><div className="flex-1"><p className="text-sm">{notif.message}</p><p className="mt-1 text-xs text-[var(--muted)]">{notif.time}</p></div>{!notif.read && <span className="size-2 rounded-full bg-[var(--accent)]" />}</div></button>)}</div><div className="mt-8 border-t border-[var(--line)] pt-6"><button onClick={async () => { try { await Notification.requestPermission(); setPushEnabled(true); setToast('Push notifications enabled') } catch { setToast('Could not enable notifications') } }} className="primary w-full flex items-center justify-center gap-2"><Icon name="bell" size={18} />{pushEnabled ? 'Push notifications enabled' : 'Allow push notifications'}</button></div></div></div>}
    {modal === 'profile' && (
      <Modal title={user ? "Your little corner." : "Sign in"} onClose={() => setModal(null)}>
        {user ? (
          <form onSubmit={async (e) => {
            e.preventDefault()
            await updateFirebaseProfile(user, { displayName: draftName.trim() || profile.name })
            setProfile({ name: draftName.trim() || profile.name, bio: draftBio.trim(), email: profile.email })
            setModal(null)
            setToast('Profile updated.')
          }} className="space-y-5">
            <div className="flex items-center gap-3">
              <Avatar letter={draftName[0] || 'q'} />
              <p className="text-sm text-[var(--muted)]">A name that feels like you.<br />Your real name isn't needed here.</p>
            </div>
            <label className="block text-sm">Display name
              <input className="field mt-2 w-full" value={draftName} onChange={e => setDraftName(e.target.value)} maxLength={30} required />
            </label>
            <label className="block text-sm">A little about you
              <textarea className="field mt-2 min-h-24 w-full" value={draftBio} onChange={e => setDraftBio(e.target.value)} maxLength={160} />
            </label>
            <button className="primary w-full">Save changes</button>
          </form>
        ) : (
          <div className="space-y-5">
            <div className="flex gap-2">
              <button onClick={() => setAuthMode('signin')} className={`flex-1 py-2 text-sm ${authMode === 'signin' ? 'font-semibold text-[var(--accent)]' : 'text-[var(--muted)]'}`}>Sign in</button>
              <button onClick={() => setAuthMode('signup')} className={`flex-1 py-2 text-sm ${authMode === 'signup' ? 'font-semibold text-[var(--accent)]' : 'text-[var(--muted)]'}`}>Sign up</button>
            </div>
            {authError && <p className="text-sm text-[var(--accent)]">{authError}</p>}
            {authMode === 'signin' ? (
              <form onSubmit={async (e) => {
                e.preventDefault()
                try {
                  await signIn(authEmail, authPassword)
                  setModal(null)
                  setAuthEmail('')
                  setAuthPassword('')
                  setAuthError('')
                  setToast('Signed in')
                } catch (err: any) {
                  setAuthError(err.message || 'Failed to sign in')
                }
              }} className="space-y-4">
                <label className="block text-sm">Email
                  <input className="field mt-2 w-full" type="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} required />
                </label>
                <label className="block text-sm">Password
                  <input className="field mt-2 w-full" type="password" value={authPassword} onChange={e => setAuthPassword(e.target.value)} required />
                </label>
                <button className="primary w-full">Sign in</button>
              </form>
            ) : (
              <form onSubmit={async (e) => {
                e.preventDefault()
                try {
                  await signUp(authEmail, authPassword, draftName || 'a quiet soul')
                  setModal(null)
                  setAuthEmail('')
                  setAuthPassword('')
                  setAuthError('')
                  setToast('Account created')
                } catch (err: any) {
                  setAuthError(err.message || 'Failed to sign up')
                }
              }} className="space-y-4">
                <label className="block text-sm">Display name
                  <input className="field mt-2 w-full" value={draftName} onChange={e => setDraftName(e.target.value)} required />
                </label>
                <label className="block text-sm">Email
                  <input className="field mt-2 w-full" type="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} required />
                </label>
                <label className="block text-sm">Password
                  <input className="field mt-2 w-full" type="password" value={authPassword} onChange={e => setAuthPassword(e.target.value)} required />
                </label>
                <button className="primary w-full">Create account</button>
              </form>
            )}
            <button onClick={async () => {
              try {
                await signInWithGoogle()
                setModal(null)
                setToast('Signed in with Google')
              } catch (err: any) {
                setAuthError(err.message || 'Failed to sign in with Google')
              }
            }} className="primary w-full flex items-center justify-center gap-2">
              <Icon name="user" size={18} />Continue with Google
            </button>
          </div>
        )}
      </Modal>
    )}
    {modal?.startsWith('delete:') && <Modal title="Let this one go?" onClose={() => setModal(null)}><p className="text-sm leading-7 text-[var(--muted)]">This will remove your confession and its comments from this session. This action can't be undone.</p><div className="mt-6 flex justify-end gap-3"><button className="min-h-11 rounded-lg border border-[var(--line)] px-5 text-sm" onClick={() => setModal(null)}>Keep it</button><button className="primary" onClick={async () => { await deleteDoc(doc(db, 'posts', modal.split(':')[1])); setModal(null); setToast('Confession deleted.') }}>Delete confession</button></div></Modal>}
    {modal === 'delete-account' && <Modal title="Delete your account?" onClose={() => setModal(null)}><p className="text-sm leading-7 text-[var(--muted)]">This will permanently delete your account and all your confessions. This action cannot be undone.</p><div className="mt-6 flex justify-end gap-3"><button className="min-h-11 rounded-lg border border-[var(--line)] px-5 text-sm" onClick={() => setModal(null)}>Cancel</button><button className="primary bg-[var(--accent)]" onClick={async () => { if (user) { const postsQuery = query(collection(db, 'posts'), where('userId', '==', user.uid)); const snapshot = await getDocs(postsQuery); await Promise.all(snapshot.docs.map(doc => deleteDoc(doc.ref))); await user.delete(); setUser(null); setModal(null); setToast('Account deleted') } }}>Delete account</button></div></Modal>}
    {reportModalOpen && <Modal title="Report this confession" onClose={() => setReportModalOpen(false)}><p className="mb-5 text-sm leading-7 text-[var(--muted)]">Help us keep this space safe by reporting content that violates our guidelines.</p><div className="space-y-3"><label className="flex items-center gap-3 text-sm"><input type="radio" name="report" value="spam" checked={reportReason === 'spam'} onChange={e => setReportReason(e.target.value)} className="accent-[var(--accent)]" />Spam or misleading content</label><label className="flex items-center gap-3 text-sm"><input type="radio" name="report" value="harassment" checked={reportReason === 'harassment'} onChange={e => setReportReason(e.target.value)} className="accent-[var(--accent)]" />Harassment or hate speech</label><label className="flex items-center gap-3 text-sm"><input type="radio" name="report" value="inappropriate" checked={reportReason === 'inappropriate'} onChange={e => setReportReason(e.target.value)} className="accent-[var(--accent)]" />Inappropriate content</label><label className="flex items-center gap-3 text-sm"><input type="radio" name="report" value="other" checked={reportReason === 'other'} onChange={e => setReportReason(e.target.value)} className="accent-[var(--accent)]" />Other</label>{reportReason === 'other' && <textarea className="field mt-2 min-h-24 w-full" placeholder="Please describe the issue..." value={reportOtherText} onChange={e => setReportOtherText(e.target.value)} maxLength={500} />}</div><div className="mt-6 flex justify-end gap-3"><button className="min-h-11 rounded-lg border border-[var(--line)] px-5 text-sm" onClick={() => setReportModalOpen(false)}>Cancel</button><button className="primary bg-[var(--accent)]" onClick={async () => { if (reportReason) { await addDoc(collection(db, 'reports'), { postId: reportPostId, reason: reportReason, details: reportOtherText, reporterId: user?.uid || 'anonymous', createdAt: serverTimestamp() }); setReportModalOpen(false); setReportReason(''); setReportOtherText(''); setToast('Report submitted. Thank you for helping keep this space safe.') } }}>Submit report</button></div></Modal>}
    {toast && <div role="status" className="fixed bottom-6 left-1/2 z-[60] w-max max-w-[90vw] -translate-x-1/2 rounded-xl border border-[var(--line)] bg-[var(--card)] px-5 py-4 text-sm shadow-lg">{toast}</div>}
      </div>
    </div>
  </div>
}
