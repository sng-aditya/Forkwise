import React, { useState } from 'react';
import { Lock, Mail, User, X } from 'lucide-react';
import { loginAccount, registerAccount } from '../services/storage';
import type { UserAccount } from '../types/chess';

interface AuthModalProps {
  onClose: () => void;
  onSuccess: (user: UserAccount) => void;
  onContinueGuest: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  onClose,
  onSuccess,
  onContinueGuest,
}) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res =
      tab === 'login'
        ? loginAccount(email, password)
        : registerAccount(email, password, displayName);
    if (res.error) {
      setError(res.error);
    } else if (res.user) {
      onSuccess(res.user);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-white/15 rounded-2xl p-6 shadow-2xl relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <h2 className="text-lg font-bold text-white mb-1">
          {tab === 'login' ? 'Sign In to Your Library' : 'Create Analysis Account'}
        </h2>
        <p className="text-xs text-slate-400 mb-4">
          Save analysed games, engine preferences, and track your performance locally.
        </p>

        <div className="grid grid-cols-2 bg-slate-950 p-1 rounded-xl border border-white/10 mb-4">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError('');
            }}
            className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'login' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError('');
            }}
            className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'register' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          {tab === 'register' && (
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Display Name"
                className="w-full bg-slate-950 border border-white/15 rounded-lg pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              className="w-full bg-slate-950 border border-white/15 rounded-lg pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 4 chars)"
              className="w-full bg-slate-950 border border-white/15 rounded-lg pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition cursor-pointer mt-1"
          >
            {tab === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="mt-4 pt-4 border-t border-white/10 text-center">
          <button
            type="button"
            onClick={onContinueGuest}
            className="text-xs text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
          >
            Continue in Guest Analysis Mode →
          </button>
        </div>
      </div>
    </div>
  );
};
