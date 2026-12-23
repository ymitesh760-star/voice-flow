import { useState } from "react";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

interface AuthScreenProps {
  onContinueGuest: () => void;
  onAuthenticated: () => void;
}

function BrandWaveform() {
  return (
    <svg width="20" height="20" viewBox="0 0 18 18" fill="none" className="text-[#F4F4F5]">
      <line x1="3.5" y1="7" x2="3.5" y2="11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="7.2" y1="4" x2="7.2" y2="14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="10.8" y1="6" x2="10.8" y2="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="14.5" y1="7.5" x2="14.5" y2="10.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function AuthScreen({ onContinueGuest, onAuthenticated }: AuthScreenProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setIsError(true);
      setMessage("Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable sign-in.");
      return;
    }
    setLoading(true);
    setMessage(null);
    setIsError(false);

    try {
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMessage("Check your email to confirm your account.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        onAuthenticated();
      }
    } catch (err: any) {
      setIsError(true);
      setMessage(err?.message || "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    if (!supabase) {
      setIsError(true);
      setMessage("Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable Google OAuth.");
      return;
    }
    setLoading(true);
    setMessage(null);
    setIsError(false);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (error) throw error;
    } catch (err: any) {
      setIsError(true);
      setMessage(err?.message || "Google sign-in failed.");
      setLoading(false);
    }
  };

  return (
    <div className="flex h-screen w-full items-center justify-center bg-[#0D0D0E] px-6 text-[#F4F4F5]">
      <div className="w-full max-w-[360px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="machined-panel mb-3 flex h-11 w-11 items-center justify-center rounded-xl">
            <BrandWaveform />
          </div>
          <h1 className="text-[18px] font-semibold tracking-tight text-[#F4F4F5]">
            voice flow
          </h1>
          <p className="mt-1 text-[13px] text-[#8A8A91]">
            Local-first dictation with optional BYOK cloud speed.
          </p>
        </div>

        <div className="machined-panel rounded-xl p-5">
          <form onSubmit={handleEmailAuth} className="space-y-3">
            <div>
              <label className="mb-1 block text-[12px] text-[#8A8A91]">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="machined-inset w-full rounded-lg px-3 py-2 text-[13px] text-[#F4F4F5] placeholder-[#8A8A91]/50 outline-none focus:border-white/25"
              />
            </div>

            <div>
              <label className="mb-1 block text-[12px] text-[#8A8A91]">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="machined-inset w-full rounded-lg px-3 py-2 text-[13px] text-[#F4F4F5] placeholder-[#8A8A91]/50 outline-none focus:border-white/25"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#F4F4F5] py-2 text-[13px] font-medium text-[#0D0D0E] transition-opacity hover:opacity-90 disabled:opacity-45"
            >
              {loading ? "Please wait…" : isSignUp ? "Create Account" : "Sign In"}
            </button>
          </form>

          <div className="my-4 flex items-center gap-3 text-[11px] text-[#8A8A91]">
            <span className="h-px flex-1 bg-white/[0.07]" />
            <span>or</span>
            <span className="h-px flex-1 bg-white/[0.07]" />
          </div>

          <button
            type="button"
            onClick={handleGoogleAuth}
            disabled={loading}
            className="w-full rounded-lg border border-white/[0.1] bg-[#0D0D0E] py-2 text-[13px] font-medium text-[#F4F4F5] transition-colors hover:bg-white/[0.05] disabled:opacity-45"
          >
            Continue with Google
          </button>

          {message && (
            <p
              className={`mt-3 text-center text-[12px] ${
                isError ? "text-[#F59E0B]" : "text-[#8A8A91]"
              }`}
            >
              {message}
            </p>
          )}

          {!isSupabaseConfigured && (
            <p className="mt-3 text-center font-mono text-[10.5px] text-[#8A8A91]">
              Guest mode works 100% locally.
            </p>
          )}

          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={() => {
                setIsSignUp((v) => !v);
                setMessage(null);
              }}
              className="text-[12px] text-[#8A8A91] transition-colors hover:text-[#F4F4F5]"
            >
              {isSignUp
                ? "Already have an account? Sign in"
                : "New here? Create an account"}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onContinueGuest}
          className="mt-4 w-full rounded-lg border border-white/[0.08] py-2.5 text-[13px] font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-[#F4F4F5]"
        >
          Continue as Guest (Local)
        </button>
      </div>
    </div>
  );
}
