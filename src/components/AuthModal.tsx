import React, { useEffect, useId, useRef, useState } from 'react';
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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const nameId = useId();
  const emailId = useId();
  const passwordId = useId();
  const panelId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    el?.showModal();
    return () => {
      el?.close();
    };
  }, []);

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
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto w-[min(420px,calc(100vw-32px))] max-h-[calc(100dvh-32px)] overflow-auto rounded-2xl p-6 shadow-2xl"
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        color: 'var(--text)',
      }}
    >
      <div className="relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute -top-1 -right-1 flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer transition-colors"
          style={{ color: 'var(--muted)' }}
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>

        <h2
          id={titleId}
          className="text-lg font-bold mb-1 pr-8"
          style={{ color: 'var(--text)' }}
        >
          {tab === 'login' ? 'Sign In to Your Library' : 'Create Analysis Account'}
        </h2>
        <p className="text-xs mb-4" style={{ color: 'var(--muted)' }}>
          Save analysed games, engine preferences, and track your performance locally.
        </p>

        <div
          role="tablist"
          aria-label="Account mode"
          className="grid grid-cols-2 p-1 rounded-xl mb-4"
          style={{ background: 'var(--surface-inset)', border: '1px solid var(--line)' }}
        >
          <button
            type="button"
            role="tab"
            id={`${titleId}-tab-login`}
            aria-selected={tab === 'login'}
            aria-controls={panelId}
            onClick={() => {
              setTab('login');
              setError('');
            }}
            className="py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            style={
              tab === 'login'
                ? { background: 'var(--accent)', color: 'var(--on-accent)' }
                : { color: 'var(--muted)' }
            }
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            id={`${titleId}-tab-register`}
            aria-selected={tab === 'register'}
            aria-controls={panelId}
            onClick={() => {
              setTab('register');
              setError('');
            }}
            className="py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            style={
              tab === 'register'
                ? { background: 'var(--accent)', color: 'var(--on-accent)' }
                : { color: 'var(--muted)' }
            }
          >
            Register
          </button>
        </div>

        <form
          id={panelId}
          role="tabpanel"
          aria-labelledby={tab === 'login' ? `${titleId}-tab-login` : `${titleId}-tab-register`}
          onSubmit={handleSubmit}
          className="flex flex-col gap-3"
        >
          {tab === 'register' && (
            <div className="flex flex-col gap-1">
              <label htmlFor={nameId} className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Display Name
              </label>
              <div className="relative">
                <User
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--muted)' }}
                  aria-hidden="true"
                />
                <input
                  id={nameId}
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-lg pl-9 pr-3 py-2 text-sm"
                  style={{
                    background: 'var(--surface-inset)',
                    border: '1px solid var(--line)',
                    color: 'var(--text)',
                  }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor={emailId} className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Email address
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--muted)' }}
                aria-hidden="true"
              />
              <input
                id={emailId}
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-lg pl-9 pr-3 py-2 text-sm"
                style={{
                  background: 'var(--surface-inset)',
                  border: '1px solid var(--line)',
                  color: 'var(--text)',
                }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={passwordId} className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Password
            </label>
            <div className="relative">
              <Lock
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--muted)' }}
                aria-hidden="true"
              />
              <input
                id={passwordId}
                type="password"
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={4}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 4 characters"
                className="w-full rounded-lg pl-9 pr-3 py-2 text-sm"
                style={{
                  background: 'var(--surface-inset)',
                  border: '1px solid var(--line)',
                  color: 'var(--text)',
                }}
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer mt-1"
            style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
          >
            {tab === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="mt-4 pt-4 text-center" style={{ borderTop: '1px solid var(--line)' }}>
          <button
            type="button"
            onClick={onContinueGuest}
            className="text-xs font-medium cursor-pointer underline-offset-2 hover:underline"
            style={{ color: 'var(--accent)' }}
          >
            Continue in Guest Analysis Mode →
          </button>
        </div>
      </div>
    </dialog>
  );
};
