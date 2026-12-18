import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { AccessibleModal } from "@/components/AccessibleModal";
import { PixelIcon } from "@/components/PixelIcon";
import { getAccessToken } from "@/lib/api";

const features = [
  { icon: "scroll", title: "Resume history", copy: "Find the exact resume you sent for any role, along with the job description." },
  { icon: "flag", title: "Progress board", copy: "Move applications from one stage to the next, from first contact to offer." },
  { icon: "calendar", title: "Interview calendar", copy: "Plan interviews, save notes and sync your schedule with Google Calendar." },
] as const;

// A quiet, opt-in eight-bar title theme. Leaving the title screen stops it.
function TitleMusic() {
  const sound = useRef<AudioContext | null>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => () => { void sound.current?.close(); sound.current = null; }, []);

  async function toggle() {
    if (sound.current) {
      void sound.current.close();
      sound.current = null;
      setPlaying(false);
      return;
    }
    try {
      const ctx = new AudioContext();
      sound.current = ctx;
      await ctx.resume();
      if (sound.current !== ctx) return;
      const beat = 0.38;
      const loop = ctx.createBuffer(1, Math.round(ctx.sampleRate * beat * 64), ctx.sampleRate);
      const samples = loop.getChannelData(0);
      function note(step: number, pitch: number, volume: number) {
        const hz = 440 * 2 ** ((pitch - 69) / 12);
        const start = Math.round(step * beat * ctx.sampleRate);
        for (let i = 0; i < ctx.sampleRate * 2; i++) {
          const time = i / ctx.sampleRate;
          const phase = 2 * Math.PI * hz * time;
          const tone = Math.sin(phase) + 0.17 * Math.sin(phase * 3);
          const index = (start + i) % samples.length;
          samples[index] = (samples[index] ?? 0) + volume * tone * Math.min(1, time * 80) * Math.exp(-3 * time) * (1 - time / 2);
        }
      }
      [50, 45, 47, 43, 50, 45, 43, 45].forEach((pitch, bar) => {
        note(bar * 8, pitch, 0.1);
        note(bar * 8 + 3, pitch + 7, 0.05);
        note(bar * 8 + 5, pitch + 12, 0.04);
      });
      [74, 78, 81, 76, 73, 0, 76, 78, 74, 71, 0, 74, 79, 78, 76, 0,
        74, 78, 81, 86, 85, 81, 76, 0, 79, 78, 74, 71, 73, 76, 0, 0].forEach((pitch, i) => {
        if (pitch) note(i * 2, pitch, 0.055);
      });
      const source = ctx.createBufferSource();
      source.buffer = loop;
      source.loop = true;
      source.connect(ctx.destination);
      source.start();
      setPlaying(true);
    } catch {
      void sound.current?.close();
      sound.current = null;
      setError(true);
    }
  }

  return (
    <button type="button" className="sound-toggle" aria-label="Title music" aria-pressed={playing}
      title={error ? "Audio unavailable" : playing ? "Mute music" : "Play music"} onClick={toggle}>
      <svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true">
        <path d="M1 7h3V5h2V3h3v14H6v-2H4v-2H1z" />
        {playing ? <path d="M11 6h2v2h1v4h-1v2h-2zm4-3h2v2h1v2h1v6h-1v2h-1v2h-2v-3h1v-2h1V8h-1V6h-1z" /> :
          <path d="M12 6h2v2h2V6h2v3h-2v2h2v3h-2v-2h-2v2h-2v-3h2V9h-2z" />}
      </svg>
      <span>{error ? "Unavailable" : playing ? "Sound on" : "Sound off"}</span>
    </button>
  );
}

export function HomePage() {
  const [guide, setGuide] = useState(false);
  const signedIn = Boolean(getAccessToken());
  return (
    <main className="landing">
      <div className="title-scene">
        <div className="nightscape" aria-hidden="true" />
        <header className="title-bar frame">
          <BrandLogo size="large" />
          <nav aria-label="Main navigation">
            <TitleMusic />
            <Link className="button secondary" to={signedIn ? "/dashboard" : "/login"}>
              {signedIn ? "Dashboard" : "Sign in"} <PixelIcon name="arrow" size={16} />
            </Link>
          </nav>
        </header>
        <section className="intro frame">
          <div className="game-label"><PixelIcon name="star" size={16} /> Job application tracker</div>
          <h1>Level up your<br /><span>job search.</span></h1>
          <p>Keep every tailored resume, track your applications and plan interviews, all in one place.</p>
          <div className="start-actions">
            <Link className="button" to={signedIn ? "/dashboard" : "/register"}>
              <PixelIcon name="play" size={18} /> {signedIn ? "Continue" : "Create account"}
            </Link>
            <button className="button secondary" type="button" onClick={() => setGuide(true)}>
              <PixelIcon name="book" size={20} /> How it works
            </button>
          </div>
        </section>
      </div>
      <section className="features frame" aria-label="Workspace features">
        {features.map(({icon, title, copy}) => (
          <article key={icon} className={`feature feature-${icon}`}>
            <PixelIcon name={icon} size={48} />
            <div><h2>{title}</h2><p>{copy}</p></div>
          </article>
        ))}
      </section>
      {guide && <AccessibleModal title="How Paul works" className="game-guide" onClose={() => setGuide(false)}>
        <ol>
          <li><strong>Save your first application</strong><p>Choose Add application on the dashboard to enter a role and attach a resume. Connect the Chrome extension to save future downloads automatically.</p></li>
          <li><strong>Track your progress</strong><p>Drag a job card between stages on the Progress board. Use Resume History to find the version you sent or export a CSV.</p></li>
          <li><strong>Plan the next interview</strong><p>Open Calendar, add an event and link the job. Connect Google Calendar to sync your interviews.</p></li>
        </ol>
        <Link className="button" to={signedIn ? "/dashboard" : "/register"}>{signedIn ? "Open dashboard" : "Create account"} <PixelIcon name="arrow" size={16} /></Link>
      </AccessibleModal>}
    </main>
  );
}
