import { Button } from '@tangible/ui';
import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';

/** Share one guard per page. Draft content stays in the form, never in browser storage. */
export function useUnsavedChanges(dirty: boolean, message: string, keepOnSamePath = false) {
  const saved = useRef(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirty && !saved.current && !(keepOnSamePath && currentLocation.pathname === nextLocation.pathname));
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (blocker.state === 'blocked') dialog.current?.showModal();
    else dialog.current?.close();
  }, [blocker.state]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (saved.current) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const warning = (
    <dialog ref={dialog} className="site-dialog" aria-labelledby="discard-title"
      aria-describedby="discard-message" onCancel={() => blocker.reset?.()}>
      <div className="stack">
        <h2 id="discard-title">Discard changes?</h2>
        <p id="discard-message">{message}</p>
        <div className="row">
          <Button type="button" label="Keep editing" onClick={() => blocker.reset?.()} />
          <Button type="button" label="Discard changes" variant="outline" onClick={() => blocker.proceed?.()} />
        </div>
      </div>
    </dialog>
  );
  return { warning, markSaved: () => { saved.current = true; } };
}
