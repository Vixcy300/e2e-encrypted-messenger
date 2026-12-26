'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Shield, Eye, EyeOff, ArrowRight, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import toast from 'react-hot-toast';

interface DramaticLoginProps {
  onLogin: (username: string, sessionData: any) => void;
}

const SIGNALING_SERVER =
  process.env.NEXT_PUBLIC_SIGNALING_SERVER || 'http://localhost:3001';

const APP_SPECS = [
  { label: 'Encryption', value: 'AES-256-GCM (client-side)' },
  { label: 'Transport', value: 'Direct peer-to-peer' },
  { label: 'Storage', value: 'Local only · No message logs' },
];

export function DramaticLogin({ onLogin }: DramaticLoginProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const getPasswordStrength = (pwd: string) => {
    let score = 0;
    if (pwd.length >= 8) score++;
    if (/[a-z]/.test(pwd)) score++;
    if (/[A-Z]/.test(pwd)) score++;
    if (/[0-9]/.test(pwd)) score++;
    if (/[^a-zA-Z0-9]/.test(pwd)) score++;
    return score;
  };

  const passwordStrength = getPasswordStrength(password);
  const strengthLabel =
    passwordStrength <= 2 ? 'Weak' : passwordStrength === 3 ? 'Fair' : passwordStrength === 4 ? 'Strong' : 'Very strong';
  const strengthColor =
    passwordStrength <= 2
      ? 'bg-red-500'
      : passwordStrength === 3
        ? 'bg-amber-400'
        : passwordStrength === 4
          ? 'bg-emerald-400'
          : 'bg-emerald-500';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const cleanUsername = username.trim();
    if (!cleanUsername) {
      toast.error('Please enter a username');
      return;
    }

    if (!/^[a-zA-Z0-9_-]{3,20}$/.test(cleanUsername)) {
      toast.error('Username must be 3–20 characters (letters, numbers, _ or -)');
      return;
    }

    if (!password) {
      toast.error('Please enter a password');
      return;
    }

    if (mode === 'register') {
      if (password.length < 8 || password.length > 128) {
        toast.error('Password must be between 8 and 128 characters');
        return;
      }
      if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
        toast.error('Password must include uppercase, lowercase, and a number');
        return;
      }
      if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        toast.error('Please enter a valid email address');
        return;
      }
      if (password !== confirmPassword) {
        toast.error('Passwords do not match');
        return;
      }
    }

    setIsLoading(true);

    try {
      const endpoint =
        mode === 'login'
          ? `${SIGNALING_SERVER}/api/auth/login`
          : `${SIGNALING_SERVER}/api/auth/register`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: username.trim(),
          password,
          email: email.trim() || undefined,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      const data = await response.json();

      if (!response.ok) {
        toast.error(data.error || 'Authentication failed');
        return;
      }

      const sessionData = {
        username: data.user.username,
        token: data.token,
        userId: data.user.id,
        email: data.user.email,
        timestamp: Date.now(),
      };

      sessionStorage.setItem('securep2p_token', data.token);
      localStorage.setItem(
        'securep2p_user',
        JSON.stringify({
          username: data.user.username,
          userId: data.user.id,
          timestamp: Date.now(),
        })
      );

      toast.success(
        mode === 'login'
          ? `Welcome back, ${data.user.username}!`
          : `Account created! Welcome, ${data.user.username}!`
      );

      onLogin(data.user.username, sessionData);
    } catch (error: any) {
      console.warn(
        'Server authentication failed, using offline mode:',
        error.message
      );

      if (mode === 'register') {
        const offlineUser = {
          username: username.trim(),
          passwordHash: btoa(password),
          email: email.trim(),
          timestamp: Date.now(),
        };

        const offlineUsers = JSON.parse(
          localStorage.getItem('securep2p_offline_users') || '{}'
        );
        offlineUsers[username.trim()] = offlineUser;
        localStorage.setItem(
          'securep2p_offline_users',
          JSON.stringify(offlineUsers)
        );

        const offlineToken = `offline_${btoa(username.trim())}_${Date.now()}`;

        const sessionData = {
          username: username.trim(),
          token: offlineToken,
          userId: `offline_${Date.now()}`,
          email: email.trim(),
          timestamp: Date.now(),
          offline: true,
        };

        sessionStorage.setItem('securep2p_token', offlineToken);
        localStorage.setItem(
          'securep2p_user',
          JSON.stringify({
            username: username.trim(),
            userId: sessionData.userId,
            timestamp: Date.now(),
            offline: true,
          })
        );

        toast.success(
          `Account created (Offline Mode). Welcome, ${username.trim()}!`
        );
        onLogin(username.trim(), sessionData);
      } else {
        const offlineUsers = JSON.parse(
          localStorage.getItem('securep2p_offline_users') || '{}'
        );
        const user = offlineUsers[username.trim()];

        if (user && user.passwordHash === btoa(password)) {
          const offlineToken = `offline_${btoa(username.trim())}_${Date.now()}`;

          const sessionData = {
            username: username.trim(),
            token: offlineToken,
            userId: `offline_${Date.now()}`,
            email: user.email || '',
            timestamp: Date.now(),
            offline: true,
          };

          sessionStorage.setItem('securep2p_token', offlineToken);
          localStorage.setItem(
            'securep2p_user',
            JSON.stringify({
              username: username.trim(),
              userId: sessionData.userId,
              timestamp: Date.now(),
              offline: true,
            })
          );

          toast.success(`Welcome back (Offline Mode), ${username.trim()}!`);
          onLogin(username.trim(), sessionData);
        } else {
          toast.error(
            'Offline: Invalid credentials or user not found. Register first in offline mode.'
          );
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center bg-[#09090b] text-zinc-100 p-4 sm:p-6 overflow-hidden">
      {/* Subtle static ambient backdrop */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(640px circle at 50% 0%, rgba(59, 130, 246, 0.07), transparent 65%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.025]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          maskImage:
            'radial-gradient(ellipse 65% 55% at 50% 35%, black, transparent)',
          WebkitMaskImage:
            'radial-gradient(ellipse 65% 55% at 50% 35%, black, transparent)',
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-[820px] grid md:grid-cols-[1fr_380px] gap-8 md:gap-12 items-center"
      >
        {/* Left: Concise About Section */}
        <div className="space-y-6 text-center md:text-left">
          <div className="inline-flex items-center gap-2.5">
            <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-zinc-900 border border-white/10">
              <Shield className="w-4 h-4 text-blue-400" strokeWidth={1.75} />
            </div>
            <span className="text-base font-semibold tracking-tight text-white">
              SecureP2P
            </span>
          </div>

          <div className="space-y-2.5">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-tight">
              Private messaging without a central store.
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed max-w-sm mx-auto md:mx-0">
              Messages are encrypted on your device and sent directly between
              peers. If the signaling server is offline, your session falls back
              to local mode automatically.
            </p>
          </div>

          {/* Minimal Spec List (Desktop) */}
          <dl className="hidden md:block pt-2 border-t border-white/[0.07] divide-y divide-white/[0.06] max-w-sm">
            {APP_SPECS.map((spec) => (
              <div
                key={spec.label}
                className="flex items-center justify-between py-2.5 text-xs"
              >
                <dt className="text-zinc-500">{spec.label}</dt>
                <dd className="font-mono text-zinc-300">{spec.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Right: Auth Card */}
        <div className="w-full max-w-[380px] mx-auto">
          <div className="bg-[#111113] border border-white/[0.08] rounded-2xl p-6 shadow-2xl shadow-black/50">
            {/* Segmented Mode Switcher */}
            <div className="relative grid grid-cols-2 p-1 bg-zinc-900/90 border border-white/[0.06] rounded-lg mb-6">
              {(['login', 'register'] as const).map((tab) => {
                const active = mode === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setMode(tab)}
                    className={`relative z-10 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {active && (
                      <motion.div
                        layoutId="auth-mode-pill"
                        transition={{
                          type: 'spring',
                          stiffness: 450,
                          damping: 34,
                        }}
                        className="absolute inset-0 bg-zinc-800 border border-white/[0.08] rounded-md shadow-sm -z-10"
                      />
                    )}
                    {tab === 'login' ? 'Sign in' : 'Create account'}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Username */}
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-username"
                  className="block text-xs font-medium text-zinc-300"
                >
                  Username
                </label>
                <Input
                  id="auth-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  maxLength={20}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  className="h-10 bg-zinc-950/80 border-white/[0.09] text-white placeholder:text-zinc-500 rounded-lg text-sm px-3.5 focus-visible:ring-1 focus-visible:ring-blue-500/60 focus-visible:border-blue-500/60 focus-visible:ring-offset-0 transition-colors"
                  disabled={isLoading}
                />
              </div>

              {/* Email (Register only) */}
              <AnimatePresence initial={false}>
                {mode === 'register' && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-1.5 pt-0.5">
                      <label
                        htmlFor="auth-email"
                        className="block text-xs font-medium text-zinc-300"
                      >
                        Email{' '}
                        <span className="text-zinc-500 font-normal">
                          (optional)
                        </span>
                      </label>
                      <Input
                        id="auth-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        maxLength={120}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="h-10 bg-zinc-950/80 border-white/[0.09] text-white placeholder:text-zinc-500 rounded-lg text-sm px-3.5 focus-visible:ring-1 focus-visible:ring-blue-500/60 focus-visible:border-blue-500/60 focus-visible:ring-offset-0 transition-colors"
                        disabled={isLoading}
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Password */}
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-zinc-300"
                >
                  Password
                </label>
                <div className="relative">
                  <Input
                    id="auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={
                      mode === 'login' ? 'current-password' : 'new-password'
                    }
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'register'
                        ? '8+ chars, A-Z, a-z, 0-9'
                        : 'Enter password'
                    }
                    className="h-10 bg-zinc-950/80 border-white/[0.09] text-white placeholder:text-zinc-500 rounded-lg text-sm px-3.5 pr-10 focus-visible:ring-1 focus-visible:ring-blue-500/60 focus-visible:border-blue-500/60 focus-visible:ring-offset-0 transition-colors"
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {mode === 'register' && password.length > 0 && (
                  <div className="pt-1 space-y-1">
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((lvl) => (
                        <div
                          key={lvl}
                          className={`h-1 flex-1 rounded-full transition-colors ${
                            passwordStrength >= lvl ? strengthColor : 'bg-zinc-800'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      Strength: <span className="text-zinc-300">{strengthLabel}</span>
                    </p>
                  </div>
                )}
              </div>

              {/* Confirm Password (Register only) */}
              <AnimatePresence initial={false}>
                {mode === 'register' && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-1.5 pt-0.5">
                      <label
                        htmlFor="auth-confirm-password"
                        className="block text-xs font-medium text-zinc-300"
                      >
                        Confirm password
                      </label>
                      <div className="relative">
                        <Input
                          id="auth-confirm-password"
                          name="confirmPassword"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          maxLength={128}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repeat password"
                          className="h-10 bg-zinc-950/80 border-white/[0.09] text-white placeholder:text-zinc-500 rounded-lg text-sm px-3.5 pr-10 focus-visible:ring-1 focus-visible:ring-blue-500/60 focus-visible:border-blue-500/60 focus-visible:ring-offset-0 transition-colors"
                          disabled={isLoading}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setShowConfirmPassword(!showConfirmPassword)
                          }
                          aria-label={
                            showConfirmPassword
                              ? 'Hide confirm password'
                              : 'Show confirm password'
                          }
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                        >
                          {showConfirmPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Submit */}
              <Button
                type="submit"
                disabled={isLoading}
                className="w-full h-10 mt-2 bg-white hover:bg-zinc-200 text-zinc-950 font-medium text-sm rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {mode === 'login' ? 'Signing in...' : 'Creating account...'}
                  </>
                ) : (
                  <>
                    {mode === 'login' ? 'Continue' : 'Create account'}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </Button>
            </form>
          </div>

          <p className="text-center text-[11px] text-zinc-500 mt-4 md:hidden">
            AES-256-GCM · Direct P2P · Local-only storage
          </p>
        </div>
      </motion.div>
    </div>
  );
}