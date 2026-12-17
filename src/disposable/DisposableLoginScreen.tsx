import React, { useState } from 'react';
import { Factory, Lock, User, Eye, EyeOff, ArrowRight, ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';
import { disposableFetch, setDisposableToken } from './api';
import type { DisposableUser } from './types';

interface Props {
  onAuthenticated: (user: DisposableUser) => void;
}

export const DisposableLoginScreen: React.FC<Props> = ({ onAuthenticated }) => {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showDemoHelp, setShowDemoHelp] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!userId.trim() || !password) {
      setError('Enter your User ID and password.');
      return;
    }
    setLoading(true);
    try {
      const res = await disposableFetch<{ token: string; user: DisposableUser }>('/auth/login', {
        method: 'POST',
        body: { userId: userId.trim(), password },
      });
      setDisposableToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (uid: string, pwd: string) => {
    setUserId(uid);
    setPassword(pwd);
    setError('');
  };

  return (
    <div
      className="min-h-screen bg-[#F4F5F3] text-[#14261C] flex flex-col justify-between"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      <header className="border-b border-[#DDE2DC] bg-white">
        <div className="max-w-5xl mx-auto px-5 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#14261C] text-white flex items-center justify-center shrink-0">
              <Factory className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-[#14261C]">
                Monika Paper Cup Manufacturing
              </div>
              <div className="text-xs text-[#5A6B60]">
                Independent Production, Carton Numbering &amp; Dispatch System
              </div>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-[#5A6B60] font-mono">
            <ShieldCheck className="w-4 h-4 text-[#15803D]" />
            <span>ISOLATED PLANT PORTAL</span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[440px]">
          <div className="bg-white border border-[#DDE2DC] rounded-xl p-7 sm:p-8">
            <div className="mb-6">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#B45309] mb-1.5">
                Plant Access Sign In
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-[#14261C]">
                Disposable Manufacturing Portal
              </h1>
              <p className="text-sm text-[#5A6B60] mt-1.5">
                Sign in with your assigned Machine Operator or Disposable Accountant User ID.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm font-medium"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#435349] mb-1.5">
                  User ID
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#6B7C71] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                    placeholder="e.g. DM-ACC-01 or DM-OP-A"
                    autoComplete="username"
                    className="w-full h-11 pl-10 pr-3.5 rounded-lg border border-[#CFD7CE] bg-white text-sm font-mono text-[#14261C] placeholder:text-[#8E9C93] focus:outline-none focus:border-[#14261C]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#435349] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#6B7C71] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    autoComplete="current-password"
                    className="w-full h-11 pl-10 pr-11 rounded-lg border border-[#CFD7CE] bg-white text-sm text-[#14261C] placeholder:text-[#8E9C93] focus:outline-none focus:border-[#14261C]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#5A6B60] hover:text-[#14261C]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 mt-2 rounded-lg bg-[#14261C] hover:bg-[#1F3A2B] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>{loading ? 'Verifying Credentials...' : 'Sign In to Plant Portal'}</span>
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-[#E6EBE5]">
              <button
                type="button"
                onClick={() => setShowDemoHelp((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-semibold text-[#435349] hover:text-[#14261C] cursor-pointer"
              >
                <span>Demo Testing Credentials (2 Authorized Roles Only)</span>
                {showDemoHelp ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showDemoHelp && (
                <div className="mt-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#F8F9F7] border border-[#E2E7E1]">
                    <div>
                      <div className="font-semibold text-[#14261C]">Disposable Accountant</div>
                      <div className="font-mono text-[#5A6B60]">DM-ACC-01 / Accountant@2026</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => quickFill('DM-ACC-01', 'Accountant@2026')}
                      className="px-2.5 py-1 rounded border border-[#14261C] text-[#14261C] font-semibold hover:bg-[#14261C] hover:text-white transition-colors cursor-pointer"
                    >
                      Fill
                    </button>
                  </div>
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#F8F9F7] border border-[#E2E7E1]">
                    <div>
                      <div className="font-semibold text-[#14261C]">Machine Operator A (Demo)</div>
                      <div className="font-mono text-[#5A6B60]">DM-OP-A / OperatorA@2026</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => quickFill('DM-OP-A', 'OperatorA@2026')}
                      className="px-2.5 py-1 rounded border border-[#14261C] text-[#14261C] font-semibold hover:bg-[#14261C] hover:text-white transition-colors cursor-pointer"
                    >
                      Fill
                    </button>
                  </div>
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#F8F9F7] border border-[#E2E7E1]">
                    <div>
                      <div className="font-semibold text-[#14261C]">Machine Operator B (Demo)</div>
                      <div className="font-mono text-[#5A6B60]">DM-OP-B / OperatorB@2026</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => quickFill('DM-OP-B', 'OperatorB@2026')}
                      className="px-2.5 py-1 rounded border border-[#14261C] text-[#14261C] font-semibold hover:bg-[#14261C] hover:text-white transition-colors cursor-pointer"
                    >
                      Fill
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <p className="text-center text-xs text-[#6B7C71] mt-4">
            Separate manufacturing database &amp; authentication. Not linked to FMCG distribution ERP.
          </p>
        </div>
      </main>
    </div>
  );
};
