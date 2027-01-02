import type {
  AIPlanRequestPayload,
  AIPlanResult,
  MeditationMode,
  PlannedTask,
  TrackId,
} from "@/types/unity";
import { formatDuration, formatMinutesToTime, parseTimeToMinutes } from "@/lib/unity/schedule";

export function slotTasksIntoLibraryWindow(
  tasks: PlannedTask[],
  libraryStart: string,
  libraryWindowMinutes: number
): { slotted: PlannedTask[]; overflow: PlannedTask[] } {
  const startMin = parseTimeToMinutes(libraryStart);
  let used = 0;
  const slotted: PlannedTask[] = [];
  const overflow: PlannedTask[] = [];

  for (const raw of tasks) {
    const duration = Math.max(10, Math.min(180, Math.round(raw.durationMinutes || 30)));
    if (used + duration <= libraryWindowMinutes) {
      const slotStart = formatMinutesToTime(startMin + used);
      const slotEnd = formatMinutesToTime(startMin + used + duration);
      slotted.push({
        ...raw,
        durationMinutes: duration,
        slotLabel: `${slotStart}–${slotEnd}`,
      });
      used += duration;
    } else if (libraryWindowMinutes - used >= 20 && raw.track !== "reading") {
      // Gently trim last block only if >=20m remain, pushing remainder note to Sunday
      const remaining = libraryWindowMinutes - used;
      const slotStart = formatMinutesToTime(startMin + used);
      const slotEnd = formatMinutesToTime(startMin + used + remaining);
      slotted.push({
        ...raw,
        durationMinutes: remaining,
        slotLabel: `${slotStart}–${slotEnd}`,
        reason: raw.reason
          ? `${raw.reason} (trimmed to fit window)`
          : "Trimmed to protect 8h sleep lock",
      });
      used = libraryWindowMinutes;
    } else {
      overflow.push({
        ...raw,
        durationMinutes: duration,
        slotLabel: "Sunday Queue",
      });
    }
  }

  return { slotted, overflow };
}

export function analyzeRecentLogs(payload: AIPlanRequestPayload) {
  const logs = [...payload.recentLogs]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-7);

  const weekdayLogs = logs.filter((l) => l.dayMode === "college");
  const weekday3hMisses = weekdayLogs.filter(
    (l) => l.meditationMinutesPlanned >= 170 && !l.completedBlocks.meditation
  ).length;

  const medAttempted = logs.length;
  const medDone = logs.filter((l) => l.completedBlocks.meditation).length;
  const medRate = medAttempted > 0 ? medDone / medAttempted : 1;

  const sleepDone = logs.filter((l) => l.completedBlocks.sleep).length;
  const sleepRate = logs.length > 0 ? sleepDone / logs.length : 1;

  const lowEnergyDays = logs.filter((l) => l.energy === "low").length;
  const highEnergyDays = logs.filter((l) => l.energy === "high").length;

  const notesJoined = [
    ...logs.map((l) => l.note),
    payload.todayNote ?? "",
  ]
    .join(" ")
    .toLowerCase();

  const fatigueSignal =
    lowEnergyDays >= 2 ||
    payload.todayEnergy === "low" ||
    /tired|exhaust|fatigue|drain|heavy|lab/.test(notesJoined);

  const stuckSignal = /stuck|confus|hard|difficult|symbolic logic|logic/.test(notesJoined);

  // Track completion velocity from syllabus + completed topics
  const trackStats: Record<TrackId, { total: number; done: number; pct: number }> = {
    cse: { total: 0, done: 0, pct: 0 },
    philosophy: { total: 0, done: 0, pct: 0 },
    gov: { total: 0, done: 0, pct: 0 },
  };
  for (const subject of payload.subjects) {
    const stat = trackStats[subject.trackId];
    stat.total += subject.topics.length;
    stat.done += subject.topics.filter((t) => t.completed).length;
  }
  (Object.keys(trackStats) as TrackId[]).forEach((k) => {
    trackStats[k].pct =
      trackStats[k].total > 0 ? trackStats[k].done / trackStats[k].total : 0;
  });

  const avgBookPages =
    logs.length > 0
      ? Math.round(
          logs.reduce((acc, l) => acc + (l.bookReading?.pagesRead || 0), 0) / logs.length
        )
      : payload.todayBookPages ?? 0;

  return {
    logCount: logs.length,
    weekday3hMisses,
    medRate,
    medDone,
    medAttempted,
    sleepRate,
    lowEnergyDays,
    highEnergyDays,
    fatigueSignal,
    stuckSignal,
    trackStats,
    avgBookPages,
  };
}

/**
 * Smart rule-based adaptive fallback when GEMINI_API_KEY is absent or offline.
 * Strictly protects 8h sleep and produces honest, calm coaching from the last 7 days.
 */
export function buildRuleBasedPlan(payload: AIPlanRequestPayload): AIPlanResult {
  const insights = analyzeRecentLogs(payload);
  const adjustments: string[] = [];
  let suggestedMeditation: AIPlanResult["suggestedMeditation"];

  // 1. Meditation adaptation
  if (insights.weekday3hMisses >= 2) {
    const targetMode: MeditationMode = "split";
    suggestedMeditation = {
      minutes: 120,
      mode: targetMode,
      reason: `You missed 3h meditation ${insights.weekday3hMisses} times on college days. Lowering to 2h split AM/PM keeps stillness sustainable without rushing into college.`,
    };
    adjustments.push(
      `Suggested Split 2h meditation (detected ${insights.weekday3hMisses} missed 3h weekday sessions).`
    );
  } else if (payload.settings.meditationMinutes >= 170 && payload.targetDayMode === "college" && insights.fatigueSignal) {
    suggestedMeditation = {
      minutes: 120,
      mode: "split",
      reason: "Fatigue signals showed up recently; a gentler 2h split session preserves both stillness and 8h sleep.",
    };
    adjustments.push("Recommended lighter 2h Split AM/PM meditation while energy rebounds.");
  }

  // 2. Track rebalancing
  const trackOrder: TrackId[] = ["cse", "philosophy", "gov"];
  let priorityTrack: TrackId = "philosophy";
  if (payload.settings.balanceFocus !== "balanced") {
    priorityTrack = payload.settings.balanceFocus;
    adjustments.push(`Tilted Library priority toward ${priorityTrack.toUpperCase()} per your Settings.`);
  } else {
    // Pick the track with lowest completion %, giving slight edge if CSE is well ahead of Philosophy
    priorityTrack = [...trackOrder].sort(
      (a, b) => insights.trackStats[a].pct - insights.trackStats[b].pct
    )[0];
    if (insights.trackStats.cse.pct - insights.trackStats.philosophy.pct >= 0.12) {
      priorityTrack = "philosophy";
      adjustments.push(
        "CSE is pacing ahead of Philosophy (XH-C4); rebalanced extra calm reading time to Philosophy."
      );
    } else if (insights.stuckSignal) {
      priorityTrack = "philosophy";
      adjustments.push(
        "Noted friction around complex logic/reading — gave Philosophy a shorter, unhurried deep block."
      );
    }
  }

  // 3. Collect candidate tasks
  const candidates: PlannedTask[] = [];
  const overflowOnly: PlannedTask[] = [];

  // Carryover items from check-in text + latest logs
  const carryoverLines = payload.carryoverText
    .split(/\r?\n|;|,/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);

  const uniqueCarryover = Array.from(new Set(carryoverLines));

  // Add queued topics first
  const seenTopics = new Set<string>();
  uniqueCarryover.forEach((line, idx) => {
    const isLogicOrPhil = /logic|kant|vedanta|nyaya|ethics|philosophy|western|indian/i.test(line);
    const isGov = /quant|ssc|rrb|gk|polity|reasoning|english|vocab/i.test(line);
    const track: TrackId = isLogicOrPhil ? "philosophy" : isGov ? "gov" : "cse";
    const task: PlannedTask = {
      id: `carry-${idx + 1}`,
      title: line,
      track,
      durationMinutes: insights.fatigueSignal ? 30 : 40,
      reason: "Carried over gently from your check-in so nothing feels dropped.",
    };
    if (idx < (payload.targetDayMode === "sunday" ? 4 : 2)) {
      candidates.push(task);
    } else {
      overflowOnly.push(task);
    }
  });

  for (const qt of payload.queuedTopics) {
    if (seenTopics.has(qt.id)) continue;
    seenTopics.add(qt.id);
    candidates.push({
      id: `q-${qt.id}`,
      title: `${qt.subjectName}: ${qt.title}`,
      track: qt.trackId,
      topicId: qt.id,
      subjectName: qt.subjectName,
      durationMinutes:
        payload.targetDayMode === "sunday"
          ? 55
          : insights.fatigueSignal
            ? 30
            : 40,
      reason: "Queued from your Syllabus tracker.",
    });
  }

  // Fill remaining with uncompleted topics balanced across tracks
  const orderedTracks: TrackId[] = [
    priorityTrack,
    ...trackOrder.filter((t) => t !== priorityTrack),
  ];

  const getNextTopics = (trackId: TrackId, limit: number) => {
    const items: Array<{ id: string; title: string; subjectName: string }> = [];
    for (const sub of payload.subjects) {
      if (sub.trackId !== trackId) continue;
      for (const topic of sub.topics) {
        if (!topic.completed && !seenTopics.has(topic.id)) {
          items.push({ id: topic.id, title: topic.title, subjectName: sub.name });
        }
      }
    }
    return items.slice(0, limit);
  };

  const maxAutoPerTrack = payload.targetDayMode === "sunday" ? 2 : 1;
  for (const track of orderedTracks) {
    const picks = getNextTopics(track, maxAutoPerTrack);
    for (const pick of picks) {
      seenTopics.add(pick.id);
      const baseMins =
        payload.targetDayMode === "sunday"
          ? 60
          : track === priorityTrack
            ? insights.fatigueSignal
              ? 35
              : 45
            : 30;
      candidates.push({
        id: `auto-${pick.id}`,
        title: `${pick.subjectName}: ${pick.title}`,
        track,
        topicId: pick.id,
        subjectName: pick.subjectName,
        durationMinutes: baseMins,
        reason:
          track === priorityTrack
            ? `Priority track rebalance (${track.toUpperCase()})`
            : "Steady touchpoint to keep momentum calm.",
      });
    }
  }

  // Gentle stillness buffer on fatigue days
  if (insights.fatigueSignal && payload.libraryWindowMinutes >= 90) {
    candidates.splice(1, 0, {
      id: "breath-buffer",
      title: "Quiet reset & hydration pause",
      track: "buffer",
      durationMinutes: 10,
      reason: "Added a gentle pause because recent energy felt low.",
    });
    adjustments.push("Inserted a 10m calm reset inside the Library session due to fatigue signals.");
  }

  // Always reserve Book Reading inside Library Session
  const bookMins = Math.min(
    Math.max(15, payload.settings.dailyBookMinutes || 20),
    Math.max(15, Math.floor(payload.libraryWindowMinutes * 0.3))
  );
  const bookTask: PlannedTask = {
    id: "book-reading",
    title: `Book Reading: ${payload.settings.currentBookTitle || "Evening Reading"}`,
    track: "reading",
    durationMinutes: bookMins,
    reason:
      insights.avgBookPages > 0
        ? `Keeping your ${insights.avgBookPages} pages/day calm reading rhythm.`
        : `Target ~${payload.settings.dailyBookPagesTarget} unhurried pages before commute home.`,
  };

  // Slot tasks strictly inside Library window, reserving book reading
  const studyBudget = Math.max(0, payload.libraryWindowMinutes - bookMins);
  const { slotted: slottedStudy, overflow: studyOverflow } = slotTasksIntoLibraryWindow(
    candidates,
    payload.libraryStart,
    studyBudget
  );

  // Append book reading at end of Library session
  const studyUsed = slottedStudy.reduce((sum, t) => sum + t.durationMinutes, 0);
  const bookStartMin = parseTimeToMinutes(payload.libraryStart) + studyUsed;
  const slottedBook: PlannedTask = {
    ...bookTask,
    slotLabel: `${formatMinutesToTime(bookStartMin)}–${formatMinutesToTime(bookStartMin + bookMins)}`,
  };

  const tomorrowPlan =
    payload.libraryWindowMinutes >= bookMins
      ? [...slottedStudy, slottedBook]
      : slottedStudy;

  const sundayQueue = [...overflowOnly, ...studyOverflow].slice(0, 8);

  if (sundayQueue.length > 0 && payload.targetDayMode === "college") {
    adjustments.push(
      `Moved ${sundayQueue.length} overflow task${sundayQueue.length > 1 ? "s" : ""} to Sunday so tomorrow stays calm.`
    );
  }
  adjustments.push("Protected 8h sleep lock (never reduced), meals, baths, college & 10m commutes.");

  // Craft calm, candid coachNote (2–3 sentences)
  const dayLabel = payload.targetDayMode === "sunday" ? "Sunday Open Day" : "College Day";
  const sentences: string[] = [];
  if (insights.logCount === 0) {
    sentences.push(
      `Tomorrow is a ${dayLabel} with ${formatDuration(payload.libraryWindowMinutes)} of open Library focus while your 8h sleep remains strictly locked.`
    );
    sentences.push(
      `I kept the load light and balanced across your tracks plus ${bookMins}m of unhurried book reading, pushing extras to Sunday so nothing feels cramped.`
    );
  } else {
    const energySummary = insights.fatigueSignal
      ? `Your last ${insights.logCount} days show signs of fatigue${insights.lowEnergyDays ? ` (${insights.lowEnergyDays} low-energy day${insights.lowEnergyDays > 1 ? "s" : ""})` : ""}, so I trimmed block intensity rather than touching your 8h sleep.`
      : `Across the last ${insights.logCount} days you kept a steady rhythm (${Math.round(insights.sleepRate * 100)}% sleep lock, ${Math.round(insights.medRate * 100)}% meditation).`;
    sentences.push(energySummary);

    if (insights.weekday3hMisses >= 2) {
      sentences.push(
        `Since 3h weekday meditation slipped ${insights.weekday3hMisses} times, consider splitting 2h AM/PM so mornings into 08:00 college breathe easier.`
      );
    } else if (insights.stuckSignal) {
      sentences.push(
        `Because complex logic or reading friction appeared in your notes, I placed calm, bite-sized ${priorityTrack.toUpperCase()} focus inside your ${formatDuration(payload.libraryWindowMinutes)} Library window and moved overflow to Sunday.`
      );
    } else {
      sentences.push(
        `Tomorrow's ${formatDuration(payload.libraryWindowMinutes)} Library window leans slightly toward ${priorityTrack.toUpperCase()} with ${bookMins}m reserved for reading, and ${sundayQueue.length} overflow task${sundayQueue.length === 1 ? "" : "s"} parked on Sunday.`
      );
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    targetDate: payload.targetDate,
    targetDayMode: payload.targetDayMode,
    source: "rule-based",
    coachNote: sentences.join(" "),
    tomorrowPlan,
    sundayQueue,
    adjustments,
    sleepLockedConfirmed: true,
    suggestedMeditation,
  };
}
