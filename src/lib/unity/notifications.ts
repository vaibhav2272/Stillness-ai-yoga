import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { PlannedTask, RoutineBlock, UpcomingEvent } from "@/types/unity";
import { parseTimeToMinutes } from "@/lib/unity/schedule";
import {
  buildIstDate,
  formatIstDateKey,
  getIstClockParts,
} from "@/lib/unity/timezone";

export const UNITY_CHIME_CHANNEL_ID = "unity-chime";
export const UNITY_IMPORTANT_CHANNEL_ID = "unity-important";
export const UNITY_IMPORTANT_ACTION_TYPE_ID = "UNITY_IMPORTANT_CHECKIN";
export const PERSISTENT_CHECKIN_INTERVAL_MS = 3 * 60 * 1000; // ~3 minutes

export interface PendingCheckInAction {
  title: string;
  outcome: "going" | "skipped" | "delayed";
  delayMinutes?: number;
  isCollege?: boolean;
}

interface UnityNativeBridge {
  consumeAutoStartVoice?: () => boolean;
  consumePendingCheckInAction?: () => string;
  postImportantCheckIn?: (
    notificationId: number,
    title: string,
    body: string,
    isCollege: boolean,
  ) => void;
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
  scheduleTaskReminder?: (
    id: number,
    title: string,
    hhmm: string,
    isImportant: boolean,
  ) => void;
  cancelTaskReminder?: (id: number) => void;
  isNetworkConnected?: () => boolean;
  triggerWakeChimeAndOpen?: () => void;
  saveBackupToDocuments?: (json: string) => boolean;
  readBackupFromDocuments?: () => string;
  pickBackupFile?: () => void;
}

function getUnityNativeBridge(): UnityNativeBridge | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as { UnityNative?: UnityNativeBridge };
  return win.UnityNative ?? null;
}

export function consumeNativeAutoStartVoice(): boolean {
  try {
    return Boolean(getUnityNativeBridge()?.consumeAutoStartVoice?.());
  } catch {
    return false;
  }
}

export function consumePendingNativeCheckInAction(): PendingCheckInAction | null {
  try {
    const raw = getUnityNativeBridge()?.consumePendingCheckInAction?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingCheckInAction>;
    if (!parsed || typeof parsed.title !== "string") return null;
    const outcome: PendingCheckInAction["outcome"] =
      parsed.outcome === "skipped" || parsed.outcome === "delayed"
        ? parsed.outcome
        : "going";
    return {
      title: parsed.title,
      outcome,
      delayMinutes:
        typeof parsed.delayMinutes === "number" && parsed.delayMinutes > 0
          ? Math.round(parsed.delayMinutes)
          : undefined,
      isCollege: Boolean(parsed.isCollege),
    };
  } catch {
    return null;
  }
}

export function pauseNativeWakeWordForLive(): void {
  try {
    getUnityNativeBridge()?.pauseWakeWordService?.();
  } catch {
    // Ignore outside native Android APK.
  }
}

export function resumeNativeWakeWordAfterLive(): void {
  try {
    getUnityNativeBridge()?.resumeWakeWordService?.();
  } catch {
    // Ignore outside native Android APK.
  }
}

export function syncNativeSleepAlarms(bedtime: string, wakeTime: string): void {
  try {
    getUnityNativeBridge()?.scheduleSleepAlarms?.(bedtime, wakeTime);
  } catch {
    // Ignore outside native Android APK.
  }
}

export function requestNativeBatteryExemption(): void {
  try {
    getUnityNativeBridge()?.requestBatteryOptimizationExemption?.();
  } catch {
    // Ignore outside native Android APK.
  }
}

export function openNativeOverlaySettings(): void {
  try {
    getUnityNativeBridge()?.openOverlaySettings?.();
  } catch {
    // Ignore outside native Android APK.
  }
}

export function setNativeFocusShieldEnabled(enabled: boolean): void {
  try {
    getUnityNativeBridge()?.setFocusShieldEnabled?.(enabled);
  } catch {
    // Ignore outside native Android APK.
  }
}

export function isNativeAndroidBridgeAvailable(): boolean {
  return Boolean(getUnityNativeBridge()?.saveBackupToDocuments);
}

export function saveNativeBackupJson(json: string): boolean {
  try {
    return Boolean(getUnityNativeBridge()?.saveBackupToDocuments?.(json));
  } catch {
    return false;
  }
}

export function readNativeBackupJson(): string {
  try {
    return getUnityNativeBridge()?.readBackupFromDocuments?.() ?? "";
  } catch {
    return "";
  }
}

export function openNativeBackupPicker(): void {
  try {
    getUnityNativeBridge()?.pickBackupFile?.();
  } catch {
    // Ignore outside native Android APK.
  }
}

export function listenForNativeBackupRestore(
  onRestore: (json: string) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<string>;
    if (typeof custom.detail === "string" && custom.detail.trim()) {
      onRestore(custom.detail);
    }
  };
  window.addEventListener("unity:backup-restored", handler);
  return () => window.removeEventListener("unity:backup-restored", handler);
}

/**
 * Listens for inline notification button taps ("Going / Starting", "Delay 15m", "Skip")
 * from both native Android NotificationCompat.Action broadcasts and Capacitor LocalNotifications.
 */
export function listenForCheckInActions(
  onAction: (action: PendingCheckInAction) => void,
): () => void {
  if (typeof window === "undefined") return () => {};

  const drainPending = () => {
    const pending = consumePendingNativeCheckInAction();
    if (pending) onAction(pending);
  };

  window.addEventListener("unity:checkin-action", drainPending);
  drainPending();

  let removeCapListener: (() => void) | null = null;
  if (Capacitor.isNativePlatform()) {
    void LocalNotifications.addListener(
      "localNotificationActionPerformed",
      (event) => {
        const extra = (event.notification?.extra ?? {}) as {
          title?: string;
          isCollege?: boolean;
        };
        const title = extra.title || event.notification?.title || "Task";
        const isCollege = Boolean(extra.isCollege || /\bcollege\b/i.test(title));
        const actionId = event.actionId;

        if (actionId === "going") {
          onAction({ title, outcome: "going", isCollege });
        } else if (actionId === "delay") {
          onAction({ title, outcome: "delayed", delayMinutes: 15, isCollege });
        } else if (actionId === "skip") {
          onAction({ title, outcome: "skipped", isCollege });
        }
      },
    ).then((handle) => {
      removeCapListener = () => {
        void handle.remove();
      };
    });
  }

  return () => {
    window.removeEventListener("unity:checkin-action", drainPending);
    removeCapListener?.();
  };
}

/**
 * Plays a gentle two-tone "ting-tong" chime via Web Audio API.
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

    ring(880, 0.0, 0.48, 0.16);
    ring(659.25, 0.25, 0.62, 0.18);

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 1200);
  } catch {
    // Ignore autoplay restrictions before first user interaction.
  }
}

let channelsInitialized = false;

/**
 * Creates both high-importance Android heads-up notification channels
 * (`unity-chime` and `unity-important`, VISIBILITY_PUBLIC + vibration + ting_tong)
 * and registers the 3 inline action buttons via Capacitor registerActionTypes.
 */
export async function ensureUnityNotificationChannel(): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await LocalNotifications.requestPermissions();
      if (perm.display !== "granted") return false;

      if (!channelsInitialized) {
        channelsInitialized = true;

        await LocalNotifications.createChannel({
          id: UNITY_CHIME_CHANNEL_ID,
          name: "Unity Task Chime",
          description: "Clean ting-tong heads-up reminders for everyday tasks.",
          importance: 4,
          visibility: 1,
          sound: "ting_tong",
          vibration: true,
        });

        await LocalNotifications.createChannel({
          id: UNITY_IMPORTANT_CHANNEL_ID,
          name: "Unity Important Check-Ins",
          description:
            "Persistent heads-up check-ins for College, exams, and 8h Sleep Lock.",
          importance: 4,
          visibility: 1,
          sound: "ting_tong",
          vibration: true,
        });

        await LocalNotifications.registerActionTypes({
          types: [
            {
              id: UNITY_IMPORTANT_ACTION_TYPE_ID,
              actions: [
                { id: "going", title: "Done" },
                { id: "delay", title: "Delay 15m" },
                { id: "skip", title: "Skip", destructive: true },
              ],
            },
          ],
        });
      }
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
 * Fires a heads-up task notification immediately. Important tasks use an
 * ongoing notification on `unity-important` with 3 inline action buttons.
 */
export async function fireTaskNotification(
  title: string,
  body: string,
  isImportant = false,
): Promise<void> {
  playTingTongChime();

  const bridge = getUnityNativeBridge();
  if (isImportant && bridge?.postImportantCheckIn) {
    try {
      bridge.postImportantCheckIn(
        6201,
        title,
        body,
        /\bcollege\b/i.test(title),
      );
      return;
    } catch {
      // Fallback to Capacitor LocalNotifications below.
    }
  }

  if (Capacitor.isNativePlatform()) {
    try {
      const ready = await ensureUnityNotificationChannel();
      if (!ready) return;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: isImportant ? 6201 : Math.floor(Date.now() % 2147483000),
            title,
            body,
            channelId: isImportant
              ? UNITY_IMPORTANT_CHANNEL_ID
              : UNITY_CHIME_CHANNEL_ID,
            sound: "ting_tong",
            ongoing: isImportant,
            actionTypeId: isImportant ? UNITY_IMPORTANT_ACTION_TYPE_ID : undefined,
            extra: {
              title,
              isImportant,
              isCollege: /\bcollege\b/i.test(title),
            },
            schedule: { at: new Date(Date.now() + 250), allowWhileIdle: true },
          },
        ],
      });
    } catch {
      // Non-fatal
    }
    return;
  }

  if (
    typeof window !== "undefined" &&
    "Notification" in window &&
    Notification.permission === "granted"
  ) {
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
  const istToday = formatIstDateKey(now);
  const d = buildIstDate(istToday, hhmm);
  if (!d) return null;
  if (d.getTime() <= now.getTime() + 5000) return null;
  return d;
}

/**
 * Schedules native Android heads-up notifications for today's routine blocks
 * and timed upcoming events (using unity-important + inline actions for important ones).
 */
export async function scheduleNativeDayNotifications(input: {
  blocks: RoutineBlock[];
  tasks: PlannedTask[];
  events: UpcomingEvent[];
  todayKey: string;
  bedtime: string;
  wakeTime: string;
}): Promise<void> {
  syncNativeSleepAlarms(input.bedtime, input.wakeTime);

  const bridge = getUnityNativeBridge();
  if (bridge?.scheduleTaskReminder) {
    // Schedule exact on-the-minute IST alarms natively via AlarmManager.setExactAndAllowWhileIdle.
    let alarmId = 7100;
    for (const block of input.blocks) {
      if (block.offToday || block.id === "sleep") continue;
      bridge.scheduleTaskReminder(
        alarmId++,
        block.title,
        block.startTime,
        Boolean(block.isImportant),
      );
    }
    for (const ev of input.events) {
      if (ev.date !== input.todayKey || !ev.time || ev.time === "all-day") continue;
      if (!nextOccurrenceFromHHmm(ev.time, new Date())) continue;
      bridge.scheduleTaskReminder(
        alarmId++,
        ev.title,
        ev.time,
        ev.isImportant ?? ev.type === "exam",
      );
    }
    return;
  }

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

    for (const block of input.blocks) {
      if (block.offToday || block.id === "sleep") continue;
      const at = nextOccurrenceFromHHmm(block.startTime, now);
      if (!at) continue;
      const important = Boolean(block.isImportant);
      scheduled.push({
        id: nextId++,
        title: important ? `Unity Check-In: ${block.title}` : block.title,
        body: important
          ? `${block.title} ka time ho gaya — ja rahe ho kya?`
          : `Time for ${block.title}.`,
        channelId: important ? UNITY_IMPORTANT_CHANNEL_ID : UNITY_CHIME_CHANNEL_ID,
        sound: "ting_tong",
        ongoing: important,
        actionTypeId: important ? UNITY_IMPORTANT_ACTION_TYPE_ID : undefined,
        schedule: { at, allowWhileIdle: true },
        extra: {
          blockId: block.id,
          title: block.title,
          isImportant: important,
          isCollege: block.id === "college",
        },
      });
    }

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
        channelId: important ? UNITY_IMPORTANT_CHANNEL_ID : UNITY_CHIME_CHANNEL_ID,
        sound: "ting_tong",
        ongoing: important,
        actionTypeId: important ? UNITY_IMPORTANT_ACTION_TYPE_ID : undefined,
        schedule: { at, allowWhileIdle: true },
        extra: {
          eventId: ev.id,
          title: ev.title,
          isImportant: important,
          isCollege: /\bcollege\b/i.test(ev.title),
        },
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
  const nowMin = getIstClockParts().minutesOfDay;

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
