import { useEffect, useRef } from 'react';

export const UNDO_MS = 6000;

interface Props {
  message: string;
  /** Without an action, the toast only reports a problem. */
  actionLabel?: string;
  onAction?: () => void;
  onExpire: () => void;
}

/** Shows a message for 6 seconds. Give each message its own key. */
export function UndoToast(props: Props) {
  const { message, actionLabel, onAction, onExpire } = props;
  const action = useRef<HTMLButtonElement>(null);
  const expire = useRef(onExpire);
  expire.current = onExpire;

  useEffect(() => {
    // The form that had focus has closed, so keyboard users land on Undo.
    action.current?.focus();
    const timer = setTimeout(() => expire.current(), UNDO_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="toast" role={actionLabel ? 'status' : 'alert'}>
      <span>{message}</span>
      {actionLabel && (
        <button ref={action} type="button" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
