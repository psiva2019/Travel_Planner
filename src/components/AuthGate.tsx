"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Info, ShieldCheck } from "lucide-react";
import { safeReadJson } from "@/lib/http";

export interface AuthSessionUser {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

interface AuthGateProps {
  googleClientId: string | null;
  onAuthenticated: (user: AuthSessionUser) => void;
}

let gsiInitializedClientId: string | null = null;
let latestOnCredential: ((credential: string) => void) | null = null;

export function AuthGate({ googleClientId, onAuthenticated }: AuthGateProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const onAuthRef = useRef(onAuthenticated);
  onAuthRef.current = onAuthenticated;

  useEffect(() => {
    latestOnCredential = async (credential: string) => {
      setError(null);
      setLoading(true);
      try {
        const res = await fetch("/api/auth/google", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential }),
        });
        const json = await safeReadJson<{
          session?: AuthSessionUser;
          error?: string;
        }>(res);
        if (!res.ok || !json?.session) {
          setError(json?.error ?? "Google Sign-In failed.");
          return;
        }
        onAuthRef.current(json.session);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Google Sign-In failed."
        );
      } finally {
        setLoading(false);
      }
    };
  });

  useEffect(() => {
    if (!googleClientId || !googleBtnRef.current) return;

    const initGoogle = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      if (gsiInitializedClientId !== googleClientId) {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: ({ credential }) => {
            latestOnCredential?.(credential);
          },
        });
        gsiInitializedClientId = googleClientId;
      }
      googleBtnRef.current.innerHTML = "";
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: "filled_black",
        size: "large",
        shape: "pill",
        width: 280,
        text: "continue_with",
      });
    };

    if (window.google?.accounts?.id) {
      initGoogle();
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existingScript) {
      existingScript.addEventListener("load", initGoogle);
      return () => existingScript.removeEventListener("load", initGoogle);
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initGoogle;
    document.head.appendChild(script);
  }, [googleClientId]);

  return (
    <div className="min-h-dvh bg-[#090d16] text-slate-100 flex flex-col justify-center px-4 py-8">
      <div className="mx-auto w-full max-w-md space-y-4">
        <div className="text-center space-y-2">
          <img
            src="/icons/icon.svg"
            alt="Crypto AI Predictor"
            className="mx-auto h-14 w-14 rounded-2xl border border-slate-800 shadow-lg"
          />
          <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>AES-256-GCM Encrypted User Vault</span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            Crypto AI Predictor
          </h1>
          <p className="text-xs text-slate-400">
            Sign in with Google to access your encrypted Gemini &amp; Binance keys
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-6 space-y-4 text-center">
          {googleClientId ? (
            <div className="space-y-3">
              <div
                className="flex min-h-[44px] justify-center"
                ref={googleBtnRef}
              />
              {loading && (
                <p className="text-xs text-sky-300">
                  Verifying Google account...
                </p>
              )}
              <p className="text-[11px] text-slate-400">
                After signing in, configure your personal Gemini &amp; Binance
                keys inside the <strong>Settings</strong> tab.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3.5 text-left text-xs text-amber-200 space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                <span>Google Sign-In Not Configured</span>
              </div>
              <p className="text-[11px] text-amber-200/85">
                Set{" "}
                <code className="text-sky-300">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code>{" "}
                and <code className="text-sky-300">APP_ENCRYPTION_SECRET</code>{" "}
                in <code className="text-sky-300">.env.local</code> (and cloud env),
                then restart the server.
              </p>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-rose-300">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-center">
          <Link
            href="/about"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200"
          >
            <Info className="h-3.5 w-3.5" />
            <span>About &amp; Developer Details</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
