import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { checkAuth, login, requestLoginCode } from '../api/client';
import Button from './ui/Button';
import { LogoMark } from './brand/Logo';
import blackKing from '../assets/pieces/merida/bK.svg';

type Status = 'checking' | 'out' | 'in';
/** `password` only appears when the server has no email login configured. */
type Step = 'email' | 'code' | 'password';

const STEPS: Record<
  Step,
  { hint: string; label: string; type: string; autoComplete: string; submit: string; busy: string; wrong: string }
> = {
  email: {
    hint: 'Es un cuaderno privado. Escribí tu mail y te mandamos un código para abrirlo.',
    label: 'Mail',
    type: 'email',
    autoComplete: 'email',
    submit: 'Mandame el código',
    busy: 'Enviando…',
    wrong: '',
  },
  code: {
    hint: 'Si ese es el mail habilitado, ya te llega un código. Vence en 10 minutos.',
    label: 'Código',
    type: 'text',
    autoComplete: 'one-time-code',
    submit: 'Entrar',
    busy: 'Entrando…',
    wrong: 'Código incorrecto o vencido.',
  },
  password: {
    hint: 'El acceso por mail todavía no está configurado. Escribí la contraseña.',
    label: 'Contraseña',
    type: 'password',
    autoComplete: 'current-password',
    submit: 'Entrar',
    busy: 'Entrando…',
    wrong: 'Contraseña incorrecta.',
  },
};

const LIMITED = 'Demasiados intentos. Esperá 15 minutos y probá de nuevo.';

/** Holds the app back until the browser has a valid session cookie. */
export default function LoginGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('checking');
  const [step, setStep] = useState<Step>('email');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const copy = STEPS[step];

  useEffect(() => {
    let cancelled = false;
    checkAuth().then(ok => {
      if (!cancelled) setStatus(ok ? 'in' : 'out');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const goTo = (next: Step) => {
    setStep(next);
    setValue('');
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (step === 'email') {
        const result = await requestLoginCode(value);
        if (result === 'sent') goTo('code');
        else if (result === 'unconfigured') goTo('password');
        else setError(LIMITED);
        return;
      }
      const result = await login(step === 'code' ? { code: value } : { password: value });
      if (result === 'ok') {
        // Reload so every provider mounts fresh and fetches with the new cookie.
        window.location.reload();
        return;
      }
      setError(result === 'limited' ? LIMITED : copy.wrong);
    } catch {
      setError(
        step === 'email' ? 'No se pudo mandar el código. Probá de nuevo.' : 'No se pudo iniciar sesión. Probá de nuevo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (status === 'checking') return null;
  if (status === 'in') return <>{children}</>;

  return (
    <main className="min-h-screen bg-app text-fg">
      <div className="mx-auto grid min-h-screen max-w-5xl items-center gap-12 px-4 py-12 sm:px-8 md:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <section className="min-w-0">
          <div className="flex items-center gap-3 text-fg">
            <LogoMark className="h-10 w-10" />
            <span className="font-serif text-4xl font-semibold leading-none">
              Jaque<span className="text-accent">+</span>
            </span>
          </div>
          <div className="mt-6 border-t-2 border-hairline-strong pt-4">
            <p className="text-label">Cuaderno de torneo</p>
            <p className="mt-2 max-w-md font-serif text-xl leading-snug text-fg-muted text-balance">
              Partidas, repertorio y progreso. Lo que se estudia, en papel; lo que se mide, en el reloj.
            </p>
          </div>
          <LoginBoard />
        </section>

        <form
          onSubmit={submit}
          className="rounded border border-hairline bg-surface p-6 shadow-[0_1px_0_rgb(var(--fg)/0.06)] sm:p-8"
          aria-label="Iniciar sesión"
        >
          <h1 className="font-serif text-2xl font-semibold">Entrar</h1>
          <p className="mt-1 text-sm text-fg-muted">{copy.hint}</p>
          <label htmlFor="login-field" className="text-label mt-6 block !text-fg-muted">
            {copy.label}
          </label>
          <input
            // Remounted per step so the new field takes focus.
            key={step}
            id="login-field"
            type={copy.type}
            autoFocus
            autoComplete={copy.autoComplete}
            value={value}
            onChange={e => setValue(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'login-error' : undefined}
            className="mt-2 h-11 w-full rounded border border-hairline bg-app px-3 font-mono text-base text-fg outline-none transition-colors focus:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
          {error && (
            <p id="login-error" role="alert" className="mt-3 rounded-sm bg-carbon-pink px-3 py-2 text-sm text-fg">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={submitting || value.trim().length === 0}
            className="mt-6 inline-flex h-11 w-full items-center justify-center rounded border border-accent bg-accent text-sm font-medium text-accent-fg transition-colors hover:bg-accent-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-45"
          >
            {submitting ? copy.busy : copy.submit}
          </button>
          {step === 'code' && (
            <Button variant="ghost" className="mt-3 w-full" type="button" onClick={() => goTo('email')}>
              Pedir otro código
            </Button>
          )}
        </form>
      </div>
    </main>
  );
}

/**
 * A small corner of a Tinta board with a king in check on the carbon-yellow
 * square: the mark, set as a position. Decoration only.
 */
const LoginBoard = () => {
  const cells = Array.from({ length: 16 }, (_, i) => {
    const r = Math.floor(i / 4);
    const c = i % 4;
    const dark = (r + c) % 2 === 1;
    const hi = r === 1 && c === 1;
    return { i, cls: hi ? 'bg-board-highlight' : dark ? 'bg-board-dark' : 'bg-board-light', hi };
  });
  return (
    <div
      className="mt-10 hidden w-56 grid-cols-4 overflow-hidden rounded-sm shadow-[0_0_0_1px_rgb(var(--border))] md:grid"
      aria-hidden="true"
    >
      {cells.map(cell => (
        <div key={cell.i} className={`relative aspect-square ${cell.cls}`}>
          {cell.hi && <img src={blackKing} alt="" className="absolute inset-0 h-full w-full" />}
        </div>
      ))}
    </div>
  );
};
