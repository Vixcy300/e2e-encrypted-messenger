'use client';

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Shield, Activity, Lock, Server, Smartphone, Monitor, Radio, Gauge, KeyRound } from 'lucide-react';
import { useStore } from '@/lib/store';

interface StatCardProps {
  label: string;
  value: string;
  hint: string;
  icon: React.ElementType;
  accent?: string;
}

function StatCard({ label, value, hint, icon: Icon, accent = 'text-zinc-300' }: StatCardProps) {
  return (
    <div className="bg-[#111113] border border-white/[0.08] rounded-xl p-4 flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-zinc-400">{label}</span>
        <Icon className={`w-4 h-4 ${accent}`} strokeWidth={1.75} />
      </div>
      <div>
        <p className="text-lg font-semibold tracking-tight text-white font-mono tabular-nums">
          {value}
        </p>
        <p className="text-[11px] text-zinc-500 mt-0.5">{hint}</p>
      </div>
    </div>
  );
}

function NetworkNode({
  x,
  y,
  type,
  label,
  sublabel,
  isActive,
  isHub,
}: {
  x: number;
  y: number;
  type: 'server' | 'device' | 'mobile';
  label: string;
  sublabel?: string;
  isActive: boolean;
  isHub?: boolean;
}) {
  const icons = {
    server: Server,
    device: Monitor,
    mobile: Smartphone,
  };
  const Icon = icons[type];

  return (
    <div
      className="absolute flex flex-col items-center z-10"
      style={{ left: `${x}%`, top: `${y}%`, transform: 'translate(-50%, -50%)' }}
    >
      <div
        className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors duration-300 border ${
          isHub
            ? 'bg-zinc-900 border-blue-500/40 text-blue-400 shadow-sm shadow-blue-500/10'
            : isActive
              ? 'bg-zinc-900 border-white/[0.16] text-zinc-100'
              : 'bg-zinc-950/90 border-white/[0.06] text-zinc-600'
        }`}
      >
        <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
        {isActive && (
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#111113]" />
        )}
      </div>
      <span
        className={`mt-1.5 text-[11px] font-medium whitespace-nowrap ${
          isActive || isHub ? 'text-zinc-200' : 'text-zinc-500'
        }`}
      >
        {label}
      </span>
      {sublabel && (
        <span className="text-[10px] font-mono text-zinc-600 whitespace-nowrap">
          {sublabel}
        </span>
      )}
    </div>
  );
}

function ConnectionEdge({
  x1,
  y1,
  x2,
  y2,
  isActive,
  direct,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isActive: boolean;
  direct?: boolean;
}) {
  return (
    <g>
      <line
        x1={`${x1}%`}
        y1={`${y1}%`}
        x2={`${x2}%`}
        y2={`${y2}%`}
        stroke={
          isActive
            ? direct
              ? 'rgba(16,185,129,0.55)'
              : 'rgba(59,130,246,0.45)'
            : 'rgba(255,255,255,0.08)'
        }
        strokeWidth={isActive ? 1.5 : 1}
        strokeDasharray={direct ? '4 4' : isActive ? '0' : '3 5'}
      />
      {isActive && (
        <motion.circle
          r="2.5"
          fill={direct ? '#34d399' : '#60a5fa'}
          initial={{ cx: `${x1}%`, cy: `${y1}%`, opacity: 0 }}
          animate={{
            cx: [`${x1}%`, `${x2}%`],
            cy: [`${y1}%`, `${y2}%`],
            opacity: [0, 1, 1, 0],
          }}
          transition={{
            duration: 2.4,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
      )}
    </g>
  );
}

export function InteractiveFeatures() {
  const {
    socket,
    connectionState,
    relayLatencyMs,
    activeRoomsCount,
    totalConnectionsCount,
    keyExchangeState,
    messages,
    files,
  } = useStore();

  const [isOnline, setIsOnline] = useState(false);

  useEffect(() => {
    setIsOnline(Boolean(socket?.connected));
    if (!socket) return;

    const onConnect = () => setIsOnline(true);
    const onDisconnect = () => setIsOnline(false);

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [socket]);

  const totalItems = messages.length + files.length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-zinc-400" />
          <h3 className="text-sm font-medium text-zinc-200">Connection Telemetry</h3>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
            isOnline ? 'text-emerald-400' : 'text-amber-400'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isOnline ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
          {isOnline ? 'Signaling relay connected' : 'Connecting to relay...'}
        </span>
      </div>

      {/* Real live metrics only — no fabricated counters */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard
          label="Cipher"
          value="AES-256"
          hint="GCM, 96-bit random IV"
          icon={Shield}
          accent="text-emerald-400"
        />
        <StatCard
          label="Key Exchange"
          value="ECDH P-384"
          hint={keyExchangeState === 'verified' ? 'Keys negotiated' : 'HKDF-SHA-256 ready'}
          icon={KeyRound}
          accent="text-blue-400"
        />
        <StatCard
          label="Relay RTT"
          value={relayLatencyMs !== null ? `${relayLatencyMs} ms` : '—'}
          hint={isOnline ? 'Measured via heartbeat' : 'Waiting for ping'}
          icon={Gauge}
          accent="text-zinc-300"
        />
        <StatCard
          label="Relay Live"
          value={
            activeRoomsCount !== null
              ? `${activeRoomsCount} ${activeRoomsCount === 1 ? 'room' : 'rooms'}`
              : '—'
          }
          hint={
            totalConnectionsCount !== null
              ? `${totalConnectionsCount} online · ${totalItems} local items`
              : `${connectionState}`
          }
          icon={Radio}
          accent="text-zinc-300"
        />
      </div>

      {/* Honest architectural topology */}
      <div className="relative h-64 rounded-xl bg-[#111113] border border-white/[0.08] overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.18]"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.22) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />

        <svg className="absolute inset-0 w-full h-full pointer-events-none">
          <ConnectionEdge x1={50} y1={22} x2={22} y2={68} isActive={isOnline} />
          <ConnectionEdge
            x1={50}
            y1={22}
            x2={78}
            y2={68}
            isActive={isOnline && (totalConnectionsCount ?? 0) > 1}
          />
          <ConnectionEdge x1={22} y1={68} x2={78} y2={68} isActive={false} direct />
        </svg>

        <NetworkNode
          x={50}
          y={22}
          type="server"
          label="Zero-Knowledge Relay"
          sublabel="ciphertext only"
          isActive={isOnline}
          isHub
        />
        <NetworkNode
          x={22}
          y={68}
          type="device"
          label="Your device"
          sublabel={isOnline ? 'connected' : 'offline'}
          isActive={isOnline}
        />
        <NetworkNode
          x={78}
          y={68}
          type="device"
          label="Remote peer"
          sublabel={(totalConnectionsCount ?? 0) > 1 ? 'online' : 'waiting'}
          isActive={(totalConnectionsCount ?? 0) > 1}
        />
        <NetworkNode
          x={50}
          y={84}
          type="mobile"
          label="Mobile support"
          sublabel="LAN / WebSocket"
          isActive={false}
        />

        <div className="absolute top-3.5 left-4 flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
          <Lock className="w-3 h-3 text-emerald-400" />
          <span>Active Architecture</span>
        </div>

        <div className="absolute bottom-3 right-4 flex items-center gap-4 text-[11px] text-zinc-500">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-px bg-blue-400/80" />
            Encrypted relay
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-px border-t border-dashed border-zinc-600" />
            ECDH secret (local only)
          </span>
        </div>
      </div>
    </div>
  );
}
