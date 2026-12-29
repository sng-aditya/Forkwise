import React from 'react';
import { ArrowLeft, Cpu, Lock, ShieldCheck, Sparkles } from 'lucide-react';

interface InfoPageProps {
  onBack: () => void;
}

export const AboutUsPage: React.FC<InfoPageProps> = ({ onBack }) => (
  <div className="max-w-[900px] mx-auto px-4 py-8 flex flex-col gap-6">
    <button
      type="button"
      onClick={onBack}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white w-fit cursor-pointer"
    >
      <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back to Play
    </button>

    <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-6 md:p-8 flex flex-col gap-4">
      <h1 className="text-3xl font-bold text-white" style={{ fontFamily: "var(--font-ui)" }}>
        About Forkwise
      </h1>
      <p className="text-sm text-slate-300 leading-relaxed">
        Forkwise is a local-first chess analysis and improvement platform built around a simple
        belief: players don&apos;t just need an evaluation number — they need to understand{' '}
        <em>why</em> a move was a mistake and how to avoid repeating it.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
        <div className="bg-slate-950/70 border border-white/10 rounded-xl p-4 flex flex-col gap-1.5">
          <Cpu className="w-5 h-5 text-emerald-400" />
          <h3 className="text-sm font-bold text-white">Local Engine Power</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Analysis runs directly in your browser using Stockfish 19 NNUE WebAssembly — no waiting
            on paid queues.
          </p>
        </div>

        <div className="bg-slate-950/70 border border-white/10 rounded-xl p-4 flex flex-col gap-1.5">
          <Sparkles className="w-5 h-5 text-amber-400" />
          <h3 className="text-sm font-bold text-white">Learn From Mistakes</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Every blunder, mistake, and missed tactic becomes an interactive puzzle inside your
            personal Training Centre.
          </p>
        </div>

        <div className="bg-slate-950/70 border border-white/10 rounded-xl p-4 flex flex-col gap-1.5">
          <ShieldCheck className="w-5 h-5 text-sky-400" />
          <h3 className="text-sm font-bold text-white">Open Chess Standards</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Built with open-source Lichess accuracy math, ECO opening data, FIDE rules, and
            client-side ONNX screenshot recognition.
          </p>
        </div>
      </div>
    </div>
  </div>
);

export const PrivacyPolicyPage: React.FC<InfoPageProps> = ({ onBack }) => (
  <div className="max-w-[900px] mx-auto px-4 py-8 flex flex-col gap-6">
    <button
      type="button"
      onClick={onBack}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white w-fit cursor-pointer"
    >
      <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back to Play
    </button>

    <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-6 md:p-8 flex flex-col gap-4">
      <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold">
        <Lock className="w-4 h-4" aria-hidden="true" />
        Privacy-First Architecture
      </div>
      <h1 className="text-3xl font-bold text-white" style={{ fontFamily: "var(--font-ui)" }}>
        Privacy Policy
      </h1>
      <p className="text-xs text-slate-400">Last updated: December 2026</p>

      <div className="flex flex-col gap-4 text-sm text-slate-300 leading-relaxed">
        <section>
          <h2 className="text-base font-bold text-white mb-1">1. Local-First Data Storage</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Your saved games, analysis reports, preferences, training streaks, and local accounts
            are stored directly in your browser&apos;s <code>localStorage</code>. Forkwise does not
            sell or share your personal chess data with third parties.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-white mb-1">2. In-Browser Engine & Image Recognition</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Chessboard screenshots uploaded or pasted via <code>Ctrl+V</code> are processed locally
            inside your browser using ONNX Runtime Web. Images are never uploaded to our servers
            unless you explicitly configure a custom external recognition API URL.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-white mb-1">3. Public Open Chess APIs</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            When you open the Opening Explorer or Lichess Daily Puzzle tab, your browser may send
            standard anonymous requests directly to Lichess&apos;s public APIs (
            <code>explorer.lichess.ovh</code> and <code>lichess.org/api</code>).
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-white mb-1">4. Deleting Your Data</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            You can delete individual games or shared positions inside the app at any time, or clear
            all local Forkwise data by clearing site storage in your browser settings.
          </p>
        </section>
      </div>
    </div>
  </div>
);
