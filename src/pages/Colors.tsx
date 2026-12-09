import { Button, Card, Chip, ColorField, Field, SegmentedControl, TextInput, useToast } from '@tangible/ui';
import { contrastRatio } from '@tangible/ui/utils/color/contrast';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { keepColors, loadColors, loadLook, loadSaved, PRESETS, SITE, storeSaved, surprise, toCss, USUAL, type Look, type Main, type Mode, type Scheme } from '../colors';
import { NotFound, Panel, ThreadTable, useTitle } from '../components';
import { useStore } from '../store';

const MAIN: [Main, string][] = [
  ['accent', 'Accent'], ['second', 'Second color'], ['paper', 'Paper'], ['warning', 'Spoilers'], ['success', 'Success'], ['danger', 'Errors'],
];

const steps = (name: string) => ['subtlest', 'subtle', 'soft', 'base', 'strong', 'stronger'].map((s): [string, string] => [`--tui-theme-${name}-${s}`, s]);
const PALETTES: [string, [string, string][]][] = [
  ['Page', [['--tui-color-bg', 'page'], ['--tui-color-bg-surface', 'surface'], ['--tui-color-bg-muted', 'muted'], ['--tui-color-bg-elevated', 'menus'], ['--tui-color-divider', 'divider'], ['--tui-color-border', 'border'], ['--tui-color-border-control', 'field border']]],
  ['Text', [['--tui-color-fg', 'main'], ['--tui-color-fg-secondary', 'secondary'], ['--tui-color-fg-muted', 'muted'], ['--tui-theme-primary-on-base', 'on accent']]],
  ['Accent', steps('primary')],
  ['Second color', steps('secondary')],
  ['Spoilers', steps('warning')],
  ['Success', steps('success')],
  ['Errors', steps('danger')],
];

const PAIRS: [string, string, string][] = [
  ['Text', '--tui-color-fg', '--tui-color-bg'],
  ['Small gray text', '--tui-color-fg-secondary', '--tui-color-bg'],
  ['Links', '--tui-theme-primary-strong', '--tui-color-bg'],
  ['Button text', '--tui-theme-primary-on-base', '--tui-theme-primary-base'],
];

export function Colors() {
  const { me } = useStore();
  return me.owner ? <ColorLab /> : <NotFound what="This page" />;
}

function useDarkSystem() {
  const query = '(prefers-color-scheme: dark)';
  const [dark, setDark] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const change = () => setDark(m.matches);
    m.addEventListener('change', change);
    return () => m.removeEventListener('change', change);
  }, []);
  return dark;
}

/** Any color that the browser understands, as #rrggbb. */
function hex(value: string) {
  const c = document.createElement('canvas').getContext('2d')!;
  c.fillStyle = value;
  return c.fillStyle;
}

function ColorLab() {
  useTitle('Colors');
  const { data } = useStore();
  const { toast } = useToast();
  const [scheme, setScheme] = useState(loadColors);
  const [look, setLook] = useState(loadLook);
  const [saved, setSaved] = useState(loadSaved);
  const [name, setName] = useState('');
  const [past, setPast] = useState<Scheme[]>([]);
  const last = useRef({ what: '', at: 0 });
  const dark = useDarkSystem();
  const mode: Mode = look === 'auto' ? (dark ? 'dark' : 'light') : look;

  /** `what` names the control, so that one long drag is one step to undo. */
  const change = (next: Scheme, what: string) => {
    const now = Date.now();
    if (last.current.what !== what || now - last.current.at > 1000) setPast((p) => [...p.slice(-49), scheme]);
    last.current = { what, at: now };
    keepColors(next, look);
    setScheme(next);
  };
  const undo = () => {
    const before = past.at(-1);
    if (!before) return;
    last.current = { what: '', at: 0 };
    keepColors(before, look);
    setScheme(before);
    setPast(past.slice(0, -1));
  };
  const show = (next: Look) => { keepColors(scheme, next); setLook(next); };

  const setMain = (key: Main, value: string | undefined) => {
    const main = { ...scheme.main, [key]: value };
    // A paper color that does not show would look broken.
    const strength = key === 'paper' && value && !scheme.strength ? 0.5 : scheme.strength;
    change({ ...scheme, main, strength }, key);
  };
  const setShade = (token: string, value: string | undefined) => {
    const { [token]: _, ...rest } = scheme.fixed[mode];
    change({ ...scheme, fixed: { ...scheme.fixed, [mode]: value ? { ...rest, [token]: value } : rest } }, token + mode);
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    const key = name.trim();
    if (!key) return;
    const next = { ...saved, [key]: scheme };
    storeSaved(next);
    setSaved(next);
    setName('');
  };
  const forget = (key: string) => {
    const { [key]: _, ...rest } = saved;
    storeSaved(rest);
    setSaved(rest);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toCss(scheme) || '/* The current colors, with no changes */');
      toast({ theme: 'success', title: 'Colors copied' });
    } catch {
      toast({ theme: 'danger', title: 'The colors were not copied' });
    }
  };

  // keepColors already ran, so the page shows this scheme.
  const style = getComputedStyle(document.body);
  const now = (token: string) => hex(style.getPropertyValue(token).trim() || '#000');

  return (
    <>
      <div className="title-row">
        <h1 className="h1">Colors</h1>
        <div className="row">
          <SegmentedControl aria-label="Light or dark" value={look} onValueChange={(v) => show(v as Look)} variant="outline" size="sm">
            <SegmentedControl.Item value="auto">Auto</SegmentedControl.Item>
            <SegmentedControl.Item value="light">Light</SegmentedControl.Item>
            <SegmentedControl.Item value="dark">Dark</SegmentedControl.Item>
          </SegmentedControl>
          <Button size="sm" variant="outline" label="Undo" disabled={!past.length} onClick={undo} />
          <Button size="sm" variant="outline" label="Reset" onClick={() => change(SITE, 'reset')} />
          <Button size="sm" variant="outline" label="Copy" onClick={() => void copy()} />
        </div>
      </div>

      <div className="lab">
        <div className="stack">
          <Panel title="Start from">
            <div className="lab__presets">
              {[...Object.entries(PRESETS), ...Object.entries(saved)].map(([label, s]) => (
                <div key={label} className="lab__preset">
                  <Button
                    size="sm" variant="ghost" theme="secondary" label={label} onClick={() => change(s, label)}
                  />
                  <span className="lab__dots" aria-hidden>
                    {(['accent', 'second', 'paper'] as const).map((k) => <span key={k} style={{ background: s.main[k] ?? USUAL[k] }} />)}
                  </span>
                  {label in saved && <Button size="sm" variant="link" theme="secondary" label="Delete" aria-label={`Delete ${label}`} onClick={() => forget(label)} />}
                </div>
              ))}
            </div>
            <Button size="sm" variant="outline" label="Surprise me" onClick={() => change(surprise(), `${Math.random()}`)} />
          </Panel>

          <Panel title="Main colors">
            <div className="stack-sm">
              {MAIN.map(([key, label]) => (
                <div key={key} className="lab__main">
                  <ColorField
                    value={scheme.main[key] ?? USUAL[key]} onValueChange={(v) => setMain(key, hex(v))}
                    label={label} aria-label={`${label}: ${scheme.main[key] ?? USUAL[key]}`} alpha={false} formats={['hex']}
                  />
                  {scheme.main[key] && <Button size="sm" variant="link" theme="secondary" label="Reset" aria-label={`Reset ${label}`} onClick={() => setMain(key, undefined)} />}
                </div>
              ))}
              <label className="stack-xs">
                Paper strength
                <input
                  type="range" min={0} max={1} step={0.05} value={scheme.strength} disabled={!scheme.main.paper}
                  onChange={(e) => change({ ...scheme, strength: Number(e.target.value) }, 'strength')}
                />
              </label>
            </div>
          </Panel>

          <Panel title="Save this scheme">
            <form className="lab__main" onSubmit={save}>
              <TextInput aria-label="Name for this scheme" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
              <Button type="submit" variant="outline" label="Save" />
            </form>
          </Panel>
        </div>

        <div className="stack">
          <Panel title="Preview">
            <div className="stack">
              <ThreadTable threads={data.threads.slice(0, 3)} label="Sample discussions" />
              <div className="row">
                <Button theme="primary" label="Start a discussion" />
                <Button variant="outline" label="I want to talk" />
                <Button theme="secondary" label="Second" />
                <Button variant="ghost" label="Log a film" />
                <Chip theme="warning">Spoilers</Chip>
                <Chip>The Conversation</Chip>
              </div>
              <Field error>
                <Field.Label>Film title</Field.Label>
                <Field.Control><TextInput placeholder="Search for a film" /></Field.Control>
                <Field.Error>Choose a film.</Field.Error>
              </Field>
              <Card variant="outline"><Card.Body><p>Is the film sorry for him? <a href="#/">A link</a></p><p className="meta">Ines, 2 days ago</p></Card.Body></Card>
              <ul className="lab__pairs">
                {PAIRS.map(([label, fg, bg]) => {
                  const ratio = contrastRatio(now(fg), now(bg));
                  return <li key={label} className="meta">{label}: {ratio.toFixed(1)} {ratio >= 4.5 ? '(easy to read)' : <strong>(hard to read)</strong>}</li>;
                })}
              </ul>
            </div>
          </Panel>

          <Panel title={`All shades, ${mode}`}>
            <div className="stack">
              {PALETTES.map(([label, list]) => (
                <section key={label} className="stack-xs">
                  <h3 className="h2">{label}</h3>
                  <div className="lab__shades">
                    {list.map(([token, shade]) => (
                      <div key={token} className="lab__shade">
                        <ColorField
                          key={mode} value={now(token)} onValueChange={(v) => setShade(token, hex(v))} variant="bare" showLabel={false}
                          label={`${label}, ${shade}`} aria-label={`${label}, ${shade}: ${now(token)}`} alpha={false} formats={['hex']}
                        />
                        <span>{shade}</span>
                        <code>{now(token)}</code>
                        {scheme.fixed[mode][token] && <Button size="sm" variant="link" theme="secondary" label="Reset" aria-label={`Reset ${label}, ${shade}`} onClick={() => setShade(token, undefined)} />}
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
