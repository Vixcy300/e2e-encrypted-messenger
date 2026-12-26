'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  MessageSquare,
  Send,
  File,
  Bell,
  Settings,
  CheckCircle,
  Plus,
  Search,
  LogOut,
  Shield,
  ShieldCheck,
  X,
  Trash2,
  Activity,
  Users,
  Lock,
  Copy,
  Check,
  KeyRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useStore } from '@/lib/store';
import { formatFileSize } from '@/lib/utils';
import toast from 'react-hot-toast';

export function Dashboard({
  onStartChat,
  onLogout,
}: {
  onStartChat: () => void;
  onLogout: () => void;
}) {
  const {
    peerId,
    roomCode,
    roomName,
    messages,
    files,
    remotePeerId,
    connectionState,
    socket,
    relayLatencyMs,
    activeRoomsCount,
    totalConnectionsCount,
    keyExchangeState,
    clearMessages,
  } = useStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [showNotifications, setShowNotifications] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [copiedPeerId, setCopiedPeerId] = useState(false);
  const [username, setUsername] = useState<string>('');
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('securep2p_user');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.username === 'string') {
          setUsername(parsed.username);
        }
      }
    } catch {
      // ignore invalid localStorage data
    }
  }, []);

  // Close notifications popover when clicking outside
  useEffect(() => {
    if (!showNotifications) return;
    const handler = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showNotifications]);

  const conversations = useMemo(() => {
    const list =
      messages.length > 0
        ? [
            {
              id: remotePeerId || roomCode || 'active',
              name: roomName || (roomCode ? `Room ${roomCode}` : 'Active Session'),
              lastMessage: messages[messages.length - 1]?.content || 'No messages yet',
              timestamp: messages[messages.length - 1]?.timestamp || Date.now(),
              unread: messages.filter((m) => m.sender === 'remote' && m.status !== 'read').length,
              online: connectionState === 'connected',
              encrypted: messages[messages.length - 1]?.encrypted ?? false,
            },
          ]
        : [];

    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) || c.lastMessage.toLowerCase().includes(q)
    );
  }, [messages, remotePeerId, roomCode, roomName, connectionState, searchQuery]);

  const notifications = useMemo(() => {
    return [
      ...files.slice(-4).map((file) => ({
        id: `file-${file.id}`,
        type: 'file' as const,
        title: file.direction === 'receiving' ? 'File received' : 'File sent',
        message: `${file.name} (${formatFileSize(file.size)})`,
        timestamp: file.timestamp,
        read: readIds.has(`file-${file.id}`),
      })),
      ...messages
        .filter((m) => m.sender === 'remote')
        .slice(-4)
        .map((msg) => ({
          id: `msg-${msg.id}`,
          type: 'message' as const,
          title: 'Encrypted message',
          message: msg.content.length > 50 ? `${msg.content.slice(0, 50)}...` : msg.content,
          timestamp: msg.timestamp,
          read: readIds.has(`msg-${msg.id}`) || msg.status === 'read',
        })),
    ]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 6);
  }, [files, messages, readIds]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const markAllRead = () => {
    setReadIds(new Set(notifications.map((n) => n.id)));
  };

  const handleCopyPeerId = async () => {
    if (!peerId) return;
    try {
      await navigator.clipboard.writeText(peerId);
      setCopiedPeerId(true);
      toast.success('Peer ID copied');
      setTimeout(() => setCopiedPeerId(false), 2000);
    } catch {
      toast.error('Failed to copy Peer ID');
    }
  };

  const handleClearData = () => {
    clearMessages();
    toast.success('Local message history cleared');
  };

  const formatTimeAgo = (timestamp: number) => {
    const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (seconds < 60) return 'Just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
  };

  const relayConnected = Boolean(socket?.connected);

  return (
    <div className="min-h-[100dvh] bg-[#09090b] text-zinc-100">
      {/* Top Navigation */}
      <nav className="sticky top-0 z-40 bg-[#09090b]/85 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 border border-white/[0.1] flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4 text-blue-400" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-semibold tracking-tight text-white truncate">
                SecureP2P
              </h1>
              <p className="text-[11px] text-zinc-500 hidden sm:block">
                {username ? `Signed in as ${username}` : 'End-to-end encrypted messenger'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Notifications Dropdown */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setShowNotifications((v) => !v)}
                aria-label="Notifications"
                className="relative p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 border border-transparent hover:border-white/[0.08] transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-blue-500 rounded-full ring-2 ring-[#09090b]" />
                )}
              </button>

              <AnimatePresence>
                {showNotifications && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 mt-2 w-80 bg-[#111113] border border-white/[0.1] rounded-xl shadow-2xl shadow-black/60 overflow-hidden z-50"
                  >
                    <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
                      <span className="text-xs font-semibold text-white">Notifications</span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="text-[11px] text-blue-400 hover:text-blue-300"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.05]">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-zinc-500">
                          No new notifications
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`px-4 py-3 flex items-start gap-3 ${
                              n.read ? 'opacity-60' : 'bg-blue-500/[0.04]'
                            }`}
                          >
                            <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5">
                              {n.type === 'file' ? (
                                <File className="w-3.5 h-3.5 text-zinc-300" />
                              ) : (
                                <MessageSquare className="w-3.5 h-3.5 text-blue-400" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-zinc-200">{n.title}</p>
                              <p className="text-[11px] text-zinc-400 truncate">{n.message}</p>
                              <p className="text-[10px] text-zinc-600 mt-0.5">
                                {formatTimeAgo(n.timestamp)}
                              </p>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Real Settings Button */}
            <Button
              type="button"
              onClick={() => setShowSettings(true)}
              variant="outline"
              size="sm"
              className="h-9 bg-[#111113] border-white/[0.09] hover:bg-zinc-900 text-zinc-200 hover:text-white text-xs px-3 rounded-lg"
            >
              <Settings className="w-3.5 h-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">Settings</span>
            </Button>

            {/* Separate Logout Button */}
            <Button
              type="button"
              onClick={onLogout}
              variant="outline"
              size="sm"
              className="h-9 bg-red-500/[0.06] border-red-500/20 hover:bg-red-500/15 text-red-400 hover:text-red-300 text-xs px-3 rounded-lg"
            >
              <LogOut className="w-3.5 h-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">Log out</span>
            </Button>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column — Real Live Stats */}
          <div className="lg:col-span-3 space-y-3">
            <div className="bg-[#111113] border border-white/[0.08] rounded-xl p-4 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4 text-emerald-400" />
              </div>
              <div>
                <p className="text-xs text-zinc-400">Online Now</p>
                <p className="text-xl font-semibold font-mono text-white">
                  {totalConnectionsCount !== null ? totalConnectionsCount : relayConnected ? '1' : '0'}
                </p>
              </div>
            </div>

            <div className="bg-[#111113] border border-white/[0.08] rounded-xl p-4 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
                <CheckCircle className="w-4 h-4 text-blue-400" />
              </div>
              <div>
                <p className="text-xs text-zinc-400">Messages Sent</p>
                <p className="text-xl font-semibold font-mono text-white">
                  {messages.filter((m) => m.sender === 'local').length}
                </p>
              </div>
            </div>

            <div className="bg-[#111113] border border-white/[0.08] rounded-xl p-4 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-lg bg-zinc-800 border border-white/[0.08] flex items-center justify-center shrink-0">
                <File className="w-4 h-4 text-zinc-300" />
              </div>
              <div>
                <p className="text-xs text-zinc-400">Files Shared</p>
                <p className="text-xl font-semibold font-mono text-white">
                  {files.filter((f) => f.status === 'completed').length}
                </p>
              </div>
            </div>
          </div>

          {/* Center Column — Actions & Conversations */}
          <div className="lg:col-span-6 space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                id="dashboard-search"
                placeholder="Search conversations..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-10 pl-10 bg-[#111113] border-white/[0.08] text-white placeholder:text-zinc-500 rounded-xl text-sm focus-visible:ring-1 focus-visible:ring-blue-500/60 focus-visible:border-blue-500/60 focus-visible:ring-offset-0"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Button
                onClick={onStartChat}
                className="h-20 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl flex-col gap-1.5 text-sm font-medium transition-colors"
              >
                <Plus className="w-5 h-5" />
                Start New Chat
              </Button>
              <Button
                onClick={onStartChat}
                variant="outline"
                className="h-20 bg-[#111113] hover:bg-zinc-900 border-white/[0.09] text-zinc-100 rounded-xl flex-col gap-1.5 text-sm font-medium transition-colors"
              >
                <Send className="w-5 h-5 text-blue-400" />
                Join / Quick Send
              </Button>
            </div>

            <div className="bg-[#111113] border border-white/[0.08] rounded-2xl overflow-hidden">
              <div className="px-4 py-3.5 border-b border-white/[0.06] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Recent Conversations</h2>
                <span className="text-[11px] font-mono text-zinc-500">
                  {conversations.length} active
                </span>
              </div>

              <div className="divide-y divide-white/[0.05]">
                {conversations.map((conv) => (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={onStartChat}
                    className="w-full p-4 text-left hover:bg-zinc-900/60 transition-colors flex items-center gap-3"
                  >
                    <div className="relative w-10 h-10 rounded-xl bg-zinc-900 border border-white/[0.08] flex items-center justify-center shrink-0">
                      <MessageSquare className="w-4 h-4 text-blue-400" />
                      {conv.online && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-400 border-2 border-[#111113] rounded-full" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-medium text-white truncate">{conv.name}</h3>
                        <span className="text-[11px] text-zinc-500 shrink-0">
                          {formatTimeAgo(conv.timestamp)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="text-xs text-zinc-400 truncate flex items-center gap-1">
                          {conv.encrypted && <Lock className="w-3 h-3 text-emerald-400 shrink-0" />}
                          <span className="truncate">{conv.lastMessage}</span>
                        </p>
                        {conv.unread > 0 && (
                          <span className="bg-blue-600 text-white text-[10px] font-mono px-1.5 py-0.5 rounded-full">
                            {conv.unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                ))}

                {conversations.length === 0 && (
                  <div className="p-10 text-center">
                    <MessageSquare className="w-8 h-8 mx-auto mb-2.5 text-zinc-700" />
                    <p className="text-sm text-zinc-400">
                      {searchQuery.trim()
                        ? 'No matching conversations'
                        : 'No conversations yet'}
                    </p>
                    <p className="text-xs text-zinc-600 mt-1">
                      Start a new chat to negotiate ECDH keys and exchange messages.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Column — Connection Info & Recent Activity */}
          <div className="lg:col-span-3 space-y-4">
            <div className="bg-[#111113] border border-white/[0.08] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white">Relay Status</h3>
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                    relayConnected ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      relayConnected ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  {relayConnected ? 'Online' : 'Offline'}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500">Latency</span>
                  <span className="font-mono text-zinc-200">
                    {relayLatencyMs !== null ? `${relayLatencyMs} ms` : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500">Active rooms</span>
                  <span className="font-mono text-zinc-200">
                    {activeRoomsCount !== null ? activeRoomsCount : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500">Cipher</span>
                  <span className="font-mono text-emerald-400">AES-256-GCM</span>
                </div>
                {peerId && (
                  <div className="pt-2 border-t border-white/[0.06]">
                    <p className="text-[11px] text-zinc-500 mb-1">Your Peer ID</p>
                    <button
                      type="button"
                      onClick={handleCopyPeerId}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-950/80 border border-white/[0.06] hover:border-white/[0.14] transition-colors"
                    >
                      <code className="text-[11px] font-mono text-zinc-300 truncate">
                        {peerId.slice(0, 14)}...
                      </code>
                      {copiedPeerId ? (
                        <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 text-zinc-500 shrink-0" />
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-[#111113] border border-white/[0.08] rounded-xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <Activity className="w-3.5 h-3.5 text-zinc-400" />
                <h3 className="text-xs font-semibold text-white">Recent Activity</h3>
              </div>
              {notifications.length === 0 ? (
                <p className="text-xs text-zinc-600">No activity yet in this session.</p>
              ) : (
                <div className="space-y-3">
                  {notifications.slice(0, 4).map((notif) => (
                    <div key={notif.id} className="flex gap-2.5 items-start">
                      <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-white/[0.07] flex items-center justify-center shrink-0">
                        {notif.type === 'message' ? (
                          <MessageSquare className="w-3.5 h-3.5 text-blue-400" />
                        ) : (
                          <File className="w-3.5 h-3.5 text-zinc-300" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-zinc-200">{notif.title}</p>
                        <p className="text-[11px] text-zinc-500 truncate">{notif.message}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <p className="md:hidden text-center text-[11px] text-zinc-600 mt-8 pb-[env(safe-area-inset-bottom)]">
          Built by Vignesh
        </p>
      </div>

      {/* Real Settings Modal */}
      <AnimatePresence>
        {showSettings && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
            onClick={() => setShowSettings(false)}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0, y: 10 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: 10 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#111113] border border-white/[0.1] rounded-2xl shadow-2xl shadow-black/70 overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Settings className="w-4 h-4 text-zinc-300" />
                  <h2 className="text-sm font-semibold text-white">Settings</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  aria-label="Close settings"
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-sm">
                {/* Account */}
                <div className="p-3.5 rounded-xl bg-zinc-950/70 border border-white/[0.07] space-y-1">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">Account</p>
                  <p className="font-medium text-white">{username || 'Active user'}</p>
                  <p className="text-xs text-zinc-500">
                    Token stored in session storage (cleared when tab closes)
                  </p>
                </div>

                {/* Security Details */}
                <div className="p-3.5 rounded-xl bg-zinc-950/70 border border-white/[0.07] space-y-2.5">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <p className="text-xs font-medium text-zinc-200">End-to-End Security</p>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Key exchange</span>
                      <span className="font-mono text-zinc-200">ECDH P-384 + HKDF</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Encryption</span>
                      <span className="font-mono text-emerald-400">AES-256-GCM</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Key state</span>
                      <span className="font-mono text-zinc-200 flex items-center gap-1">
                        <KeyRound className="w-3 h-3" />
                        {keyExchangeState}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Relay RTT</span>
                      <span className="font-mono text-zinc-200">
                        {relayLatencyMs !== null ? `${relayLatencyMs} ms` : '—'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="space-y-2 pt-1">
                  <Button
                    type="button"
                    onClick={handleClearData}
                    variant="outline"
                    className="w-full h-9 bg-zinc-900 border-white/[0.09] hover:bg-zinc-800 text-zinc-200 text-xs"
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-2" />
                    Clear local message history
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      setShowSettings(false);
                      onLogout();
                    }}
                    variant="outline"
                    className="w-full h-9 bg-red-500/[0.08] border-red-500/25 hover:bg-red-500/20 text-red-400 hover:text-red-300 text-xs"
                  >
                    <LogOut className="w-3.5 h-3.5 mr-2" />
                    Log out
                  </Button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
