'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useStore } from '@/lib/store';
import { CryptoService } from '@/lib/crypto';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MessageList } from '@/components/message-list';
import { FileTransfer } from '@/components/file-transfer';
import {
  Send, Paperclip, MessageSquare, FolderOpen, Settings, X,
  Monitor, ArrowLeft, LogOut, ShieldCheck, Copy, Check, Lock, AlertTriangle, Maximize2, Minimize2
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { debounce } from '@/lib/utils';

const ALLOWED_FILE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
];
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
const CHUNK_SIZE = 128 * 1024; // 128KB plaintext chunk before AES-GCM + base64

export function ChatInterface({
  onBackToDashboard,
  onLogout,
}: {
  onBackToDashboard?: () => void;
  onLogout?: () => void;
}) {
  const [message, setMessage] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isScreenExpanded, setIsScreenExpanded] = useState(false);
  const [canShareScreen, setCanShareScreen] = useState(false);
  const [copiedFingerprint, setCopiedFingerprint] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const screenIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const screenCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    setCanShareScreen(
      typeof navigator !== 'undefined' &&
        typeof navigator.mediaDevices?.getDisplayMedia === 'function'
    );
  }, []);

  const {
    activeTab,
    setActiveTab,
    p2pConnection,
    addMessage,
    updateMessageStatus,
    addFile,
    updateFileStatus,
    updateFileProgress,
    updateFileMeta,
    setFileBlob,
    messages,
    files,
    isRemoteTyping,
    setRemoteTyping,
    screenFrameData,
    setScreenFrameData,
    socket,
    roomCode,
    roomName,
    relayEncryptionKey,
    keyFingerprint,
    keyExchangeState,
    transportMode,
    relayLatencyMs,
  } = useStore();

  const sendTypingIndicator = useRef(
    debounce((isTyping: boolean, sock: any, code: string, p2p: any) => {
      if (p2p?.isConnected()) {
        p2p.sendTyping(isTyping);
      } else if (sock && code) {
        sock.emit('typing', { roomCode: code, isTyping });
      }
    }, 300)
  ).current;

  useEffect(() => {
    if (!socket || !roomCode) return;
    sendTypingIndicator(message.length > 0, socket, roomCode, p2pConnection);
  }, [message, socket, roomCode, p2pConnection, sendTypingIndicator]);

  // Listen for E2E encrypted relay messages, ACKs, typing, files, and screen frames
  useEffect(() => {
    if (!socket || !roomCode) return;

    const incomingFiles = new Map<
      string,
      {
        chunks: Array<{ data: string; iv: string } | undefined>;
        metadata: { name: string; size: number; type: string; totalChunks: number; hash?: string };
        receivedChunks: number;
      }
    >();

    const handleRelayedMessage = async ({ message: relayedMsg, encrypted, iv }: any) => {
      if (!encrypted || !iv || !relayEncryptionKey) {
        addMessage({
          id: relayedMsg?.id || CryptoService.generateId(16),
          content: encrypted
            ? '[Encrypted message — session key unavailable]'
            : '[Rejected unencrypted message]',
          sender: 'remote',
          timestamp: relayedMsg?.timestamp || Date.now(),
          status: 'delivered',
          encrypted: false,
          decryptionError: true,
        });
        return;
      }

      try {
        const msgId = relayedMsg.id || CryptoService.generateId(16);
        const aad = `${roomCode}:msg:${msgId}`;
        const decryptedContent = await CryptoService.decryptText(
          relayedMsg.content,
          relayEncryptionKey,
          iv,
          aad
        );

        addMessage({
          id: msgId,
          content: decryptedContent,
          sender: 'remote',
          timestamp: relayedMsg.timestamp || Date.now(),
          status: 'delivered',
          encrypted: true,
        });

        socket.emit('message-ack', {
          roomCode,
          messageId: msgId,
          status: 'delivered',
        });
      } catch (error) {
        console.error('[E2E] Message decryption/auth failed:', error);
        addMessage({
          id: relayedMsg?.id || CryptoService.generateId(16),
          content: '[Failed to decrypt — ciphertext tampered or key mismatch]',
          sender: 'remote',
          timestamp: relayedMsg?.timestamp || Date.now(),
          status: 'delivered',
          encrypted: false,
          decryptionError: true,
        });
      }
    };

    const handleMessageSent = ({ messageId }: { messageId: string }) => {
      if (messageId) updateMessageStatus(messageId, 'sent');
    };

    const handleMessageAck = ({ messageId, status }: { messageId: string; status: 'delivered' | 'read' }) => {
      if (messageId && (status === 'delivered' || status === 'read')) {
        updateMessageStatus(messageId, status);
      }
    };

    const handleTyping = ({ isTyping }: { isTyping: boolean }) => {
      setRemoteTyping(Boolean(isTyping));
    };

    const handleRelayError = ({ message: errMsg }: { message: string }) => {
      toast.error(errMsg || 'Relay rejected message');
    };

    const handleScreenFrame = async ({ frame, iv }: { frame: string; iv: string }) => {
      if (!relayEncryptionKey || !iv || !frame) return;
      try {
        const aad = `${roomCode}:screen`;
        const plainBytes = await CryptoService.decryptChunk(
          frame,
          relayEncryptionKey,
          iv,
          aad
        );
        const base64 = CryptoService.arrayBufferToBase64(plainBytes.buffer as ArrayBuffer);
        setScreenFrameData(base64);
      } catch (err) {
        console.error('[E2E] Failed to decrypt screen frame:', err);
      }
    };

    const handleScreenShareStart = () => {
      toast('Remote peer started encrypted screen sharing');
    };

    const handleScreenShareStop = () => {
      toast('Remote peer stopped screen sharing');
      setScreenFrameData(null);
    };

    const handleFileStart = async ({ fileId, encryptedMeta, metaIv, totalChunks }: any) => {
      if (!relayEncryptionKey || !encryptedMeta || !metaIv) {
        toast.error('Rejected unencrypted incoming file');
        return;
      }

      try {
        const aad = `${roomCode}:file-meta:${fileId}`;
        const metaJson = await CryptoService.decryptText(
          encryptedMeta,
          relayEncryptionKey,
          metaIv,
          aad
        );
        const metadata = JSON.parse(metaJson) as {
          name: string;
          size: number;
          type: string;
          hash?: string;
        };

        incomingFiles.set(fileId, {
          chunks: new Array(totalChunks),
          metadata: { ...metadata, totalChunks },
          receivedChunks: 0,
        });

        addFile({
          id: fileId,
          name: metadata.name,
          size: metadata.size,
          type: metadata.type,
          status: 'transferring',
          progress: 0,
          direction: 'receiving',
          timestamp: Date.now(),
          encrypted: true,
        });

        toast(`Receiving encrypted file: ${metadata.name}`);
      } catch (error) {
        console.error('[E2E] Failed to decrypt file metadata:', error);
        toast.error('Failed to decrypt incoming file metadata');
      }
    };

    const handleFileChunk = ({ fileId, chunkIndex, data, iv }: any) => {
      const transfer = incomingFiles.get(fileId);
      if (!transfer || !iv || !data) return;

      transfer.chunks[chunkIndex] = { data, iv };
      transfer.receivedChunks++;

      const progress = (transfer.receivedChunks / transfer.metadata.totalChunks) * 100;
      updateFileProgress(fileId, Math.min(progress, 99));
    };

    const handleFileComplete = async ({ fileId, hash }: any) => {
      const transfer = incomingFiles.get(fileId);
      if (!transfer || !relayEncryptionKey) return;

      try {
        const decodedChunks: Uint8Array[] = [];
        let totalSize = 0;

        for (let i = 0; i < transfer.chunks.length; i++) {
          const item = transfer.chunks[i];
          if (!item) throw new Error(`Missing chunk ${i}`);
          const aad = `${roomCode}:file-chunk:${fileId}:${i}`;
          const plainBytes = await CryptoService.decryptChunk(
            item.data,
            relayEncryptionKey,
            item.iv,
            aad
          );
          decodedChunks.push(plainBytes);
          totalSize += plainBytes.length;
        }

        const combined = new Uint8Array(totalSize);
        let offset = 0;
        for (const chunk of decodedChunks) {
          combined.set(chunk, offset);
          offset += chunk.length;
        }

        // Verify SHA-256 integrity hash
        const expectedHash = transfer.metadata.hash || hash;
        let verified = false;
        if (expectedHash) {
          const actualHash = await CryptoService.hashHex(combined.buffer as ArrayBuffer);
          if (!CryptoService.secureCompareStrings(actualHash, expectedHash)) {
            throw new Error('SHA-256 integrity check failed');
          }
          verified = true;
        }

        const blob = new Blob([combined], { type: transfer.metadata.type });
        setFileBlob(fileId, blob);
        updateFileProgress(fileId, 100);
        updateFileStatus(fileId, 'completed');
        updateFileMeta(fileId, { encrypted: true, verified });

        toast.success(
          verified
            ? `Received & verified ${transfer.metadata.name}`
            : `Received ${transfer.metadata.name}`
        );
      } catch (error: any) {
        console.error('[E2E] File decrypt/verify failed:', error);
        updateFileStatus(fileId, 'failed');
        toast.error(error?.message || 'Failed to decrypt or verify received file');
      } finally {
        incomingFiles.delete(fileId);
      }
    };

    socket.on('relay-message', handleRelayedMessage);
    socket.on('relay-message-sent', handleMessageSent);
    socket.on('message-ack', handleMessageAck);
    socket.on('typing', handleTyping);
    socket.on('relay-error', handleRelayError);
    socket.on('screen-frame', handleScreenFrame);
    socket.on('screen-share-start', handleScreenShareStart);
    socket.on('screen-share-stop', handleScreenShareStop);
    socket.on('relay-file-start', handleFileStart);
    socket.on('relay-file-chunk', handleFileChunk);
    socket.on('relay-file-complete', handleFileComplete);

    return () => {
      socket.off('relay-message', handleRelayedMessage);
      socket.off('relay-message-sent', handleMessageSent);
      socket.off('message-ack', handleMessageAck);
      socket.off('typing', handleTyping);
      socket.off('relay-error', handleRelayError);
      socket.off('screen-frame', handleScreenFrame);
      socket.off('screen-share-start', handleScreenShareStart);
      socket.off('screen-share-stop', handleScreenShareStop);
      socket.off('relay-file-start', handleFileStart);
      socket.off('relay-file-chunk', handleFileChunk);
      socket.off('relay-file-complete', handleFileComplete);
    };
  }, [
    socket,
    roomCode,
    relayEncryptionKey,
    addMessage,
    updateMessageStatus,
    setRemoteTyping,
    setScreenFrameData,
    addFile,
    updateFileProgress,
    updateFileStatus,
    updateFileMeta,
    setFileBlob,
  ]);

  // Cleanup screen sharing on unmount
  useEffect(() => {
    return () => {
      if (screenIntervalRef.current) clearInterval(screenIntervalRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // Draw decrypted screen share frame onto canvas
  useEffect(() => {
    if (screenFrameData && screenCanvasRef.current) {
      const canvas = screenCanvasRef.current;
      const ctx = canvas.getContext('2d');
      const img = new Image();
      img.onload = () => {
        canvas.width = img.width;
        canvas.height = img.height;
        ctx?.drawImage(img, 0, 0);
      };
      img.src = `data:image/jpeg;base64,${screenFrameData}`;
    }
  }, [screenFrameData]);

  const handleSendMessage = async () => {
    const text = message.trim();
    if (!text) return;

    const msgId = CryptoService.generateId(16);
    const timestamp = Date.now();

    // Try direct P2P WebRTC only if genuinely connected with negotiated key
    if (p2pConnection && p2pConnection.isConnected() && p2pConnection.hasEncryptionKey()) {
      addMessage({
        id: msgId,
        content: text,
        sender: 'local',
        timestamp,
        status: 'sending',
        encrypted: true,
      });
      try {
        await p2pConnection.sendMessage(text);
        updateMessageStatus(msgId, 'sent');
        setMessage('');
        sendTypingIndicator(false, socket, roomCode, p2pConnection);
        return;
      } catch (error) {
        updateMessageStatus(msgId, 'failed');
        toast.error('Failed to send encrypted P2P message');
        return;
      }
    }

    // Fail-closed E2EE relay path
    if (!socket || !roomCode) {
      toast.error('Not connected to an encrypted room');
      return;
    }

    if (!relayEncryptionKey) {
      toast.error('E2E key exchange incomplete — refusing to send plaintext');
      return;
    }

    addMessage({
      id: msgId,
      content: text,
      sender: 'local',
      timestamp,
      status: 'sending',
      encrypted: true,
    });

    try {
      const aad = `${roomCode}:msg:${msgId}`;
      const encrypted = await CryptoService.encryptText(text, relayEncryptionKey, aad);

      socket.emit('relay-message', {
        roomCode,
        message: {
          id: msgId,
          content: encrypted.encrypted,
          timestamp,
        },
        encrypted: true,
        iv: encrypted.iv,
      });

      setMessage('');
      sendTypingIndicator(false, socket, roomCode, p2pConnection);
    } catch (error) {
      console.error('[E2E] Failed to encrypt message:', error);
      updateMessageStatus(msgId, 'failed');
      toast.error('Encryption failed — message was not sent');
    }
  };

  const sendEncryptedFile = useCallback(
    async (file: File) => {
      if (!ALLOWED_FILE_TYPES.includes(file.type)) {
        toast.error('Unsupported file type (allowed: images, PDF, TXT)');
        return;
      }

      if (file.size > MAX_FILE_SIZE) {
        toast.error('File size must be less than 50MB');
        return;
      }

      if (!socket || !roomCode) {
        toast.error('Not connected to room');
        return;
      }

      if (!relayEncryptionKey) {
        toast.error('E2E key exchange incomplete — refusing to send unencrypted file');
        return;
      }

      const transferId = CryptoService.generateId(16);
      addFile({
        id: transferId,
        name: file.name,
        size: file.size,
        type: file.type,
        status: 'transferring',
        progress: 0,
        direction: 'sending',
        timestamp: Date.now(),
        encrypted: true,
      });

      try {
        const buffer = await file.arrayBuffer();
        const plainBytes = new Uint8Array(buffer);
        const fileHash = await CryptoService.hashHex(buffer);
        const totalChunks = Math.max(1, Math.ceil(plainBytes.byteLength / CHUNK_SIZE));

        // Encrypt metadata (filename, size, type, SHA-256 hash)
        const metaPayload = JSON.stringify({
          name: file.name,
          size: file.size,
          type: file.type,
          hash: fileHash,
        });
        const encryptedMeta = await CryptoService.encryptText(
          metaPayload,
          relayEncryptionKey,
          `${roomCode}:file-meta:${transferId}`
        );

        socket.emit('relay-file-start', {
          roomCode,
          fileId: transferId,
          encryptedMeta: encryptedMeta.encrypted,
          metaIv: encryptedMeta.iv,
          totalChunks,
        });

        for (let i = 0; i < totalChunks; i++) {
          const start = i * CHUNK_SIZE;
          const end = Math.min(start + CHUNK_SIZE, plainBytes.byteLength);
          const slice = plainBytes.subarray(start, end);
          const encChunk = await CryptoService.encryptChunk(
            slice,
            relayEncryptionKey,
            `${roomCode}:file-chunk:${transferId}:${i}`
          );

          socket.emit('relay-file-chunk', {
            roomCode,
            fileId: transferId,
            chunkIndex: i,
            totalChunks,
            data: encChunk.encrypted,
            iv: encChunk.iv,
          });

          const progress = ((i + 1) / totalChunks) * 100;
          updateFileProgress(transferId, Math.min(progress, 99));
          await new Promise((resolve) => setTimeout(resolve, 10));
        }

        socket.emit('relay-file-complete', {
          roomCode,
          fileId: transferId,
          hash: fileHash,
        });

        updateFileProgress(transferId, 100);
        updateFileStatus(transferId, 'completed');
        updateFileMeta(transferId, { encrypted: true, verified: true });
        toast.success(`Encrypted & sent ${file.name}`);
      } catch (error) {
        console.error('[E2E] File encryption/send error:', error);
        updateFileStatus(transferId, 'failed');
        toast.error('Failed to encrypt and send file');
      }
    },
    [socket, roomCode, relayEncryptionKey, addFile, updateFileProgress, updateFileStatus, updateFileMeta]
  );

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await sendEncryptedFile(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) await sendEncryptedFile(file);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      if (screenIntervalRef.current) {
        clearInterval(screenIntervalRef.current);
        screenIntervalRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (socket && roomCode) {
        socket.emit('screen-share-stop', { roomCode });
      }
      setIsScreenSharing(false);
      setScreenFrameData(null);
      toast.success('Screen sharing stopped');
      return;
    }

    if (!relayEncryptionKey) {
      toast.error('E2E key exchange incomplete — refusing to share screen unencrypted');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 10, max: 15 },
        },
      });
      streamRef.current = stream;

      if (socket && roomCode) {
        socket.emit('screen-share-start', { roomCode });

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { alpha: false });
        const video = document.createElement('video');
        video.srcObject = stream;
        await video.play();

        let busy = false;
        const captureFrame = async () => {
          if (busy || !streamRef.current || !ctx || !relayEncryptionKey) return;
          busy = true;
          try {
            const scale = Math.min(1, 960 / (video.videoWidth || 960));
            canvas.width = Math.round((video.videoWidth || 960) * scale);
            canvas.height = Math.round((video.videoHeight || 540) * scale);
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

            const blob = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob(resolve, 'image/jpeg', 0.55)
            );
            if (!blob) return;
            const buf = new Uint8Array(await blob.arrayBuffer());
            const encrypted = await CryptoService.encryptChunk(
              buf,
              relayEncryptionKey,
              `${roomCode}:screen`
            );
            socket.emit('screen-frame', {
              roomCode,
              frame: encrypted.encrypted,
              iv: encrypted.iv,
            });
          } catch (err) {
            console.error('[E2E] Screen frame encryption error:', err);
          } finally {
            busy = false;
          }
        };

        screenIntervalRef.current = setInterval(captureFrame, 250); // ~4 FPS encrypted

        stream.getVideoTracks()[0].onended = () => {
          if (screenIntervalRef.current) {
            clearInterval(screenIntervalRef.current);
            screenIntervalRef.current = null;
          }
          streamRef.current = null;
          setIsScreenSharing(false);
          setScreenFrameData(null);
          socket.emit('screen-share-stop', { roomCode });
        };
      }

      setIsScreenSharing(true);
      toast.success('Encrypted screen sharing started');
    } catch (error) {
      toast.error('Failed to start screen share');
      console.error('Screen share error:', error);
    }
  };

  const handleCopyFingerprint = async () => {
    if (!keyFingerprint) return;
    try {
      await navigator.clipboard.writeText(keyFingerprint);
      setCopiedFingerprint(true);
      toast.success('Safety number copied');
      setTimeout(() => setCopiedFingerprint(false), 2000);
    } catch {
      toast.error('Failed to copy safety number');
    }
  };

  const hasVerifiedKey = keyExchangeState === 'verified' && Boolean(relayEncryptionKey);
  const transportLabel =
    transportMode === 'p2p-webrtc'
      ? 'Direct WebRTC P2P'
      : transportMode === 'relay-e2ee'
        ? 'Zero-Knowledge Relay (E2EE)'
        : 'Disconnected';

  return (
    <div className="h-[100dvh] flex flex-col bg-[#09090b] text-zinc-100 overflow-hidden overscroll-none">
      {/* Top Bar */}
      <div className="bg-[#111113] border-b border-white/[0.08] px-3 sm:px-5 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onBackToDashboard && (
              <button
                onClick={onBackToDashboard}
                className="p-2 hover:bg-zinc-800 rounded-lg transition-colors shrink-0 text-zinc-400 hover:text-white"
                aria-label="Back"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="w-9 h-9 bg-zinc-900 border border-white/[0.1] rounded-xl flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4 text-blue-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-semibold truncate text-white">
                {roomName || `Room ${roomCode}`}
              </h1>
              <div className="flex items-center gap-2 text-xs">
                {hasVerifiedKey ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="text-emerald-400 font-medium truncate">
                      E2E Encrypted · ECDH P-384
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="text-amber-400 font-medium truncate">
                      Key exchange pending
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {keyFingerprint && (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 border border-white/[0.08] hover:border-white/[0.16] text-[11px] font-mono text-zinc-300 transition-colors"
                title="Click to inspect safety number"
              >
                <Lock className="w-3 h-3 text-emerald-400" />
                <span>{keyFingerprint.slice(0, 9)}...</span>
              </button>
            )}
            {onLogout && (
              <button
                onClick={onLogout}
                className="p-2 hover:bg-red-500/10 rounded-lg transition-colors text-zinc-400 hover:text-red-400"
                title="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden relative">
        <div className="max-w-4xl mx-auto h-full flex flex-col px-3 sm:px-5">
          {/* Encrypted Screen Share Viewer */}
          {screenFrameData && (
            <div
              className={
                isScreenExpanded
                  ? 'fixed inset-0 z-50 bg-black/95 flex flex-col p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]'
                  : 'mt-2 bg-[#111113] border border-white/[0.12] rounded-xl p-2 shrink-0'
              }
            >
              <div className="flex items-center justify-between px-1 mb-1.5 shrink-0">
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
                  <Lock className="w-3 h-3" />
                  Encrypted screen share
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setIsScreenExpanded((v) => !v)}
                    className="text-zinc-400 hover:text-white p-1.5 rounded-lg hover:bg-zinc-800 transition-colors"
                    aria-label={isScreenExpanded ? 'Exit fullscreen' : 'Expand screen share'}
                  >
                    {isScreenExpanded ? (
                      <Minimize2 className="w-4 h-4" />
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsScreenExpanded(false);
                      setScreenFrameData(null);
                    }}
                    className="text-zinc-400 hover:text-white p-1.5 rounded-lg hover:bg-zinc-800 transition-colors"
                    aria-label="Close screen share"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div
                className={
                  isScreenExpanded
                    ? 'flex-1 flex items-center justify-center overflow-hidden'
                    : 'max-h-[32dvh] overflow-hidden rounded-lg bg-black flex items-center justify-center'
                }
              >
                <canvas
                  ref={screenCanvasRef}
                  className={
                    isScreenExpanded
                      ? 'max-w-full max-h-full object-contain rounded-lg'
                      : 'max-w-full max-h-[32dvh] object-contain rounded-lg'
                  }
                />
              </div>
            </div>
          )}

          {/* Tab Navigation */}
          <div className="flex gap-1.5 py-2.5 border-b border-white/[0.06] shrink-0">
            {[
              { id: 'chat', icon: MessageSquare, label: 'Chat', count: messages.length },
              { id: 'files', icon: FolderOpen, label: 'Files', count: files.length },
              { id: 'settings', icon: Settings, label: 'Security' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-colors text-xs sm:text-sm font-medium ${
                  activeTab === tab.id
                    ? 'bg-zinc-800 text-white border border-white/[0.08]'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                }`}
              >
                <tab.icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {tab.count !== undefined && tab.count > 0 && (
                  <span className="bg-zinc-700 text-zinc-200 text-[11px] px-1.5 py-0.2 rounded-full font-mono">
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Content */}
          <div
            className="flex-1 overflow-hidden relative"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setIsDragging(false);
            }}
            onDrop={handleDrop}
          >
            <AnimatePresence mode="wait">
              {activeTab === 'chat' && (
                <motion.div
                  key="chat"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="h-full"
                >
                  <MessageList />
                </motion.div>
              )}

              {activeTab === 'files' && (
                <motion.div
                  key="files"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="h-full"
                >
                  <FileTransfer />
                </motion.div>
              )}

              {activeTab === 'settings' && (
                <motion.div
                  key="settings"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="h-full overflow-y-auto py-4"
                >
                  <div className="bg-[#111113] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck className="w-5 h-5 text-emerald-400" />
                      <h3 className="text-base font-semibold text-white">Session Security</h3>
                    </div>

                    {/* Safety Number / Fingerprint */}
                    <div className="p-4 rounded-xl bg-zinc-950/80 border border-white/[0.08] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium text-zinc-300">
                          Safety Number (SHA-256)
                        </p>
                        <Button
                          onClick={handleCopyFingerprint}
                          variant="outline"
                          size="sm"
                          disabled={!keyFingerprint}
                          className="h-7 px-2.5 bg-zinc-900 border-white/[0.1] hover:bg-zinc-800 text-zinc-200 text-xs"
                        >
                          {copiedFingerprint ? (
                            <>
                              <Check className="w-3 h-3 mr-1 text-emerald-400" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3 mr-1" />
                              Copy
                            </>
                          )}
                        </Button>
                      </div>
                      <p className="font-mono text-base sm:text-lg tracking-wider text-emerald-400 break-all">
                        {keyFingerprint || 'Awaiting key exchange...'}
                      </p>
                      <p className="text-xs text-zinc-500 leading-relaxed">
                        Compare this code with your peer over a trusted channel (call or in person).
                        If both codes match, no one — including the relay server — can intercept your session.
                      </p>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3 text-sm">
                      <div className="p-3.5 rounded-xl bg-zinc-950/60 border border-white/[0.06]">
                        <p className="text-xs text-zinc-500 mb-1">Key Exchange</p>
                        <p className="font-medium text-zinc-100">ECDH P-384 + HKDF-SHA-256</p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-zinc-950/60 border border-white/[0.06]">
                        <p className="text-xs text-zinc-500 mb-1">Payload Cipher</p>
                        <p className="font-medium text-zinc-100">AES-256-GCM (AAD + 96-bit IV)</p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-zinc-950/60 border border-white/[0.06]">
                        <p className="text-xs text-zinc-500 mb-1">Active Transport</p>
                        <p className="font-medium text-zinc-100">{transportLabel}</p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-zinc-950/60 border border-white/[0.06]">
                        <p className="text-xs text-zinc-500 mb-1">Relay RTT</p>
                        <p className="font-medium font-mono text-zinc-100">
                          {relayLatencyMs !== null ? `${relayLatencyMs} ms` : 'Measuring...'}
                        </p>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-white/[0.06]">
                      <Button
                        onClick={toggleScreenShare}
                        className={`w-full h-10 text-sm font-medium rounded-lg ${
                          isScreenSharing
                            ? 'bg-red-500/15 border border-red-500/40 text-red-300 hover:bg-red-500/25'
                            : 'bg-white hover:bg-zinc-200 text-zinc-950'
                        }`}
                      >
                        <Monitor className="w-4 h-4 mr-2" />
                        {isScreenSharing ? 'Stop Encrypted Screen Share' : 'Start Encrypted Screen Share'}
                      </Button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Drag & Drop Overlay */}
            <AnimatePresence>
              {isDragging && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 bg-[#09090b]/85 backdrop-blur-sm border-2 border-dashed border-blue-500/60 rounded-xl flex items-center justify-center z-50 m-2"
                >
                  <div className="text-center px-4">
                    <FolderOpen className="w-10 h-10 text-blue-400 mx-auto mb-3" />
                    <p className="text-white text-base font-medium">Drop file to encrypt &amp; send</p>
                    <p className="text-zinc-400 text-xs mt-1">Max 50MB · AES-256-GCM encrypted</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Input Bar */}
          {activeTab === 'chat' && (
            <div className="pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-white/[0.06] shrink-0 bg-[#09090b]">
              {isRemoteTyping && (
                <p className="text-xs text-zinc-400 mb-2">Peer is typing...</p>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileSelect}
                  accept={ALLOWED_FILE_TYPES.join(',')}
                  className="hidden"
                />
                <Button
                  onClick={() => fileInputRef.current?.click()}
                  variant="outline"
                  size="icon"
                  disabled={!hasVerifiedKey}
                  className="border-white/[0.09] bg-[#111113] text-zinc-300 hover:bg-zinc-800 hover:text-white shrink-0 h-11 w-11 sm:h-10 sm:w-10 rounded-lg"
                  title="Send encrypted file"
                  aria-label="Send encrypted file"
                >
                  <Paperclip className="w-4 h-4" />
                </Button>
                {canShareScreen && (
                  <Button
                    onClick={toggleScreenShare}
                    variant="outline"
                    size="icon"
                    disabled={!hasVerifiedKey}
                    className={`shrink-0 h-11 w-11 sm:h-10 sm:w-10 rounded-lg ${
                      isScreenSharing
                        ? 'border-red-500/50 bg-red-500/15 text-red-400 hover:bg-red-500/25'
                        : 'border-white/[0.09] bg-[#111113] text-zinc-300 hover:bg-zinc-800 hover:text-white'
                    }`}
                    title={isScreenSharing ? 'Stop screen share' : 'Start encrypted screen share'}
                    aria-label={isScreenSharing ? 'Stop screen share' : 'Start encrypted screen share'}
                  >
                    <Monitor className="w-4 h-4" />
                  </Button>
                )}
                <Input
                  id="chat-message-input"
                  name="message"
                  placeholder={
                    hasVerifiedKey ? 'Write an encrypted message...' : 'Waiting for E2E key exchange...'
                  }
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  onKeyDown={handleKeyPress}
                  disabled={!hasVerifiedKey}
                  className="bg-[#111113] border-white/[0.09] text-white placeholder:text-zinc-500 focus-visible:ring-1 focus-visible:ring-blue-500/60 focus-visible:border-blue-500/60 focus-visible:ring-offset-0 rounded-lg h-11 sm:h-10 text-base sm:text-sm"
                />
                <Button
                  onClick={handleSendMessage}
                  disabled={!message.trim() || !hasVerifiedKey}
                  className="bg-white hover:bg-zinc-200 text-zinc-950 shrink-0 h-11 w-11 sm:h-10 sm:w-10 rounded-lg disabled:opacity-40"
                  size="icon"
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
