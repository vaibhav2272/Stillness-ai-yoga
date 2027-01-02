import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { PlannedTask, RoutineBlock, UpcomingEvent } from "@/types/unity";
import { parseTimeToMinutes } from "@/lib/unity/schedule";

export const UNITY_CHIME_CHANNEL_ID = "unity-chime";
export const PERSISTENT_CHECKIN_INTERVAL_MS = 3 * 60 * 1000; // ~3 minutes

interface UnityNativeBridge {
  pauseWakeWordService?: () => void;
  resumeWakeWordService?: () => void;
  isIgnoringBatteryOptimizations?: () => boolean;
  requestBatteryOptimizationExemption?: () => void;
  hasOverlayPermission?: () => boolean;
  openOverlaySettings?: () => void;
  requestOverlayPermission?: () => void;
  hasUsageAccessPermission?: () => boolean;
  openUsageAccessSettings?: () => void;
  isFocusShieldEnabled?: () => boolean;
  setFocusShieldEnabled?: (enabled: boolean) => void;
  scheduleSleepAlarms?: (bedtime: string, wakeTime: string) => void;
  isNetworkConnected?: () => boolean;
  triggerWakeChimeAndOpen?: () => void;
}

function getUnityNativeBridge(): UnityNativeBridge | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as { UnityNative?: UnityNativeBridge };
  return win.UnityNative ?? null;
}

export function pauseNativeWakeWordForLive(): void {
  try {
    getUnityNativeBridge()?.pauseWakeWordService?.();
  } catch {
    // Ignore when running outside native Android APK.
  }
}

export function resumeNativeWakeWordAfterLive(): void {
  try {
    getUnityNativeBridge()?.resumeWakeWordService?.();
  } catch {
    // Ignore when running outside native Android APK.
  }
}

export function syncNativeSleepAlarms(bedtime: string, wakeTime: string): void {
  try {
    getUnityNativeBridge()?.scheduleSleepAlarms?.(bedtime, wakeTime);
  } catch {
    // Ignore when running outside native Android APK.
  }
}

export function requestNativeBatteryExemption(): void {
  try {
    getUnityNativeBridge()?.requestBatteryOptimizationExemption?.();
  } catch {
    // Ignore when running outside native Android APK.
  }
}

export function openNativeOverlaySettings(): void {
  try {
    getUnityNativeBridge()?.openOverlaySettings?.();
  } catch {
    // Ignore when running outside native Android APK.
  }
}

export function setNativeFocusShieldEnabled(enabled: boolean): void {
  try {
    getUnityNativeBridge()?.setFocusShieldEnabled?.(enabled);
  } catch {
    // Ignore when running outside native Android APK.
  }
}

/**
 * Plays a gentle two-tone "ting-tong" chime via Web Audio API (no external audio file needed).
 */
export function playTingTongChime(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const ring = (freq: number, startOffset: number, dur: number, peak: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peak, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.02);
    };

    ring(880, 0.0, 0.48, 0.16); // "ting"
    ring(659.25, 0.25, 0.62, 0.18); // "tong"

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 1200);
  } catch {
    // Ignore autoplay restrictions before first user interaction.
  }
}

/**
 * Ensures the native Android `unity-chime` notification channel exists and requests permission.
 */
export async function ensureUnityNotificationChannel(): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await LocalNotifications.requestPermissions();
      if (perm.display !== "granted") return false;

      await LocalNotifications.createChannel({
        id: UNITY_CHIME_CHANNEL_ID,
        name: "Unity Task Chime",
        description: "Pleasant ting-tong reminders for tasks and sleep lock",
        importance: 4,
        visibility: 1,
        sound: "ting_tong",
        vibration: true,
      });
      return true;
    } catch {
      return false;
    }
  }

  if ("Notification" in window) {
    if (Notification.permission === "granted") return true;
    if (Notification.permission === "default") {
      try {
        const res = await Notification.requestPermission();
        return res === "granted";
      } catch {
        return false;
      }
    }
  }
  return false;
}

/**
 * Fires an immediate task notification with the "ting-tong" chime.
 */
export async function fireTaskNotification(
  title: string,
  body: string,
  isImportant = false,
): Promise<void> {
  playTingTongChime();

  if (Capacitor.isNativePlatform()) {
    try {
      const ready = await ensureUnityNotificationChannel();
      if (!ready) return;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2147483000),
            title,
            body,
            channelId: UNITY_CHIME_CHANNEL_ID,
            sound: "ting_tong",
            extra: { isImportant },
            schedule: { at: new Date(Date.now() + 250) },
          },
        ],
      });
    } catch {
      // Non-fatal
    }
    return;
  }

  if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
    try {
      new Notification(title, {
        body,
        icon: "/icons/icon-192.png",
        tag: isImportant ? `unity-important-${title}` : `unity-${title}`,
      });
    } catch {
      // Ignore browser notification errors.
    }
  }
}

function nextOccurrenceFromHHmm(hhmm: string, now: Date): Date | null {
  if (!/^\d{1,2}:\d{2}$/.test(hhmm.trim())) return null;
  const mins = parseTimeToMinutes(hhmm);
  const d = new Date(now);
  d.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
  if (d.getTime() <= now.getTime() + 5000) return null;
  return d;
}

/**
 * Schedules native Android local notifications for today's routine blocks,
 * sleep lock (21:30 / 05:30), and timed upcoming events.
 */
export async function scheduleNativeDayNotifications(input: {
  blocks: RoutineBlock[];
  tasks: PlannedTask[];
  events: UpcomingEvent[];
  todayKey: string;
  bedtime: string;
  wakeTime: string;
}): Promise<void> {
  // Always keep native AlarmManager daily Sleep Lock alarms synced when in APK.
  syncNativeSleepAlarms(input.bedtime, input.wakeTime);

  if (!Capacitor.isNativePlatform()) return;
  try {
    const ready = await ensureUnityNotificationChannel();
    if (!ready) return;

    const pending = await LocalNotifications.getPending();
    const unityIds = pending.notifications
      .filter((n) => n.id >= 7000 && n.id < 8000)
      .map((n) => ({ id: n.id }));
    if (unityIds.length > 0) {
      await LocalNotifications.cancel({ notifications: unityIds });
    }

    const now = new Date();
    const scheduled = [];
    let nextId = 7001;

    // Schedule today's routine block chimes (skip Sleep — handled by AlarmManager receiver)
    for (const block of input.blocks) {
      if (block.offToday || block.id === "sleep") continue;
      const at = nextOccurrenceFromHHmm(block.startTime, now);
      if (!at) continue;
      scheduled.push({
        id: nextId++,
        title: block.isImportant
          ? `Unity Check-In: ${block.title}`
          : block.title,
        body: block.isImportant
          ? `${block.title} ka time ho gaya — ja rahe ho kya?`
          : `Time for ${block.title}.`,
        channelId: UNITY_CHIME_CHANNEL_ID,
        sound: "ting_tong",
        schedule: { at, allowWhileIdle: true },
        extra: { blockId: block.id, isImportant: Boolean(block.isImportant) },
      });
    }

    // Schedule today's timed upcoming events
    for (const ev of input.events) {
      if (ev.date !== input.todayKey || !ev.time || ev.time === "all-day") continue;
      const at = nextOccurrenceFromHHmm(ev.time, now);
      if (!at) continue;
      const important = ev.isImportant ?? ev.type === "exam";
      scheduled.push({
        id: nextId++,
        title: important ? `Important: ${ev.title}` : ev.title,
        body: important
          ? `${ev.title} ka time ho gaya — ready ho?`
          : `Reminder: ${ev.title}`,
        channelId: UNITY_CHIME_CHANNEL_ID,
        sound: "ting_tong",
        schedule: { at, allowWhileIdle: true },
        extra: { eventId: ev.id, isImportant: important },
      });
    }

    if (scheduled.length > 0) {
      await LocalNotifications.schedule({ notifications: scheduled.slice(0, 40) });
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Checks whether an important task or routine block is starting right now (within ±1 min).
 */
export function findDueImportantCheckIn(
  blocks: RoutineBlock[],
  tasks: PlannedTask[],
  events: UpcomingEvent[],
  todayKey: string,
  alreadyHandledKeys: Set<string>,
): { key: string; title: string; isCollege: boolean; question: string } | null {
  if (typeof window === "undefined") return null;
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  for (const block of blocks) {
    if (block.offToday || !block.isImportant) continue;
    const startMin = parseTimeToMinutes(block.startTime);
    const key = `${todayKey}:block:${block.id}`;
    if (!alreadyHandledKeys.has(key) && Math.abs(nowMin - startMin) <= 1) {
      const isCollege = block.id === "college";
      return {
        key,
        title: block.title,
        isCollege,
        question: isCollege
          ? "College ka time ho gaya — ja rahe ho kya?"
          : `${block.title} ka time ho gaya — shuru kar rahe ho kya?`,
      };
    }
  }

  for (const ev of events) {
    if (ev.date !== todayKey || !ev.time || ev.time === "all-day") continue;
    const important = ev.isImportant ?? ev.type === "exam";
    if (!important) continue;
    const startMin = parseTimeToMinutes(ev.time);
    const key = `${todayKey}:event:${ev.id}`;
    if (!alreadyHandledKeys.has(key) && Math.abs(nowMin - startMin) <= 1) {
      return {
        key,
        title: ev.title,
        isCollege: false,
        question: `${ev.title} ka time ho gaya — start kar rahe ho kya?`,
      };
    }
  }

  for (const task of tasks) {
    if (task.completed || !task.isImportant || !task.slotLabel) continue;
    const match = /(\d{1,2}:\d{2})/.exec(task.slotLabel);
    if (!match) continue;
    const startMin = parseTimeToMinutes(match[1]);
    const key = `${todayKey}:task:${task.id}`;
    if (!alreadyHandledKeys.has(key) && Math.abs(nowMin - startMin) <= 1) {
      return {
        key,
        title: task.title,
        isCollege: /\bcollege\b/i.test(task.title),
        question: `${task.title} ka time ho gaya — start kar rahe ho kya?`,
      };
    }
  }

  return null;
}
