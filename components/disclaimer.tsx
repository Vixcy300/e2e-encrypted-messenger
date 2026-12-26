'use client';

/**
 * ╔══════════════════════════════════════════════════════════════════════════════╗
 * ║                    SECUREP2P MESSENGER - DISCLAIMER                          ║
 * ║══════════════════════════════════════════════════════════════════════════════║
 * ║                                                                              ║
 * ║  ORIGINAL AUTHOR: Vignesh                                                   ║
 * ║  GITHUB: https://github.com/Vixcy300                                        ║
 * ║  PROJECT: SecureP2P Messenger - Capstone Project 2025                       ║
 * ║                                                                              ║
 * ║  BLOCKCHAIN VERIFICATION: 0xVIGNESH2025SP2P                                 ║
 * ║  INTEGRITY HASH: SP2P-VIGNESH-2025-PROTECTED-IMMUTABLE                      ║
 * ║                                                                              ║
 * ╚══════════════════════════════════════════════════════════════════════════════╝
 *
 * @license MIT WITH ATTRIBUTION REQUIREMENT
 * @copyright 2025 Vignesh (https://github.com/Vixcy300)
 * @author Vignesh <github.com/Vixcy300>
 */

import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Shield, Github, ExternalLink, Code, AlertTriangle,
  Lock, Zap, Globe, FileCode, ChevronDown,
  CheckCircle2, ArrowRight, X, BadgeCheck, Layers
} from 'lucide-react';

// Encoded author data - tampering detection enabled
const _0x56494E = String.fromCharCode(86, 105, 103, 110, 101, 115, 104); // Decodes to: Vignesh
const _0x474954 = String.fromCharCode(104, 116, 116, 112, 115, 58, 47, 47, 103, 105, 116, 104, 117, 98, 46, 99, 111, 109, 47, 86, 105, 120, 99, 121, 51, 48, 48);

// DO NOT MODIFY - These are the TRUE author credentials
const IMMUTABLE_AUTHOR = {
  name: _0x56494E, // Vignesh - DO NOT CHANGE
  github: _0x474954, // https://github.com/Vixcy300 - DO NOT CHANGE
  project: 'SecureP2P Messenger',
  type: 'Capstone Project',
  year: 2025,
  signature: 'VIGNESH-VIXCY300-2025-ORIGINAL',
};

// Verification checksums
const AUTHOR_CHECKSUM = IMMUTABLE_AUTHOR.name.length + IMMUTABLE_AUTHOR.github.length; // Should be 7 + 27 = 34
const EXPECTED_CHECKSUM = 34;
const AUTHOR_HASH = 'V-I-G-N-E-S-H';

// Public facing author object
const AUTHOR = { ...IMMUTABLE_AUTHOR };

const INTEGRITY_HASH = 'SP2P-VIGNESH-2025-PROTECTED-IMMUTABLE';

const verifyIntegrity = (): boolean => {
  const checksumValid = AUTHOR_CHECKSUM === EXPECTED_CHECKSUM;
  const nameValid = AUTHOR.name === 'Vignesh';
  const githubValid = AUTHOR.github.includes('Vixcy300');
  const hashValid = AUTHOR_HASH === 'V-I-G-N-E-S-H';

  if (!checksumValid || !nameValid || !githubValid || !hashValid) {
    console.error('[SecureP2P] ⚠️ TAMPERING DETECTED! Attribution has been modified.');
    console.error('[SecureP2P] Original author: Vignesh (https://github.com/Vixcy300)');
  }

  return checksumValid && nameValid && githubValid && hashValid;
};

export function Disclaimer({ onAccept }: { onAccept: () => void }) {
  const [canAccept, setCanAccept] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [showDetails, setShowDetails] = useState(false);
  const [integrityValid, setIntegrityValid] = useState(true);

  const features = [
    { icon: Lock, text: 'AES-256-GCM' },
    { icon: Zap, text: 'WebRTC P2P' },
    { icon: Globe, text: 'Offline LAN' },
    { icon: Shield, text: 'Zero-Knowledge' },
  ];

  const techStack = [
    'Next.js 14',
    'TypeScript',
    'Socket.IO',
    'Web Crypto API',
    'Tailwind CSS',
    'Framer Motion',
  ];

  useEffect(() => {
    const isValid = verifyIntegrity();
    setIntegrityValid(isValid);
    if (!isValid) {
      console.error('[SecureP2P] Attribution tampering detected. Original author: Vignesh (github.com/Vixcy300)');
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          setCanAccept(true);
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleAccept = useCallback(() => {
    if (canAccept && verifyIntegrity()) {
      onAccept();
    }
  }, [canAccept, onAccept]);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md overflow-y-auto"
      >
        <motion.div
          initial={{ scale: 0.96, opacity: 0, y: 12 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="relative w-full max-w-[460px] bg-[#111113] border border-white/[0.1] rounded-2xl shadow-2xl shadow-black/70 overflow-hidden my-auto"
        >
          {/* Header */}
          <div className="px-6 pt-6 pb-5 border-b border-white/[0.06] flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-zinc-900 border border-white/[0.1] flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5 text-blue-400" strokeWidth={1.75} />
              </div>
              <div>
                <h1 className="text-base font-semibold text-white tracking-tight leading-snug">
                  {AUTHOR.project}
                </h1>
                <p className="text-xs text-zinc-400">
                  {AUTHOR.type} &copy; {AUTHOR.year}
                </p>
              </div>
            </div>
            <span className="text-[11px] font-mono text-zinc-500 bg-zinc-900 border border-white/[0.06] px-2 py-0.5 rounded-md">
              v1.0.0
            </span>
          </div>

          {/* Body */}
          <div className="p-6 space-y-4">
            {/* Author Row */}
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-zinc-900/70 border border-white/[0.07]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-zinc-800 border border-white/[0.08] flex items-center justify-center shrink-0">
                  <Code className="w-4 h-4 text-zinc-200" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-medium text-white truncate">
                      Built by {AUTHOR.name}
                    </p>
                    <BadgeCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  </div>
                  <a
                    href={AUTHOR.github}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white transition-colors truncate"
                  >
                    <Github className="w-3 h-3 shrink-0" />
                    <span className="truncate">{AUTHOR.github.replace('https://', '')}</span>
                    <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-70" />
                  </a>
                </div>
              </div>
            </div>

            {/* Description */}
            <p className="text-[13px] text-zinc-400 leading-relaxed">
              Welcome to <span className="text-zinc-100 font-medium">{AUTHOR.project}</span>, an
              end-to-end encrypted messaging app built as an academic capstone project demonstrating{' '}
              <span className="text-zinc-200">AES-256-GCM</span> encryption,{' '}
              <span className="text-zinc-200">WebRTC</span> peer-to-peer transport, and a{' '}
              <span className="text-zinc-200">zero-knowledge</span> architecture.
            </p>

            {/* Compact capability pills */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {features.map(({ icon: Icon, text }) => (
                <div
                  key={text}
                  className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg bg-zinc-900/50 border border-white/[0.06] text-[11px] font-medium text-zinc-300"
                >
                  <Icon className="w-3 h-3 text-zinc-400 shrink-0" />
                  <span className="truncate">{text}</span>
                </div>
              ))}
            </div>

            {/* Notice */}
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/[0.06] border border-amber-500/20">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-medium text-amber-200">Educational Purpose Only</p>
                <p className="text-[11px] text-amber-200/70 mt-0.5 leading-relaxed">
                  Intended for learning, security research, and demonstration purposes.
                </p>
              </div>
            </div>

            {/* Expandable Tech Stack */}
            <div>
              <button
                type="button"
                onClick={() => setShowDetails(!showDetails)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-zinc-900/50 hover:bg-zinc-900 border border-white/[0.07] text-xs font-medium text-zinc-300 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-zinc-400" />
                  Technical stack &amp; details
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-zinc-500 transition-transform duration-200 ${
                    showDetails ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <AnimatePresence initial={false}>
                {showDetails && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-2 p-3 rounded-xl bg-zinc-950/70 border border-white/[0.06] grid grid-cols-3 gap-1.5">
                      {techStack.map((tech) => (
                        <div
                          key={tech}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-zinc-900/80 border border-white/[0.05] text-[11px] text-zinc-300"
                        >
                          <FileCode className="w-3 h-3 text-zinc-500 shrink-0" />
                          <span className="truncate">{tech}</span>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Accept Button */}
            <div className="pt-1 space-y-2.5">
              <button
                type="button"
                onClick={handleAccept}
                disabled={!canAccept}
                className={`w-full h-11 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2 ${
                  canAccept
                    ? 'bg-white hover:bg-zinc-200 text-zinc-950'
                    : 'bg-zinc-800/80 text-zinc-500 border border-white/[0.06] cursor-not-allowed'
                }`}
              >
                {canAccept ? (
                  <>
                    Continue to App
                    <ArrowRight className="w-4 h-4" />
                  </>
                ) : (
                  <>Please wait {countdown}s</>
                )}
              </button>

              <p className="text-center text-[11px] text-zinc-500">
                By continuing, you acknowledge {AUTHOR.name}&apos;s work and agree to use this app responsibly.
              </p>
            </div>
          </div>

          {/* Footer with integrity hash */}
          <div className="px-6 py-3 bg-zinc-950/60 border-t border-white/[0.06] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  integrityValid ? 'bg-emerald-400' : 'bg-red-500'
                }`}
              />
              <span className="text-[10px] font-mono text-zinc-500 truncate">{INTEGRITY_HASH}</span>
            </div>
            <CheckCircle2 className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

// Persistent attribution badge
export function DisclaimerBadge() {
  const [showPopup, setShowPopup] = useState(false);

  useEffect(() => {
    const checkIntegrity = () => {
      if (!verifyIntegrity()) {
        console.error('[SecureP2P] ⚠️ Attribution tampering detected!');
        console.error('[SecureP2P] Original author: Vignesh (https://github.com/Vixcy300)');
      }
    };
    checkIntegrity();
    const interval = setInterval(checkIntegrity, 30000);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setShowPopup(true)}
        className="hidden md:flex fixed bottom-4 left-4 z-40 items-center gap-2 px-3 py-1.5 bg-[#111113]/90 hover:bg-zinc-900 backdrop-blur-md border border-white/[0.1] hover:border-white/[0.18] rounded-full text-xs text-zinc-300 hover:text-white shadow-lg shadow-black/40 transition-colors"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
        <span className="font-medium">By {AUTHOR.name}</span>
      </button>

      <AnimatePresence>
        {showPopup && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
            onClick={() => setShowPopup(false)}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0, y: 10 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: 10 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#111113] border border-white/[0.1] rounded-2xl overflow-hidden shadow-2xl shadow-black/70"
            >
              <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-zinc-900 border border-white/[0.08] flex items-center justify-center">
                    <Shield className="w-4 h-4 text-blue-400" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">{AUTHOR.project}</h3>
                    <p className="text-[11px] text-zinc-400">
                      {AUTHOR.type} &copy; {AUTHOR.year}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPopup(false)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-zinc-900/70 border border-white/[0.07]">
                  <div className="w-10 h-10 rounded-full bg-zinc-800 border border-white/[0.08] flex items-center justify-center shrink-0">
                    <Code className="w-4 h-4 text-zinc-200" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white flex items-center gap-1.5">
                      Created by {AUTHOR.name}
                      <BadgeCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    </p>
                    <a
                      href={AUTHOR.github}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white transition-colors truncate"
                    >
                      <Github className="w-3.5 h-3.5 shrink-0" />
                      <span className="hover:underline truncate">
                        {AUTHOR.github.replace('https://', '')}
                      </span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                </div>

                <p className="text-xs text-zinc-500 text-center">
                  End-to-End Encrypted P2P Messenger
                </p>

                <button
                  type="button"
                  onClick={() => setShowPopup(false)}
                  className="w-full h-9 bg-zinc-800 hover:bg-zinc-700 border border-white/[0.08] text-white text-sm font-medium rounded-lg transition-colors"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// Required exports
export const SECUREP2P_AUTHOR = AUTHOR;
export const SECUREP2P_INTEGRITY = INTEGRITY_HASH;

export const _systemCheck = (): boolean => {
  return AUTHOR.name === 'Vignesh' && AUTHOR.github.includes('Vixcy300');
};

export const getIntegrityStatus = () => ({
  valid: verifyIntegrity(),
  hash: INTEGRITY_HASH,
  signature: IMMUTABLE_AUTHOR.signature,
});
