import type { AlertCategory, MarketAlert } from '../types/market';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) {
      audioCtx = new Ctor();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playAlertSound(category: AlertCategory): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const playTone = (freq: number, startOffset: number, duration: number, gainPeak = 0.08) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
  };

  if (category === 'SETUP_CONFIRMED') {
    playTone(523.25, 0, 0.16, 0.09);
    playTone(659.25, 0.12, 0.18, 0.09);
    playTone(783.99, 0.24, 0.28, 0.1);
  } else if (category === 'PRICE_SWING') {
    playTone(880, 0, 0.12, 0.08);
    playTone(880, 0.16, 0.16, 0.08);
  } else if (category === 'LIQUIDITY_SWEEP') {
    playTone(698.46, 0, 0.14, 0.08);
    playTone(587.33, 0.14, 0.22, 0.08);
  } else {
    playTone(659.25, 0, 0.15, 0.08);
    playTone(987.77, 0.14, 0.25, 0.09);
  }
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  return await Notification.requestPermission();
}

export function dispatchBrowserNotification(alert: MarketAlert): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const n = new Notification(alert.title, {
      body: alert.message,
      tag: alert.id,
    });
    setTimeout(() => n.close(), 9000);
  } catch {
    // Ignore environments that block Notification constructor directly
  }
}
