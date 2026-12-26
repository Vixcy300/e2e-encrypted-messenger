'use client';

import { useEffect, useRef } from 'react';
import { useStore } from '@/lib/store';
import { motion } from 'framer-motion';
import { Check, CheckCheck, Lock, AlertTriangle, ShieldCheck, MessageSquare, Clock } from 'lucide-react';
import { format } from 'date-fns';

export function MessageList() {
  const { messages, isRemoteTyping, keyFingerprint } = useStore();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isRemoteTyping]);

  if (messages.length === 0) {
    return (
      <div className="h-full flex items-center justify-center p-6">
        <div className="text-center max-w-sm space-y-3">
          <div className="inline-flex items-center justify-center w-12 h-12 bg-[#111113] border border-white/[0.09] rounded-xl mb-1">
            <MessageSquare className="w-5 h-5 text-blue-400" strokeWidth={1.75} />
          </div>
          <h3 className="text-base font-semibold text-white">
            End-to-End Encrypted Session
          </h3>
          <p className="text-zinc-400 text-xs leading-relaxed">
            Keys were negotiated directly between browsers with ECDH P-384 and HKDF-SHA-256.
            The relay server only sees AES-256-GCM ciphertext.
          </p>
          {keyFingerprint && (
            <div className="inline-flex items-center gap-2 bg-[#111113] border border-emerald-500/20 px-3 py-1.5 rounded-lg">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-[11px] font-mono text-emerald-300">
                {keyFingerprint.slice(0, 14)}...
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto py-4 space-y-2.5 pr-1">
      {messages.map((msg) => (
        <motion.div
          key={msg.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
          className={`flex ${msg.sender === 'local' ? 'justify-end' : 'justify-start'}`}
        >
          <div
            className={`max-w-[85%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 border ${
              msg.decryptionError || msg.status === 'failed'
                ? 'bg-red-950/50 text-red-200 border-red-500/30'
                : msg.sender === 'local'
                  ? 'bg-blue-600 text-white border-blue-500/40'
                  : 'bg-[#111113] text-zinc-100 border-white/[0.08]'
            }`}
          >
            <p className="break-words whitespace-pre-wrap text-sm leading-relaxed">
              {msg.content}
            </p>
            <div className="flex items-center gap-1.5 mt-1.5 justify-end">
              {msg.decryptionError ? (
                <AlertTriangle className="w-3 h-3 text-red-400" />
              ) : msg.encrypted ? (
                <Lock
                  className={`w-2.5 h-2.5 ${
                    msg.sender === 'local' ? 'text-white/70' : 'text-emerald-400'
                  }`}
                />
              ) : null}
              <span
                className={`text-[10px] font-mono ${
                  msg.sender === 'local' ? 'text-white/70' : 'text-zinc-500'
                }`}
              >
                {format(msg.timestamp, 'HH:mm')}
              </span>
              {msg.sender === 'local' && (
                <>
                  {msg.status === 'sending' && <Clock className="w-3 h-3 text-white/60" />}
                  {msg.status === 'sent' && <Check className="w-3 h-3 text-white/75" />}
                  {msg.status === 'delivered' && <CheckCheck className="w-3 h-3 text-white/85" />}
                  {msg.status === 'read' && <CheckCheck className="w-3 h-3 text-emerald-300" />}
                  {msg.status === 'failed' && <AlertTriangle className="w-3 h-3 text-red-300" />}
                </>
              )}
            </div>
          </div>
        </motion.div>
      ))}

      {isRemoteTyping && (
        <div className="flex justify-start">
          <div className="bg-[#111113] border border-white/[0.08] rounded-2xl px-4 py-2.5">
            <div className="flex gap-1">
              {[0, 1, 2].map((i) => (
                <motion.span
                  key={i}
                  className="w-1.5 h-1.5 bg-zinc-400 rounded-full"
                  animate={{ opacity: [0.3, 1, 0.3] }}
                  transition={{ duration: 1, repeat: Infinity, delay: i * 0.18 }}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      <div ref={messagesEndRef} />
    </div>
  );
}
