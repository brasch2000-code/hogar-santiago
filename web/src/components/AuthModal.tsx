"use client";

import { useState } from "react";
import { Cloud, Loader2, LogIn, UserPlus, X, CheckCircle2, AlertCircle } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!open) return null;

  const resetMessages = () => {
    setError(null);
    setInfo(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError("Ingresa tu correo electrónico.");
      return;
    }
    if (password.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setError("Supabase no está configurado en este entorno (faltan variables NEXT_PUBLIC_SUPABASE_*).");
      return;
    }

    setLoading(true);
    try {
      if (mode === "login") {
        const { error: signInErr } = await client.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (signInErr) {
          setError(
            signInErr.message.includes("Invalid login credentials")
              ? "Correo o contraseña incorrectos."
              : signInErr.message.includes("Email not confirmed")
              ? "Tu correo aún no está confirmado. Revisa tu bandeja de entrada."
              : signInErr.message
          );
          return;
        }
        onSuccess?.();
        onClose();
      } else {
        const { data, error: signUpErr } = await client.auth.signUp({
          email: cleanEmail,
          password,
        });
        if (signUpErr) {
          setError(signUpErr.message);
          return;
        }
        if (data.session) {
          onSuccess?.();
          onClose();
        } else {
          setInfo(
            "Cuenta creada. Revisa tu correo electrónico para confirmar tu dirección y luego inicia sesión."
          );
          setMode("login");
          setPassword("");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ocurrió un error al autenticar.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Acceso a la nube Hogar Santiago"
    >
      <div className="relative w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute right-3 top-3 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
            <Cloud className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Respaldo en la nube</h2>
            <p className="text-[11px] text-slate-500">
              Sincroniza tus propiedades y perfiles entre dispositivos
            </p>
          </div>
        </div>

        <div className="mb-4 flex rounded-lg bg-slate-100 p-0.5">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              resetMessages();
            }}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
              mode === "login"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              resetMessages();
            }}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
              mode === "signup"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Crear cuenta
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-700">
              Correo electrónico
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@correo.cl"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-700">
              Contraseña {mode === "signup" && <span className="text-slate-400">(mín. 6 caracteres)</span>}
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg bg-rose-50 px-2.5 py-2 text-[11px] text-rose-800 ring-1 ring-rose-200">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="flex items-start gap-2 rounded-lg bg-emerald-50 px-2.5 py-2 text-[11px] text-emerald-900 ring-1 ring-emerald-200">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{info}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {mode === "login" ? "Entrar y sincronizar" : "Crear cuenta gratuita"}
          </button>
        </form>

        <p className="mt-3 text-center text-[10px] text-slate-400">
          Opcional: sin cuenta, tus propiedades y perfiles siguen guardándose localmente en este navegador.
        </p>
      </div>
    </div>
  );
}
