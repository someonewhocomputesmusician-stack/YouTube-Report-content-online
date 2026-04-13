/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut, 
  User 
} from 'firebase/auth';
import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  orderBy,
  getDocFromServer
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Youtube, 
  Plus, 
  LogOut, 
  AlertCircle, 
  CheckCircle2, 
  Trash2, 
  ExternalLink, 
  ShieldAlert,
  Search,
  Filter,
  Loader2
} from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { extractVideoId, getThumbnailUrl, getYoutubeUrl } from './lib/youtube';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Types ---
interface TrackedVideo {
  id: string;
  videoId: string;
  url: string;
  title: string;
  thumbnail: string;
  status: 'tracked' | 'reported' | 'removed' | 'blocked';
  addedAt: string;
  reportedAt?: string | null;
  reportReason?: string | null;
  channelHandle?: string | null;
  ownerUid: string;
}

// --- Components ---

const Button = ({ 
  className, 
  variant = 'primary', 
  size = 'md', 
  isLoading, 
  children, 
  ...props 
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { 
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
}) => {
  const variants = {
    primary: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
    secondary: 'bg-slate-800 text-white hover:bg-slate-900 shadow-sm',
    danger: 'bg-rose-100 text-rose-700 hover:bg-rose-200',
    ghost: 'bg-transparent hover:bg-slate-100 text-slate-600',
    outline: 'bg-transparent border border-slate-200 hover:bg-slate-50 text-slate-700',
  };
  
  const sizes = {
    sm: 'px-3 py-1.5 text-xs font-medium',
    md: 'px-4 py-2 text-sm font-medium',
    lg: 'px-6 py-3 text-base font-semibold',
  };

  return (
    <button 
      className={cn(
        'inline-flex items-center justify-center rounded-lg transition-all active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none',
        variants[variant],
        sizes[size],
        className
      )}
      disabled={isLoading}
      {...props}
    >
      {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
};

const Card = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn('bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm', className)}>
    {children}
  </div>
);

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [videos, setVideos] = useState<TrackedVideo[]>([]);
  const [newUrl, setNewUrl] = useState('');
  const [channelHandle, setChannelHandle] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [filter, setFilter] = useState<'all' | 'tracked' | 'reported' | 'removed' | 'blocked'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Test connection to Firestore
  useEffect(() => {
    async function testConnection() {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration.");
        }
      }
    }
    testConnection();
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setVideos([]);
      return;
    }

    const q = query(
      collection(db, 'trackedVideos'),
      where('ownerUid', '==', user.uid),
      orderBy('addedAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const videoData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as TrackedVideo[];
      setVideos(videoData);
    }, (error) => {
      console.error("Firestore Error:", error);
    });

    return () => unsubscribe();
  }, [user]);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login Error:", error);
    }
  };

  const handleLogout = () => signOut(auth);

  const handleAddVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newUrl) return;

    const videoId = extractVideoId(newUrl);
    if (!videoId) {
      alert("Invalid YouTube URL");
      return;
    }

    // Check if already exists
    if (videos.some(v => v.videoId === videoId)) {
      alert("Video already being tracked");
      return;
    }

    setIsAdding(true);
    try {
      await addDoc(collection(db, 'trackedVideos'), {
        videoId,
        url: getYoutubeUrl(videoId),
        title: `Video ${videoId}`, // In a real app, you'd fetch the title via API
        thumbnail: getThumbnailUrl(videoId),
        status: 'tracked',
        addedAt: new Date().toISOString(),
        channelHandle: channelHandle.startsWith('@') ? channelHandle : `@${channelHandle}`,
        ownerUid: user.uid
      });
      setNewUrl('');
      setChannelHandle('');
    } catch (error) {
      console.error("Add Video Error:", error);
    } finally {
      setIsAdding(false);
    }
  };

  const handleUpdateStatus = async (id: string, status: 'reported' | 'removed' | 'blocked', reason?: string) => {
    try {
      await updateDoc(doc(db, 'trackedVideos', id), {
        status,
        reportedAt: status === 'reported' ? new Date().toISOString() : null,
        reportReason: reason || null
      });
    } catch (error) {
      console.error("Update Status Error:", error);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Remove this video from tracking?")) return;
    try {
      await deleteDoc(doc(db, 'trackedVideos', id));
    } catch (error) {
      console.error("Delete Error:", error);
    }
  };

  const filteredVideos = videos.filter(v => {
    const matchesFilter = filter === 'all' || v.status === filter;
    const matchesSearch = v.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          v.videoId.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-red-600" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full text-center space-y-8"
        >
          <div className="flex justify-center">
            <div className="bg-red-600 p-4 rounded-2xl shadow-xl shadow-red-200">
              <Youtube className="h-12 w-12 text-white" />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-4xl font-bold tracking-tight text-slate-900">YT Reporter</h1>
            <p className="text-slate-500 text-lg">
              Track, monitor, and report YouTube content efficiently.
            </p>
          </div>
          <Button 
            size="lg" 
            className="w-full py-4 text-lg" 
            onClick={handleLogin}
          >
            Sign in with Google
          </Button>
          <p className="text-xs text-slate-400">
            Secure authentication powered by Firebase
          </p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-white/80 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-red-600 p-1.5 rounded-lg">
              <Youtube className="h-5 w-5 text-white" />
            </div>
            <span className="font-bold text-xl tracking-tight hidden sm:block">YT Reporter</span>
          </div>
          
          <div className="flex items-center gap-4">
            <div className="hidden md:flex items-center gap-2 text-sm font-medium text-slate-600">
              <img src={user.photoURL || ''} className="h-8 w-8 rounded-full border border-slate-200" alt="" />
              <span>{user.displayName}</span>
            </div>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4 mr-2" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 space-y-8">
        {/* Stats & Actions */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="p-6 bg-gradient-to-br from-red-600 to-red-700 text-white border-none">
            <h3 className="text-red-100 text-sm font-medium">Total Tracked</h3>
            <p className="text-4xl font-bold mt-1">{videos.length}</p>
            <div className="mt-4 flex gap-2">
              <div className="bg-white/20 px-2 py-1 rounded text-xs font-medium">
                {videos.filter(v => v.status === 'reported').length} Reported
              </div>
              <div className="bg-white/20 px-2 py-1 rounded text-xs font-medium">
                {videos.filter(v => v.status === 'removed').length} Removed
              </div>
            </div>
          </Card>

          <Card className="md:col-span-2 p-6 flex flex-col justify-center">
            <h3 className="text-slate-500 text-sm font-medium mb-4">Add New Video to Track</h3>
            <form onSubmit={handleAddVideo} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-[2]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input 
                  type="text" 
                  placeholder="Paste YouTube URL here..." 
                  className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 transition-all"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  required
                />
              </div>
              <div className="relative flex-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-medium">@</span>
                <input 
                  type="text" 
                  placeholder="Channel handle" 
                  className="w-full pl-8 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 transition-all"
                  value={channelHandle.replace(/^@/, '')}
                  onChange={(e) => setChannelHandle(e.target.value)}
                />
              </div>
              <Button type="submit" isLoading={isAdding}>
                <Plus className="h-4 w-4 mr-2" />
                Add Video
              </Button>
            </form>
          </Card>
        </div>

        {/* Filters & Search */}
        <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
          <div className="flex p-1 bg-slate-200/50 rounded-xl w-full sm:w-auto overflow-x-auto">
            {(['all', 'tracked', 'reported', 'removed', 'blocked'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn(
                  "flex-1 sm:flex-none px-4 py-1.5 rounded-lg text-sm font-medium transition-all capitalize",
                  filter === f ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                )}
              >
                {f}
              </button>
            ))}
          </div>
          
          <div className="relative w-full sm:w-64">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input 
              type="text" 
              placeholder="Search tracked list..." 
              className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/20"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {/* Video Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <AnimatePresence mode="popLayout">
            {filteredVideos.map((video) => (
              <motion.div
                key={video.id}
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.2 }}
              >
                <Card className="group">
                  <div className="relative aspect-video">
                    <img 
                      src={video.thumbnail} 
                      alt={video.title}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                      <a 
                        href={video.url} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="p-2 bg-white rounded-full text-slate-900 hover:scale-110 transition-transform"
                      >
                        <ExternalLink className="h-5 w-5" />
                      </a>
                    </div>
                    <div className={cn(
                      "absolute top-3 left-3 px-2 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider shadow-sm",
                      video.status === 'tracked' && "bg-blue-500 text-white",
                      video.status === 'reported' && "bg-amber-500 text-white",
                      video.status === 'removed' && "bg-emerald-500 text-white",
                      video.status === 'blocked' && "bg-slate-900 text-white",
                    )}>
                      {video.status}
                    </div>
                  </div>
                  
                  <div className="p-4 space-y-4">
                    <div>
                      <h4 className="font-semibold text-slate-900 line-clamp-1">{video.title}</h4>
                      <div className="flex items-center justify-between mt-1">
                        <p className="text-xs text-slate-500">ID: {video.videoId}</p>
                        {video.channelHandle && (
                          <span className="text-xs font-medium text-red-600 bg-red-50 px-2 py-0.5 rounded-full">
                            {video.channelHandle}
                          </span>
                        )}
                      </div>
                    </div>

                    {(video.status === 'removed' || video.status === 'blocked') && (
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Status Verification</p>
                        <a 
                          href={video.url} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="flex items-center justify-between text-xs font-medium text-red-600 hover:underline"
                        >
                          Verify Removal on YouTube
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <div className="flex gap-1">
                        {video.status === 'tracked' && (
                          <Button 
                            variant="outline" 
                            size="sm" 
                            className="text-amber-600 border-amber-200 hover:bg-amber-50"
                            onClick={() => handleUpdateStatus(video.id, 'reported', 'Content Violation')}
                          >
                            <ShieldAlert className="h-3.5 w-3.5 mr-1.5" />
                            Report
                          </Button>
                        )}
                        {video.status === 'reported' && (
                          <div className="flex gap-1">
                            <Button 
                              variant="outline" 
                              size="sm" 
                              className="text-emerald-600 border-emerald-200 hover:bg-emerald-50"
                              onClick={() => handleUpdateStatus(video.id, 'removed')}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                              Removed
                            </Button>
                            <Button 
                              variant="outline" 
                              size="sm" 
                              className="text-slate-900 border-slate-200 hover:bg-slate-50"
                              onClick={() => handleUpdateStatus(video.id, 'blocked')}
                            >
                              <ShieldAlert className="h-3.5 w-3.5 mr-1.5" />
                              Blocked
                            </Button>
                          </div>
                        )}
                      </div>
                      
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        className="text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        onClick={() => handleDelete(video.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>

          {filteredVideos.length === 0 && (
            <div className="col-span-full py-20 text-center space-y-4">
              <div className="bg-slate-100 h-16 w-16 rounded-full flex items-center justify-center mx-auto">
                <AlertCircle className="h-8 w-8 text-slate-400" />
              </div>
              <div>
                <p className="text-slate-900 font-medium">No videos found</p>
                <p className="text-slate-500 text-sm">Try adding a new URL or changing your filters.</p>
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="max-w-7xl mx-auto px-4 py-12 border-t border-slate-200 text-center text-slate-400 text-sm">
        <p>© 2024 YouTube Reporting Tool • Built for Content Compliance</p>
      </footer>
    </div>
  );
}
