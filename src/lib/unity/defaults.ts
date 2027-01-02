import type {
  DailyLog,
  StillnessState,
  SyllabusSubject,
  TrackId,
  UserSettings,
} from "@/types/unity";

export const STORAGE_KEY = "stillness-os:v1";

export const TRACK_META: Record<
  TrackId,
  { label: string; shortLabel: string; subtitle: string; badge: string }
> = {
  cse: {
    label: "B.Tech CSE — Semester Subjects",
    shortLabel: "B.Tech CSE",
    subtitle: "Target 9+ CGPA with steady concept mastery & clean revision",
    badge: "9+ CGPA Track",
  },
  philosophy: {
    label: "GATE / UGC NET Philosophy (XH-C4)",
    shortLabel: "Philosophy (XH-C4)",
    subtitle: "Slow, deep analytical reading across core philosophical units",
    badge: "XH-C4 Track",
  },
  gov: {
    label: "Gov. Exams (SSC / RRB)",
    shortLabel: "Gov. Exams",
    subtitle: "Consistent speed, accuracy drills & calm recall",
    badge: "SSC / RRB",
  },
};

export const DEFAULT_SETTINGS: UserSettings = {
  bedtime: "21:30",
  sleepDurationMinutes: 480,
  exerciseMinutes: 15,
  meditationMinutes: 120,
  meditationMode: "split",
  meditationAmSplitMinutes: 90,
  meal1Minutes: 25,
  collegeStart: "08:00",
  collegeEnd: "18:00",
  bath1Minutes: 15,
  bath2Minutes: 15,
  commuteToLibraryMinutes: 10,
  commuteHomeMinutes: 10,
  meal2Minutes: 30,
  nightCheckInMinutes: 5,
  currentBookTitle: "Meditations — Marcus Aurelius",
  dailyBookMinutes: 20,
  dailyBookPagesTarget: 15,
  balanceFocus: "balanced",
  manualDayModeOverride: null,
  manualDayModeDate: null,
  unityWakeWordEnabled: false,
  unityVoiceMuted: false,
  unityLanguage: "en-IN",
  distractingApps: ["Instagram", "YouTube", "Reels", "Shorts", "X / Twitter"],
};

function makeTopics(prefix: string, titles: string[]) {
  return titles.map((title, idx) => ({
    id: `${prefix}-t${idx + 1}`,
    title,
    completed: false,
    queued: false,
  }));
}

export const INITIAL_SUBJECTS: SyllabusSubject[] = [
  // 1. B.Tech CSE — Semester Subjects
  {
    id: "cse-ds",
    trackId: "cse",
    name: "Data Science",
    code: "CSE-DS",
    accentNote: "Paste your exact semester syllabus units anytime",
    topics: makeTopics("cse-ds", [
      "Data Wrangling, Cleaning & Exploratory Analysis",
      "Probability Distributions & Hypothesis Testing",
      "Regression, Classification & Evaluation Metrics",
      "Clustering, PCA & Dimensionality Reduction",
      "Data Visualization & Storytelling with Python",
    ]),
  },
  {
    id: "cse-cd",
    trackId: "cse",
    name: "Compiler Design",
    code: "CSE-CD",
    accentNote: "Core syntax & semantic phases",
    topics: makeTopics("cse-cd", [
      "Lexical Analysis & Finite Automata",
      "Context-Free Grammars, LL(1) & Top-Down Parsing",
      "LR(0), SLR, LALR & Bottom-Up Parsing",
      "Syntax-Directed Translation & Intermediate Code",
      "Code Optimization & Target Code Generation",
    ]),
  },
  {
    id: "cse-cn",
    trackId: "cse",
    name: "Computer Networks",
    code: "CSE-CN",
    accentNote: "OSI/TCP-IP fundamentals & protocols",
    topics: makeTopics("cse-cn", [
      "OSI & TCP/IP Reference Models",
      "Data Link Layer: Framing, Error Control & MAC",
      "Network Layer: IPv4/IPv6 Subnetting & Routing (OSPF/BGP)",
      "Transport Layer: TCP Congestion Control & UDP",
      "Application Layer: HTTP, DNS, SMTP & TLS",
    ]),
  },
  {
    id: "cse-se",
    trackId: "cse",
    name: "Software Engineering",
    code: "CSE-SE",
    accentNote: "Architecture, lifecycle & testing",
    topics: makeTopics("cse-se", [
      "SDLC Models: Agile, Waterfall & Spiral",
      "Requirements Engineering & SRS Documentation",
      "Software Design, Cohesion, Coupling & UML",
      "Testing Strategies: Unit, Integration & Regression",
      "Effort Estimation (COCOMO) & Maintenance",
    ]),
  },

  // 2. GATE / UGC NET Philosophy (XH-C4)
  {
    id: "phil-indian",
    trackId: "philosophy",
    name: "Classical Indian Philosophy",
    code: "XH-C4 · U1",
    accentNote: "Orthodox & heterodox schools",
    topics: makeTopics("phil-indian", [
      "Carvaka, Jainism & Buddhism (Four Noble Truths, Pratityasamutpada)",
      "Nyaya-Vaisheshika: Pramanas & Theory of Causation",
      "Samkhya-Yoga: Prakriti, Purusha & Satkaryavada",
      "Purva Mimamsa: Sabda, Dharma & Theories of Error",
      "Vedanta: Advaita, Visistadvaita & Dvaita",
    ]),
  },
  {
    id: "phil-western",
    trackId: "philosophy",
    name: "Western Philosophy",
    code: "XH-C4 · U2",
    accentNote: "Ancient through modern epistemology",
    topics: makeTopics("phil-western", [
      "Ancient Greek: Socrates, Plato (Forms) & Aristotle (Causation)",
      "Rationalism: Descartes, Spinoza & Leibniz",
      "Empiricism: Locke, Berkeley & Hume",
      "Kant: Synthetic A Priori, Categories & Phenomena/Noumena",
      "Contemporary: Husserl, Heidegger, Wittgenstein & Russell",
    ]),
  },
  {
    id: "phil-logic",
    trackId: "philosophy",
    name: "Symbolic Logic",
    code: "XH-C4 · U3",
    accentNote: "Formal proofs & predicate calculus",
    topics: makeTopics("phil-logic", [
      "Propositional Logic: Truth Tables & Equivalence",
      "Rules of Inference & Natural Deduction Proofs",
      "Quantification Theory & Predicate Logic",
      "Syllogistic Reasoning & Venn Diagrams",
      "Informal Fallacies & Logical Paradoxes",
    ]),
  },
  {
    id: "phil-ethics",
    trackId: "philosophy",
    name: "Ethics",
    code: "XH-C4 · U4",
    accentNote: "Normative, meta-ethics & Indian ethics",
    topics: makeTopics("phil-ethics", [
      "Virtue Ethics (Aristotle) & Deontology (Kant)",
      "Utilitarianism: Bentham & J.S. Mill",
      "Indian Ethics: Nishkama Karma, Purusharthas & Ahimsa",
      "Meta-Ethics: Cognitivism, Emotivism & Naturalism",
      "Applied Ethics: Bioethics, Environment & Justice",
    ]),
  },
  {
    id: "phil-rc",
    trackId: "philosophy",
    name: "Reasoning & Comprehension",
    code: "XH-C4 · GA",
    accentNote: "Analytical reading & verbal precision",
    topics: makeTopics("phil-rc", [
      "Argument Structure: Premises, Assumptions & Conclusions",
      "Dense Philosophical Passage Comprehension",
      "Critical Evaluation: Strengthen & Weaken Arguments",
      "Analytical Analogies & Inference Drills",
    ]),
  },

  // 3. Gov. Exams (SSC / RRB)
  {
    id: "gov-quant",
    trackId: "gov",
    name: "Quant",
    code: "SSC/RRB",
    accentNote: "Arithmetic & advance math drills",
    topics: makeTopics("gov-quant", [
      "Percentages, Ratio, Proportion & Mixtures",
      "Profit, Loss, Discount & Simple/Compound Interest",
      "Time, Work, Pipes & Speed-Distance-Time",
      "Algebra, Geometry & Mensuration Basics",
      "Trigonometry & Data Interpretation Sets",
    ]),
  },
  {
    id: "gov-reasoning",
    trackId: "gov",
    name: "Reasoning",
    code: "SSC/RRB",
    accentNote: "Pattern fluency & timed sets",
    topics: makeTopics("gov-reasoning", [
      "Analogy, Number Series & Coding-Decoding",
      "Blood Relations, Direction Sense & Ranking",
      "Syllogisms, Statements & Conclusions",
      "Seating Arrangement & Puzzles",
      "Non-Verbal Mirror, Folding & Figure Counting",
    ]),
  },
  {
    id: "gov-english",
    trackId: "gov",
    name: "English",
    code: "SSC/RRB",
    accentNote: "Grammar clarity & vocabulary",
    topics: makeTopics("gov-english", [
      "Subject-Verb Agreement & Tenses Error Spotting",
      "Active/Passive Voice & Direct/Indirect Speech",
      "Synonyms, Antonyms, Idioms & One-Word Substitution",
      "Cloze Test & Para-Jumbles Practice",
    ]),
  },
  {
    id: "gov-gk",
    trackId: "gov",
    name: "Static GK",
    code: "SSC/RRB",
    accentNote: "High-yield factual revision",
    topics: makeTopics("gov-gk", [
      "Indian Polity: Constitution, Articles & Amendments",
      "Modern Indian History & National Movement",
      "Indian Geography: Rivers, Passes & National Parks",
      "General Science: Physics, Chemistry & Biology Basics",
      "Culture, Awards, Books & Important Days",
    ]),
  },
];

export function formatLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getDefaultState(): StillnessState {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    subjects: INITIAL_SUBJECTS.map((subject) => ({
      ...subject,
      topics: subject.topics.map((topic) => ({ ...topic })),
    })),
    logs: [],
    latestPlan: null,
    lastUpdatedAt: "",
  };
}

/** Optional 7-day sample log generator so users can immediately test the AI learning loop */
export function buildSampleSevenDayLogs(settings: UserSettings): DailyLog[] {
  const samples: Array<{
    daysAgo: number;
    energy: DailyLog["energy"];
    note: string;
    medDone: boolean;
    medMinutes: number;
    libraryDone: boolean;
    exerciseDone: boolean;
    bookPages: number;
    carryover: string[];
    topicIds: string[];
  }> = [
    {
      daysAgo: 7,
      energy: "medium",
      note: "Steady start to the week. Finished compiler lexical notes cleanly.",
      medDone: true,
      medMinutes: 180,
      libraryDone: true,
      exerciseDone: true,
      bookPages: 14,
      carryover: [],
      topicIds: ["cse-cd-t1"],
    },
    {
      daysAgo: 6,
      energy: "low",
      note: "Tired after college lab. 3h morning meditation felt too heavy before 08:00.",
      medDone: false,
      medMinutes: 180,
      libraryDone: true,
      exerciseDone: true,
      bookPages: 8,
      carryover: ["Symbolic Logic natural deduction set"],
      topicIds: ["cse-cn-t1"],
    },
    {
      daysAgo: 5,
      energy: "medium",
      note: "Slept 8h sharp, felt much calmer. Got stuck on Symbolic Logic quantifiers.",
      medDone: false,
      medMinutes: 180,
      libraryDone: true,
      exerciseDone: false,
      bookPages: 12,
      carryover: ["Symbolic Logic quantifiers"],
      topicIds: ["gov-quant-t1"],
    },
    {
      daysAgo: 4,
      energy: "low",
      note: "Long college afternoon. Evening split meditation would have been easier.",
      medDone: false,
      medMinutes: 180,
      libraryDone: false,
      exerciseDone: true,
      bookPages: 5,
      carryover: ["Data Science regression review", "Symbolic Logic quantifiers"],
      topicIds: [],
    },
    {
      daysAgo: 3,
      energy: "high",
      note: "Protected 8h sleep and split meditation 90m/30m — surprisingly clear mind.",
      medDone: true,
      medMinutes: 120,
      libraryDone: true,
      exerciseDone: true,
      bookPages: 18,
      carryover: [],
      topicIds: ["cse-ds-t1", "phil-indian-t1"],
    },
    {
      daysAgo: 2,
      energy: "high",
      note: "Completed CSE networks quickly; Philosophy reading still needed extra stillness.",
      medDone: true,
      medMinutes: 120,
      libraryDone: true,
      exerciseDone: true,
      bookPages: 16,
      carryover: ["Western Philosophy Kant notes"],
      topicIds: ["cse-cn-t2", "cse-se-t1"],
    },
    {
      daysAgo: 1,
      energy: "medium",
      note: "Good calm energy. Tired after college lab but finished 15 pages before sleep.",
      medDone: true,
      medMinutes: 120,
      libraryDone: true,
      exerciseDone: true,
      bookPages: 15,
      carryover: ["Symbolic Logic predicate proofs"],
      topicIds: ["gov-reasoning-t1"],
    },
  ];

  const now = new Date();
  return samples.map((s) => {
    const d = new Date(now);
    d.setDate(d.getDate() - s.daysAgo);
    const isSun = d.getDay() === 0;
    return {
      date: formatLocalDateKey(d),
      dayMode: isSun ? "sunday" : "college",
      completedBlocks: {
        sleep: true,
        "bath-1": true,
        exercise: s.exerciseDone,
        meditation: s.medDone,
        "meal-1": true,
        college: !isSun,
        "bath-2": true,
        "commute-library": s.libraryDone,
        library: s.libraryDone,
        "commute-home": s.libraryDone,
        "meal-2": true,
        "night-checkin": true,
      },
      energy: s.energy,
      note: s.note,
      carryoverTasks: s.carryover,
      completedTopicIds: s.topicIds,
      bookReading: {
        title: settings.currentBookTitle || "Meditations — Marcus Aurelius",
        pagesRead: s.bookPages,
      },
      sleepHoursLocked: 8,
      meditationMinutesPlanned: s.medMinutes,
      meditationModePlanned: s.medMinutes === 180 ? "single" : "split",
      checkedInAt: d.toISOString(),
      checkInCompleted: true,
    };
  });
}
