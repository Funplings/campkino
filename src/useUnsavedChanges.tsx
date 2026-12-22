import { Button, Modal } from '@tangible/ui';
import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';

/** Share one guard per page. Draft content stays in the form, never in browser storage. */
export function useUnsavedChanges(dirty: boolean, message: string, keepOnSamePath = false) {
  const saved = useRef(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirty && !saved.current && !(keepOnSamePath && currentLocation.pathname === nextLocation.pathname));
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
    <Modal open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()} size="sm" role="alertdialog"
      aria-labelledby="discard-title" aria-describedby="discard-message">
      <Modal.Head><h2 id="discard-title" className="modal-title">Discard changes?</h2></Modal.Head>
      <Modal.Body><p id="discard-message">{message}</p></Modal.Body>
      <Modal.Foot>
        <Button type="button" label="Keep editing" onClick={() => blocker.reset?.()} />
        <Button type="button" label="Discard changes" variant="outline" onClick={() => blocker.proceed?.()} />
      </Modal.Foot>
    </Modal>
  );
  return { warning, markSaved: () => { saved.current = true; } };
}
