'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useStore } from '@/lib/store';
import { generateRoomCode, validateRoomCode } from '@/lib/utils';
import { CryptoService } from '@/lib/crypto';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { QRCodeGenerator } from '@/components/qr-code';
import { QRScannerModal } from '@/components/qr-scanner';
import { InteractiveFeatures } from '@/components/interactive-features';
import { Shield, Lock, Zap, Globe, ArrowRight, ArrowLeft, QrCode, ScanLine, Copy, Check, RefreshCw, Users, Loader2, LogOut } from 'lucide-react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';

interface WelcomeScreenProps {
  onBack?: () => void;
  onLogout?: () => void;
}

export function WelcomeScreen({ onBack, onLogout }: WelcomeScreenProps = {}) {
  const [roomCode, setRoomCode] = useState('');
  const [roomName, setRoomName] = useState('');
  const [generatedRoom, setGeneratedRoom] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [isHandshaking, setIsHandshaking] = useState(false);
  const [copiedPeerId, setCopiedPeerId] = useState(false);
  const [copiedRoom, setCopiedRoom] = useState(false);
  const [showScanner, setShowScanner] = useState(false);

  const localKeyPairRef = useRef<CryptoKeyPair | null>(null);
  const localPublicKeyB64Ref = useRef<string | null>(null);
  const activeRoomRef = useRef<string>('');
  const activeSessionNameRef = useRef<string>('');
  const remotePeerRef = useRef<string>('');
  const handshakeDoneRef = useRef<boolean>(false);
  const joinTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    peerId,
    socket,
    setRoomCode: setStoreRoomCode,
    setRoomName: setStoreRoomName,
    setRemotePeerId,
    setConnectionState,
    setTransportMode,
    setRelayEncryptionKey,
    setKeyFingerprint,
    setKeyExchangeState,
    setIsEncrypted,
  } = useStore();

  const clearJoinTimeout = useCallback(() => {
    if (joinTimeoutRef.current) {
      clearTimeout(joinTimeoutRef.current);
      joinTimeoutRef.current = null;
    }
  }, []);

  const prepareLocalKeyPair = useCallback(async () => {
    if (!CryptoService.isCryptoAvailable()) {
      throw new Error('Web Crypto API is unavailable. Use HTTPS or localhost.');
    }
    const keyPair = await CryptoService.generateECDHKeyPair();
    if (!keyPair) {
      throw new Error('Failed to generate ECDH P-384 key pair.');
    }
    const publicKeyB64 = await CryptoService.exportPublicKey(keyPair.publicKey);
    localKeyPairRef.current = keyPair;
    localPublicKeyB64Ref.current = publicKeyB64;
    handshakeDoneRef.current = false;
    setKeyExchangeState('pending');
    return publicKeyB64;
  }, [setKeyExchangeState]);

  const sendPublicKey = useCallback(
    async (targetRoom: string) => {
      if (!socket) return;
      const pubB64 = localPublicKeyB64Ref.current || (await prepareLocalKeyPair());
      socket.emit('key-exchange', {
        roomCode: targetRoom,
        publicKey: pubB64,
        peerId,
      });
    },
    [socket, peerId, prepareLocalKeyPair]
  );

  // Bind socket listeners cleanly once per mount/socket
  useEffect(() => {
    if (!socket) return;

    const handleRoomCreated = ({ roomCode: createdCode }: { roomCode: string }) => {
      toast.success(`Room ${createdCode} created. Waiting for peer...`);
    };

    const handlePeerJoined = async ({ peerId: joinedPeerId }: { peerId: string }) => {
      try {
        remotePeerRef.current = joinedPeerId;
        setRemotePeerId(joinedPeerId);
        setIsHandshaking(true);
        toast('Peer joined. Running ECDH P-384 key exchange...');
        await sendPublicKey(activeRoomRef.current);
      } catch (err: any) {
        setKeyExchangeState('failed');
        setIsHandshaking(false);
        toast.error(err?.message || 'Key exchange failed');
      }
    };

    const handleRoomJoined = async ({
      roomCode: joinedCode,
      hostPeerId,
    }: {
      roomCode: string;
      hostPeerId: string;
    }) => {
      clearJoinTimeout();
      try {
        activeRoomRef.current = joinedCode;
        remotePeerRef.current = hostPeerId;
        setRemotePeerId(hostPeerId);
        setIsHandshaking(true);
        toast('Joined room. Running ECDH P-384 key exchange...');
        await sendPublicKey(joinedCode);
      } catch (err: any) {
        setKeyExchangeState('failed');
        setIsConnecting(false);
        setIsHandshaking(false);
        toast.error(err?.message || 'Key exchange failed');
      }
    };

    const handleKeyExchange = async ({
      publicKey: remotePublicKeyB64,
      peerId: senderPeerId,
    }: {
      publicKey: string;
      peerId?: string;
    }) => {
      const targetRoom = activeRoomRef.current;
      if (!targetRoom || !remotePublicKeyB64) return;
      if (handshakeDoneRef.current) return;

      try {
        // Ensure we have our own ephemeral key pair (and echo our public key once if needed)
        if (!localKeyPairRef.current || !localPublicKeyB64Ref.current) {
          await prepareLocalKeyPair();
          socket.emit('key-exchange', {
            roomCode: targetRoom,
            publicKey: localPublicKeyB64Ref.current,
            peerId,
          });
        }

        const remotePubKey = await CryptoService.importPublicKey(remotePublicKeyB64);
        const sessionKey = await CryptoService.deriveSessionKeyHKDF(
          localKeyPairRef.current!.privateKey,
          remotePubKey,
          targetRoom,
          localPublicKeyB64Ref.current!,
          remotePublicKeyB64
        );
        const fingerprint = await CryptoService.computeSafetyFingerprint(
          localPublicKeyB64Ref.current!,
          remotePublicKeyB64,
          targetRoom
        );

        handshakeDoneRef.current = true;
        if (senderPeerId && !remotePeerRef.current) {
          remotePeerRef.current = senderPeerId;
          setRemotePeerId(senderPeerId);
        }

        setRelayEncryptionKey(sessionKey);
        setKeyFingerprint(fingerprint);
        setKeyExchangeState('verified');
        setIsEncrypted(true);
        setTransportMode('relay-e2ee');
        setConnectionState('connected');
        setStoreRoomName(activeSessionNameRef.current || `Session-${targetRoom}`);
        setIsConnecting(false);
        setIsHandshaking(false);

        // Zero references to local key pair after deriving non-extractable session key
        localKeyPairRef.current = null;
        localPublicKeyB64Ref.current = null;

        toast.success('E2E encryption established (ECDH P-384 + AES-256-GCM)');
        setStoreRoomCode(targetRoom);
      } catch (err) {
        console.error('[E2E] ECDH key exchange failed:', err);
        setKeyExchangeState('failed');
        setIsConnecting(false);
        setIsHandshaking(false);
        toast.error('Secure key exchange failed. Please retry.');
      }
    };

    const handleRoomError = ({ message }: { message: string }) => {
      clearJoinTimeout();
      setIsConnecting(false);
      setIsHandshaking(false);
      toast.error(message);
    };

    socket.on('room-created', handleRoomCreated);
    socket.on('peer-joined', handlePeerJoined);
    socket.on('room-joined', handleRoomJoined);
    socket.on('key-exchange', handleKeyExchange);
    socket.on('room-error', handleRoomError);

    return () => {
      clearJoinTimeout();
      socket.off('room-created', handleRoomCreated);
      socket.off('peer-joined', handlePeerJoined);
      socket.off('room-joined', handleRoomJoined);
      socket.off('key-exchange', handleKeyExchange);
      socket.off('room-error', handleRoomError);
    };
  }, [
    socket,
    peerId,
    clearJoinTimeout,
    prepareLocalKeyPair,
    sendPublicKey,
    setConnectionState,
    setIsEncrypted,
    setKeyExchangeState,
    setKeyFingerprint,
    setRelayEncryptionKey,
    setRemotePeerId,
    setStoreRoomCode,
    setStoreRoomName,
    setTransportMode,
  ]);

  const handleCreateRoom = async () => {
    if (!socket) {
      toast.error('Not connected to signaling server. Please refresh.');
      return;
    }

    try {
      await prepareLocalKeyPair();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to initialize cryptography.');
      return;
    }

    const code = generateRoomCode();
    const sessionName = roomName.trim() || `Session-${code}`;
    activeRoomRef.current = code;
    activeSessionNameRef.current = sessionName;
    setGeneratedRoom(code);
    setStoreRoomName(sessionName);

    socket.emit('create-room', { roomCode: code, peerId });
  };

  const handleJoinRoom = async (overrideCode?: string) => {
    const code = (overrideCode ?? roomCode).toUpperCase().trim();

    if (!validateRoomCode(code)) {
      toast.error('Please enter a valid 6-character room code');
      return;
    }

    if (overrideCode) {
      setRoomCode(code);
    }

    if (!socket) {
      toast.error('Not connected to signaling server. Please refresh.');
      return;
    }

    setIsConnecting(true);

    try {
      await prepareLocalKeyPair();
      activeRoomRef.current = code;
      activeSessionNameRef.current = roomName.trim() || `Session-${code}`;
      socket.emit('join-room', { roomCode: code, peerId });

      clearJoinTimeout();
      joinTimeoutRef.current = setTimeout(() => {
        if (!handshakeDoneRef.current) {
          toast.error('Connection timeout. Please check the room code and try again.');
          setIsConnecting(false);
          setIsHandshaking(false);
        }
      }, 12000);
    } catch (error: any) {
      toast.error(error?.message || 'Failed to initialize secure room join');
      setIsConnecting(false);
    }
  };

  const handleCopyPeerId = async () => {
    try {
      await navigator.clipboard.writeText(peerId);
      setCopiedPeerId(true);
      toast.success('Peer ID copied!');
      setTimeout(() => setCopiedPeerId(false), 2000);
    } catch {
      toast.error('Failed to copy');
    }
  };

  const handleCopyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(generatedRoom);
      setCopiedRoom(true);
      toast.success('Room code copied!');
      setTimeout(() => setCopiedRoom(false), 2000);
    } catch {
      toast.error('Failed to copy');
    }
  };

  const handleResetRoom = () => {
    if (socket && generatedRoom) {
      socket.emit('leave-room', { roomCode: generatedRoom, peerId });
    }
    activeRoomRef.current = '';
    handshakeDoneRef.current = false;
    localKeyPairRef.current = null;
    localPublicKeyB64Ref.current = null;
    setGeneratedRoom('');
    setRoomCode('');
    setIsHandshaking(false);
    setKeyExchangeState('idle');
    toast('Ready to create a new room');
  };

  return (
    <div className="min-h-[100dvh] bg-[#09090b] text-zinc-100 relative overflow-x-hidden">
      {/* Subtle top ambient light */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(800px circle at 50% -10%, rgba(59, 130, 246, 0.07), transparent 60%)',
        }}
      />

      {/* Sticky Top Bar with Back & Logout */}
      <header className="sticky top-0 z-30 bg-[#09090b]/85 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-900 border border-white/[0.08] transition-colors shrink-0"
                aria-label="Back to dashboard"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}
            <div className="flex items-center gap-2 min-w-0 ml-1">
              <Shield className="w-4 h-4 text-blue-400 shrink-0" strokeWidth={1.75} />
              <span className="text-sm font-semibold tracking-tight text-white truncate">
                SecureP2P
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  socket?.connected ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span className="hidden sm:inline">
                {socket?.connected ? 'Relay online' : 'Connecting'}
              </span>
            </span>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="p-2 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                aria-label="Log out"
                title="Log out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="relative z-10 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-12 sm:pb-16">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="text-center mb-7 sm:mb-10"
        >
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-zinc-900 border border-white/[0.1] mb-3.5">
            <Shield className="w-5 h-5 text-blue-400" strokeWidth={1.75} />
          </div>
          <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-white">
            SecureP2P
          </h1>
          <p className="text-xs sm:text-base text-zinc-400 mt-1.5">
            Create or join an end-to-end encrypted session
          </p>

          {/* Compact Peer ID pill */}
          <div className="mt-5 inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[#111113] border border-white/[0.08] text-xs">
            <span className={`w-1.5 h-1.5 rounded-full ${socket?.connected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            <span className="text-zinc-500">Peer ID</span>
            <code className="font-mono text-zinc-200">{peerId ? `${peerId.substring(0, 12)}...` : '—'}</code>
            <button
              type="button"
              onClick={handleCopyPeerId}
              className="text-zinc-500 hover:text-zinc-200 transition-colors ml-0.5"
              aria-label="Copy Peer ID"
            >
              {copiedPeerId ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </motion.div>

        {/* Main Action Cards */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.05 }}
          className="grid md:grid-cols-2 gap-5 mb-10"
        >
          {/* Create Room */}
          <div className="bg-[#111113] border border-white/[0.08] rounded-2xl p-6 flex flex-col">
            <div className="flex items-start gap-3 mb-5">
              <div className="w-9 h-9 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
                <QrCode className="w-4 h-4 text-blue-400" strokeWidth={1.75} />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">Create room</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Generate a one-time code to negotiate ECDH P-384 keys
                </p>
              </div>
            </div>

            <div className="space-y-3 flex-1 flex flex-col justify-between">
              {!generatedRoom ? (
                <>
                  <div className="space-y-1.5">
                    <label htmlFor="create-session-name" className="text-xs font-medium text-zinc-400">
                      Session name <span className="text-zinc-600">(optional)</span>
                    </label>
                    <Input
                      id="create-session-name"
                      name="createSessionName"
                      placeholder="e.g. Design review"
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      className="h-11 sm:h-10 bg-zinc-950/80 border-white/[0.09] text-white placeholder:text-zinc-600 rounded-lg text-base sm:text-sm focus-visible:ring-1 focus-visible:ring-blue-500/60 focus-visible:border-blue-500/60 focus-visible:ring-offset-0"
                    />
                  </div>
                  <Button
                    onClick={handleCreateRoom}
                    className="w-full h-11 sm:h-10 bg-white hover:bg-zinc-200 text-zinc-950 font-medium text-sm rounded-lg transition-colors mt-3"
                  >
                    Generate room code
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl bg-zinc-950/80 border border-white/[0.08] p-5 text-center">
                    <p className="text-[11px] uppercase tracking-wider text-zinc-500 mb-2">
                      Room code
                    </p>
                    <p className="text-3xl font-semibold text-white tracking-[0.25em] font-mono mb-3">
                      {generatedRoom}
                    </p>
                    <Button
                      onClick={handleCopyRoomCode}
                      variant="outline"
                      size="sm"
                      className="h-8 bg-zinc-900 border-white/[0.1] hover:bg-zinc-800 text-zinc-200 text-xs"
                    >
                      {copiedRoom ? (
                        <>
                          <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 mr-1.5" />
                          Copy code
                        </>
                      )}
                    </Button>
                  </div>

                  <QRCodeGenerator value={generatedRoom} />

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2 text-xs text-zinc-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                      {isHandshaking ? 'Exchanging ECDH keys...' : 'Waiting for peer...'}
                    </div>
                    <Button
                      onClick={handleResetRoom}
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs text-zinc-400 hover:text-white hover:bg-zinc-800"
                    >
                      <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                      New room
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Join Room */}
          <div className="bg-[#111113] border border-white/[0.08] rounded-2xl p-6 flex flex-col">
            <div className="flex items-start gap-3 mb-5">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4 text-emerald-400" strokeWidth={1.75} />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">Join room</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Enter a 6-character code from your peer
                </p>
              </div>
            </div>

            <div className="space-y-3 flex-1 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label htmlFor="join-session-name" className="text-xs font-medium text-zinc-400">
                    Session name <span className="text-zinc-600">(optional)</span>
                  </label>
                  <Input
                    id="join-session-name"
                    name="joinSessionName"
                    placeholder="e.g. Project handoff"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    className="h-11 sm:h-10 bg-zinc-950/80 border-white/[0.09] text-white placeholder:text-zinc-600 rounded-lg text-base sm:text-sm focus-visible:ring-1 focus-visible:ring-emerald-500/50 focus-visible:border-emerald-500/50 focus-visible:ring-offset-0"
                    disabled={isConnecting}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="join-room-code" className="text-xs font-medium text-zinc-400">
                      Room code
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowScanner(true)}
                      disabled={isConnecting}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:text-emerald-300 transition-colors disabled:opacity-40"
                    >
                      <ScanLine className="w-3.5 h-3.5" />
                      Scan QR
                    </button>
                  </div>
                  <Input
                    id="join-room-code"
                    name="joinRoomCode"
                    placeholder="XXXXXX"
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    maxLength={6}
                    className="h-12 sm:h-11 bg-zinc-950/80 border-white/[0.09] text-white placeholder:text-zinc-700 rounded-lg text-center text-lg tracking-[0.3em] font-mono font-semibold focus-visible:ring-1 focus-visible:ring-emerald-500/50 focus-visible:border-emerald-500/50 focus-visible:ring-offset-0"
                    disabled={isConnecting}
                  />
                </div>
              </div>

              <div className="grid grid-cols-[1fr_auto] gap-2 mt-3">
                <Button
                  onClick={() => handleJoinRoom()}
                  disabled={roomCode.length !== 6 || isConnecting}
                  className="w-full h-11 sm:h-10 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-sm rounded-lg transition-colors disabled:opacity-40"
                >
                  {isConnecting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      {isHandshaking ? 'Exchanging keys...' : 'Connecting...'}
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 mr-2" />
                      Connect securely
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowScanner(true)}
                  disabled={isConnecting}
                  className="h-11 sm:h-10 px-3 bg-zinc-900 border-white/[0.1] hover:bg-zinc-800 text-zinc-200 rounded-lg"
                  aria-label="Scan QR code"
                  title="Scan QR code"
                >
                  <ScanLine className="w-4 h-4 text-emerald-400" />
                </Button>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Honest Feature Strip */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.1 }}
          className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-10"
        >
          {[
            { icon: Lock, title: 'AES-256-GCM', desc: 'Messages, files & screen' },
            { icon: Shield, title: 'ECDH P-384', desc: 'Ephemeral key exchange' },
            { icon: Zap, title: 'HKDF-SHA-256', desc: 'Non-extractable keys' },
            { icon: Globe, title: 'Zero Knowledge', desc: 'Relay sees ciphertext only' },
          ].map(({ icon: Icon, title, desc }) => (
            <div
              key={title}
              className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#111113]/70 border border-white/[0.06]"
            >
              <Icon className="w-4 h-4 text-zinc-400 shrink-0" strokeWidth={1.75} />
              <div className="min-w-0">
                <p className="text-xs font-medium text-zinc-200 truncate">{title}</p>
                <p className="text-[11px] text-zinc-500 truncate">{desc}</p>
              </div>
            </div>
          ))}
        </motion.div>

        {/* Real Telemetry & Network Architecture */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, delay: 0.15 }}
        >
          <InteractiveFeatures />
        </motion.div>

        {/* Footer */}
        <div className="mt-10 pt-6 border-t border-white/[0.06] flex flex-col items-center justify-center gap-1.5 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-emerald-500/80" />
            <span>ECDH P-384 &middot; AES-256-GCM &middot; Zero-Knowledge Relay</span>
          </div>
          <span className="md:hidden text-[11px] text-zinc-600">Built by Vignesh</span>
        </div>
      </div>

      {/* Camera / Image QR Scanner Modal */}
      <QRScannerModal
        open={showScanner}
        onClose={() => setShowScanner(false)}
        onScan={(code) => {
          toast.success(`Scanned room ${code}`);
          handleJoinRoom(code);
        }}
      />
    </div>
  );
}
