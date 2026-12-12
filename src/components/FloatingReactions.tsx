import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { FloatingReaction } from '../types/game';

export interface ReactionPreset {
  emoji: string;
  label: string;
  showLabelInDock: boolean;
  glow: string;
}

export const REACTION_PRESETS: ReactionPreset[] = [
  { emoji: '🔥', label: 'Chaud', showLabelInDock: true, glow: 'rgba(251, 146, 60, 0.38)' },
  { emoji: '❄️', label: 'Froid', showLabelInDock: true, glow: 'rgba(56, 189, 248, 0.38)' },
  { emoji: '😂', label: 'MDR', showLabelInDock: false, glow: 'rgba(250, 204, 21, 0.28)' },
  { emoji: '💀', label: 'Mort', showLabelInDock: false, glow: 'rgba(228, 228, 231, 0.28)' },
  { emoji: '🤯', label: 'Choc', showLabelInDock: false, glow: 'rgba(244, 114, 182, 0.3)' },
  { emoji: '👏', label: 'Bravo', showLabelInDock: false, glow: 'rgba(52, 211, 153, 0.3)' },
];

const SWARM_COUNT = 16;
const GLOW_BY_EMOJI = new Map(REACTION_PRESETS.map((p) => [p.emoji, p.glow]));

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

interface SwarmParticleSpec {
  leftPercent: number;
  sizePx: number;
  delayMs: number;
  durationSec: number;
  swayPx: number;
  tiltDeg: number;
  scale: number;
}

function buildSwarmParticles(reactionId: string): SwarmParticleSpec[] {
  let state = hashSeed(reactionId) || 1;
  const nextRand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  const particles: SwarmParticleSpec[] = [];
  for (let i = 0; i < SWARM_COUNT; i++) {
    // Répartit uniformément sur toute la largeur du bas de l'écran avec un léger jitter naturel
    const bandBase = 6 + ((i + 0.5) / SWARM_COUNT) * 88;
    const jitter = (nextRand() - 0.5) * 7.5;
    const leftPercent = Math.max(4, Math.min(96, bandBase + jitter));

    particles.push({
      leftPercent,
      sizePx: Math.round(24 + nextRand() * 24),
      delayMs: Math.round((i % 5) * 85 + nextRand() * 220),
      durationSec: Number((2.35 + nextRand() * 1.1).toFixed(2)),
      swayPx: Math.round((nextRand() - 0.5) * 72),
      tiltDeg: Math.round((nextRand() - 0.5) * 34),
      scale: Number((0.88 + nextRand() * 0.36).toFixed(2)),
    });
  }
  return particles;
}

interface FloatingReactionsProps {
  reactions: FloatingReaction[];
  onSendReaction: (emoji: string, label?: string) => void;
}

export function FloatingReactions({ reactions, onSendReaction }: FloatingReactionsProps) {
  const [cooldownActive, setCooldownActive] = useState(false);
  const [poppingEmoji, setPoppingEmoji] = useState<string | null>(null);
  const cooldownTimerRef = useRef<number | null>(null);
  const popTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (cooldownTimerRef.current !== null) window.clearTimeout(cooldownTimerRef.current);
      if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
    };
  }, []);

  const handleClick = (preset: ReactionPreset) => {
    if (cooldownActive) return;
    onSendReaction(preset.emoji, preset.showLabelInDock ? preset.label : undefined);

    setPoppingEmoji(preset.emoji);
    if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
    popTimerRef.current = window.setTimeout(() => setPoppingEmoji(null), 260);

    setCooldownActive(true);
    if (cooldownTimerRef.current !== null) window.clearTimeout(cooldownTimerRef.current);
    cooldownTimerRef.current = window.setTimeout(() => setCooldownActive(false), 450);
  };

  return (
    <>
      {/* Couche d'animation plein écran façon Snapchat (nuée depuis le bas + nom affiché une seule fois) */}
      <div
        data-testid="floating-reactions-layer"
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
      >
        {reactions.map((reaction) => {
          const particles = buildSwarmParticles(reaction.id);
          const glowColor = GLOW_BY_EMOJI.get(reaction.emoji) ?? 'rgba(244, 244, 245, 0.25)';
          const labelText = reaction.label
            ? `${reaction.label} • ${reaction.senderPseudo}`
            : reaction.senderPseudo;
          const labelLeft = Math.max(20, Math.min(80, reaction.xPercent));

          return (
            <div key={reaction.id} data-testid="floating-reaction-item" className="select-none">
              {/* Nuée d'émojis qui remonte depuis tout en bas de l'écran */}
              {particles.map((p, idx) => {
                const particleStyle = {
                  left: `${p.leftPercent}%`,
                  bottom: '-2.25rem',
                  fontSize: `${p.sizePx}px`,
                  lineHeight: 1,
                  animationDuration: `${p.durationSec}s`,
                  animationDelay: `${p.delayMs}ms`,
                  '--sway': `${p.swayPx}px`,
                  '--tilt': `${p.tiltDeg}deg`,
                  '--scale': String(p.scale),
                  filter: `drop-shadow(0 6px 14px ${glowColor})`,
                } as CSSProperties;

                return (
                  <span
                    key={`${reaction.id}_p${idx}`}
                    data-testid="floating-reaction-particle"
                    style={particleStyle}
                    className="animate-snap-emoji absolute"
                  >
                    {reaction.emoji}
                  </span>
                );
              })}

              {/* Étiquette unique avec le nom de l'expéditeur */}
              <div
                data-testid="floating-reaction-sender"
                style={{ left: `${labelLeft}%`, bottom: '5.5rem' }}
                className="animate-snap-label absolute z-10 flex items-center gap-1.5 whitespace-nowrap rounded-full border border-zinc-600/80 bg-zinc-900/92 px-3.5 py-1.5 text-xs font-bold tracking-tight text-zinc-100 shadow-2xl backdrop-blur-md"
              >
                <span className="text-base leading-none">{reaction.emoji}</span>
                <span>{labelText}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Barre de réactions dockée en bas au centre */}
      <div className="fixed bottom-[4.25rem] left-1/2 z-30 -translate-x-1/2 sm:bottom-4">
        <div
          data-testid="reaction-bar"
          role="toolbar"
          aria-label="Réactions rapides"
          className="flex items-center gap-1 rounded-full border border-zinc-700/85 bg-zinc-900/92 px-2 py-1.5 shadow-2xl backdrop-blur-xl sm:gap-1.5 sm:px-2.5"
        >
          {REACTION_PRESETS.map((preset) => {
            const isPopping = poppingEmoji === preset.emoji;
            return (
              <button
                key={preset.emoji}
                type="button"
                data-testid={`reaction-btn-${preset.emoji}`}
                onClick={() => handleClick(preset)}
                title={`Envoyer : ${preset.label}`}
                aria-label={`Réaction ${preset.label}`}
                className={`group flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-zinc-100 transition-all duration-150 hover:-translate-y-0.5 hover:bg-zinc-800 active:scale-90 sm:px-2.5 ${
                  isPopping ? 'scale-115 bg-zinc-800' : ''
                } ${cooldownActive ? 'opacity-80' : ''}`}
              >
                <span className="text-base leading-none transition-transform duration-150 group-hover:scale-115 sm:text-lg">
                  {preset.emoji}
                </span>
                {preset.showLabelInDock && (
                  <span className="hidden text-[11px] text-zinc-300 group-hover:text-white md:inline">
                    {preset.label}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
