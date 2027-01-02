"use client";

import React, { useMemo, useState } from "react";
import {
  BookOpenCheck,
  Bookmark,
  BookmarkCheck,
  Check,
  ListPlus,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { TrackId } from "@/types/unity";
import { useStillness } from "@/context/unity-context";
import { TRACK_META } from "@/lib/unity/defaults";
import { TRACK_COLOR_BAR } from "@/components/unity/category-style";

const TRACK_TABS: TrackId[] = ["cse", "philosophy", "gov"];

export default function SyllabusPage() {
  const {
    state,
    hydrated,
    queuedTopics,
    addSubject,
    updateSubject,
    deleteSubject,
    addTopicsBulk,
    toggleTopicComplete,
    toggleTopicQueued,
    deleteTopic,
  } = useStillness();

  const [activeTrack, setActiveTrack] = useState<TrackId>("cse");
  const [newSubjectName, setNewSubjectName] = useState("");
  const [newSubjectCode, setNewSubjectCode] = useState("");
  const [showAddSubject, setShowAddSubject] = useState(false);

  const [pasteTargetId, setPasteTargetId] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);

  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  const trackSubjects = useMemo(
    () => state.subjects.filter((s) => s.trackId === activeTrack),
    [state.subjects, activeTrack]
  );

  const trackProgress = useMemo(() => {
    const total = trackSubjects.reduce((sum, s) => sum + s.topics.length, 0);
    const done = trackSubjects.reduce(
      (sum, s) => sum + s.topics.filter((t) => t.completed).length,
      0
    );
    return {
      total,
      done,
      pct: total > 0 ? Math.round((done / total) * 100) : 0,
    };
  }, [trackSubjects]);

  const handleAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjectName.trim()) return;
    addSubject(activeTrack, newSubjectName, newSubjectCode);
    setNewSubjectName("");
    setNewSubjectCode("");
    setShowAddSubject(false);
  };

  const handleBulkPaste = (subjectId: string) => {
    const added = addTopicsBulk(subjectId, pasteText);
    if (added > 0) {
      setPasteFeedback(`Added ${added} topic${added === 1 ? "" : "s"} from pasted text.`);
      setPasteText("");
      setPasteTargetId(null);
      setTimeout(() => setPasteFeedback(null), 3000);
    }
  };

  const saveEditName = (subjectId: string) => {
    if (editingName.trim()) {
      updateSubject(subjectId, { name: editingName.trim() });
    }
    setEditingSubjectId(null);
  };

  if (!hydrated) {
    return <div className="h-96 rounded-2xl bg-slate-800/40 animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-300/90">
            <BookOpenCheck className="h-3.5 w-3.5" />
            <span>3-Track Mastery Ledger</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-50">
            Syllabus & Subject Tracker
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Paste multi-line semester units to auto-split into checkable topics. Queue any
            topic directly into tomorrow&apos;s Library session.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddSubject((v) => !v)}
          className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/25"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Subject</span>
        </button>
      </header>

      {/* 3 Track Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {TRACK_TABS.map((trackId) => {
          const meta = TRACK_META[trackId];
          const subs = state.subjects.filter((s) => s.trackId === trackId);
          const total = subs.reduce((sum, s) => sum + s.topics.length, 0);
          const done = subs.reduce(
            (sum, s) => sum + s.topics.filter((t) => t.completed).length,
            0
          );
          const pct = total > 0 ? Math.round((done / total) * 100) : 0;
          const isActive = activeTrack === trackId;

          return (
            <button
              key={trackId}
              type="button"
              onClick={() => {
                setActiveTrack(trackId);
                setPasteTargetId(null);
              }}
              className={`rounded-2xl border p-4 text-left transition ${
                isActive
                  ? "border-emerald-400/35 bg-emerald-500/[0.08] shadow-sm"
                  : "border-slate-800/90 bg-slate-900/50 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-emerald-300/90">
                  {meta.badge}
                </span>
                <span className="font-mono text-xs text-slate-300">
                  {done}/{total} ({pct}%)
                </span>
              </div>
              <div className="mt-1.5 text-sm font-semibold text-slate-50">
                {meta.shortLabel}
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${TRACK_COLOR_BAR[trackId]}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Track summary + Queue tray */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/50 px-4 py-3">
        <div>
          <div className="text-sm font-semibold text-slate-100">
            {TRACK_META[activeTrack].label}
          </div>
          <div className="text-xs text-slate-400">
            {TRACK_META[activeTrack].subtitle} · {trackProgress.done} of{" "}
            {trackProgress.total} topics done ({trackProgress.pct}%)
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-emerald-200">
          <BookmarkCheck className="h-4 w-4 text-emerald-300" />
          <span>
            <strong className="font-mono">{queuedTopics.length}</strong> queued for
            Library
          </span>
        </div>
      </div>

      {pasteFeedback && (
        <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-200">
          {pasteFeedback}
        </div>
      )}

      {/* Inline Add Subject Form */}
      {showAddSubject && (
        <form
          onSubmit={handleAddSubject}
          className="rounded-2xl border border-emerald-400/25 bg-slate-900/75 p-4 flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            required
            value={newSubjectName}
            onChange={(e) => setNewSubjectName(e.target.value)}
            placeholder="Subject name (e.g., Operating Systems, Indian Logic)"
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950/60 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400/60 focus:outline-none"
          />
          <input
            type="text"
            value={newSubjectCode}
            onChange={(e) => setNewSubjectCode(e.target.value)}
            placeholder="Code (optional)"
            className="sm:w-36 rounded-xl border border-slate-700 bg-slate-950/60 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400/60 focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="rounded-xl bg-emerald-400/90 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-300 transition"
            >
              Create
            </button>
            <button
              type="button"
              onClick={() => setShowAddSubject(false)}
              className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-400 hover:text-slate-200"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Subject Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {trackSubjects.map((subject) => {
          const total = subject.topics.length;
          const done = subject.topics.filter((t) => t.completed).length;
          const pct = total > 0 ? Math.round((done / total) * 100) : 0;
          const isPasteOpen = pasteTargetId === subject.id;
          const isEditing = editingSubjectId === subject.id;

          return (
            <article
              key={subject.id}
              className="flex flex-col rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4 sm:p-5 space-y-4"
            >
              {/* Subject Header */}
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") saveEditName(subject.id);
                          }}
                          autoFocus
                          className="w-full rounded-lg border border-emerald-400/40 bg-slate-950 px-2.5 py-1 text-sm text-slate-100 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => saveEditName(subject.id)}
                          className="rounded-lg bg-emerald-400/20 px-2 py-1 text-xs text-emerald-200"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold text-slate-50">
                          {subject.name}
                        </h2>
                        {subject.code && (
                          <span className="rounded-md border border-slate-700 bg-slate-800/70 px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
                            {subject.code}
                          </span>
                        )}
                      </div>
                    )}
                    {subject.accentNote && (
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {subject.accentNote}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPasteTargetId(isPasteOpen ? null : subject.id);
                        setPasteText("");
                      }}
                      title="Paste multi-line units/topics"
                      className="rounded-lg border border-slate-700/80 bg-slate-800/60 p-1.5 text-slate-300 transition hover:border-emerald-400/40 hover:text-emerald-200"
                    >
                      <ListPlus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSubjectId(subject.id);
                        setEditingName(subject.name);
                      }}
                      title="Rename subject"
                      className="rounded-lg border border-slate-700/80 bg-slate-800/60 p-1.5 text-slate-400 transition hover:text-slate-100"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSubject(subject.id)}
                      title="Delete subject"
                      className="rounded-lg border border-slate-700/80 bg-slate-800/60 p-1.5 text-slate-400 transition hover:border-rose-400/40 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                    <span>
                      {done}/{total} completed
                    </span>
                    <span className="text-emerald-300">{pct}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-emerald-400/85 transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Multi-line Paste Auto-Splitter */}
              {isPasteOpen && (
                <div className="rounded-xl border border-emerald-400/25 bg-slate-950/60 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-emerald-200">
                    <span>Paste syllabus units / topics (one per line)</span>
                    <button
                      type="button"
                      onClick={() => setPasteTargetId(null)}
                      className="text-slate-400 hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder={`Unit 1: Regular Expressions\nUnit 2: CFG & Parsing\n- Semantic Analysis\n- Code Optimization`}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleBulkPaste(subject.id)}
                      className="rounded-lg bg-emerald-400/90 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-300 transition"
                    >
                      Split into Checkable Topics
                    </button>
                  </div>
                </div>
              )}

              {/* Topics List */}
              {subject.topics.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700/70 bg-slate-950/30 p-3.5 text-xs text-slate-400">
                  No topics yet — tap the list icon above to paste your syllabus units.
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {subject.topics.map((topic) => (
                    <li
                      key={topic.id}
                      className={`group flex items-start gap-2.5 rounded-xl border px-3 py-2 transition ${
                        topic.completed
                          ? "border-slate-800/70 bg-slate-950/30 opacity-70"
                          : topic.queued
                            ? "border-emerald-400/30 bg-emerald-500/[0.06]"
                            : "border-slate-800/80 bg-slate-950/45 hover:border-slate-700"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleTopicComplete(subject.id, topic.id)}
                        aria-label={`Toggle ${topic.title}`}
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                          topic.completed
                            ? "border-emerald-200 bg-emerald-400 text-slate-950"
                            : "border-slate-600 bg-transparent text-transparent hover:border-emerald-400/60"
                        }`}
                      >
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </button>

                      <span
                        className={`flex-1 text-xs leading-relaxed ${
                          topic.completed
                            ? "line-through text-slate-400"
                            : "text-slate-200"
                        }`}
                      >
                        {topic.title}
                      </span>

                      <div className="flex items-center gap-1 shrink-0">
                        {!topic.completed && (
                          <button
                            type="button"
                            onClick={() => toggleTopicQueued(subject.id, topic.id)}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition ${
                              topic.queued
                                ? "border-emerald-300/40 bg-emerald-400/20 text-emerald-100"
                                : "border-slate-700/80 bg-slate-900/70 text-slate-400 hover:border-emerald-400/40 hover:text-emerald-200"
                            }`}
                          >
                            {topic.queued ? (
                              <>
                                <BookmarkCheck className="h-2.5 w-2.5" />
                                <span>Queued</span>
                              </>
                            ) : (
                              <>
                                <Bookmark className="h-2.5 w-2.5" />
                                <span>Queue for Library</span>
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteTopic(subject.id, topic.id)}
                          aria-label="Delete topic"
                          className="rounded-md p-1 text-slate-600 opacity-0 group-hover:opacity-100 hover:text-rose-300 transition"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
