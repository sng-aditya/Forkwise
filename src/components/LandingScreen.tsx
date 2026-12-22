import { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { ArrowRight, BarChart3, BookOpen, ChevronLeft, ChevronRight, Crosshair, Lightbulb, Play, Puzzle, ScanLine, Sparkles } from 'lucide-react';
import type { AppScreen, SavedGame } from '../types/chess';
import { ChessPiece } from '../utils/chessPieces';

interface LandingScreenProps {
  onNavigate: (screen: AppScreen) => void;
  onStartPlay: (mode: 'ai' | 'pvp') => void;
  onLoadSampleGame: () => void;
  recentGame?: SavedGame;
  onOpenGame: (game: SavedGame, screen: AppScreen) => void;
}

const PREVIEW_MOVES = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O'];
const PREVIEW_NOTES = [
  'The starting position. White moves first.',
  'White occupies the centre and opens lines for the queen and bishop.',
  'Black claims a central square.',
  'White develops a knight and attacks e5.',
  'Black defends e5 while developing.',
  'The bishop attacks the knight defending e5.',
  'Black asks the bishop to choose a new square.',
  'White preserves the bishop.',
  'Black develops and prepares to castle.',
  'White castles to bring the king to safety.',
  'Black prepares to castle.',
  'White places the rook behind the e4 pawn.',
  'Black gains space on the queenside.',
  'The bishop retreats to a diagonal toward f7.',
  'Black supports e5.',
  'White prepares a central pawn advance.',
  'Both kings are now castled.',
];

const features = [
  { title: 'Game analysis', description: 'Review critical moments and explore better moves.', icon: BarChart3, screen: 'analyse' as AppScreen, tone: 'mint' },
  { title: 'Personal training', description: 'Practice positions drawn from your own mistakes.', icon: Puzzle, screen: 'training' as AppScreen, tone: 'gold' },
  { title: 'Opening explorer', description: 'Learn opening ideas and explore variations.', icon: BookOpen, screen: 'openings' as AppScreen, tone: 'blue' },
  { title: 'Image analysis', description: 'Turn a board screenshot into a position to study.', icon: ScanLine, screen: 'image-analysis' as AppScreen, tone: 'violet' },
];

export function LandingScreen({ onNavigate, onStartPlay, onLoadSampleGame, recentGame, onOpenGame }: LandingScreenProps) {
  const [ply, setPly] = useState(9);
  const position = useMemo(() => {
    const chess = new Chess();
    for (const move of PREVIEW_MOVES.slice(0, ply)) chess.move(move);
    return { board: chess.board(), turn: chess.turn() };
  }, [ply]);
  const lastMove = useMemo(() => {
    if (!ply) return null;
    const chess = new Chess();
    let last = null;
    for (const move of PREVIEW_MOVES.slice(0, ply)) last = chess.move(move);
    return last;
  }, [ply]);

  return (
    <div className="fw-home">
      {recentGame && <section className="fw-resume">
        <div><div className="fw-eyebrow">YOUR WORKSPACE</div>
          <h2>Continue studying</h2>
          <p>{recentGame.white} vs {recentGame.black} · {recentGame.openingName}</p>
        </div>
        <button className="fw-secondary" onClick={() => onOpenGame(recentGame, recentGame.analysisSummary ? 'review' : 'analysis')}>Open game <ArrowRight size={17} /></button>
      </section>}
      <section className="fw-hero">
        <div className="fw-hero-copy">
          <div className="fw-eyebrow"><span className="fw-status-dot" /> CHESS WORKSPACE</div>
          <h1>Play. Study.<br /><span>Get stronger.</span></h1>
          <p className="fw-intro">Your chess improvement hub. Play against the engine, understand your games, and turn mistakes into focused practice.</p>
          <div className="fw-actions">
            <button className="fw-primary" onClick={() => onStartPlay('ai')}><Play size={18} fill="currentColor" /> Play vs engine</button>
            <button className="fw-secondary" onClick={() => onNavigate('analyse')}><BarChart3 size={18} /> Analyse a game</button>
          </div>
          <button className="fw-sample" onClick={onLoadSampleGame}>Explore a sample game <ArrowRight size={16} /></button>
          <div className="fw-hero-meta"><span><Crosshair size={15} /> Engine analysis</span><span><Lightbulb size={15} /> Guided review</span></div>
        </div>
        <div className="fw-preview">
          <div className="fw-preview-head"><span><span className="fw-status-dot" /> BOARD PREVIEW</span><span>Ruy Lopez</span></div>
          <div className="fw-board" aria-label="Chess position preview">
            {position.board.flatMap((row, r) => row.map((piece, c) => {
              const square = 'abcdefgh'[c] + (8 - r);
              const marked = lastMove?.from === square || lastMove?.to === square;
              return <div key={square} className={`fw-square ${(r + c) % 2 ? 'dark' : 'light'} ${marked ? 'marked' : ''}`}>
                {c === 0 && <span className="fw-rank">{8 - r}</span>}
                {r === 7 && <span className="fw-file">{'abcdefgh'[c]}</span>}
                {piece && <ChessPiece type={piece.type} color={piece.color} theme="minimal" className="fw-piece" />}
              </div>;
            }))}
          </div>
          <div className="fw-preview-controls">
            <div><strong>{ply ? `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'} ${PREVIEW_MOVES[ply - 1]}` : 'Starting position'}</strong><small>{position.turn === 'w' ? 'White' : 'Black'} to move</small></div>
            <div className="fw-step-buttons">
              <button aria-label="Previous preview move" disabled={ply === 0} onClick={() => setPly(p => p - 1)}><ChevronLeft size={19} /></button>
              <button aria-label="Next preview move" disabled={ply === PREVIEW_MOVES.length} onClick={() => setPly(p => p + 1)}><ChevronRight size={19} /></button>
            </div>
          </div>
          <div className="fw-note"><Sparkles size={16} /><span>{PREVIEW_NOTES[ply]}</span></div>
        </div>
      </section>
      <section className="fw-tools">
        <div className="fw-section-heading"><div><div className="fw-eyebrow">YOUR TOOLKIT</div><h2>Choose your next move</h2></div></div>
        <div className="fw-tool-grid">
          {features.map(({ title, description, icon: Icon, screen, tone }) => <button className="fw-tool-card" key={title} onClick={() => onNavigate(screen)}>
            <span className={`fw-tool-icon ${tone}`}><Icon size={21} /></span>
            <span className="fw-tool-arrow"><ArrowRight size={17} /></span>
            <strong>{title}</strong><span className="fw-tool-description">{description}</span>
          </button>)}
        </div>
      </section>
      <div className="fw-home-footer"><span>Forkwise</span><span>Chess analysis & training</span></div>
    </div>
  );
}
