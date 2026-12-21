import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@douyinfe/semi-ui';

interface Props {
  open: boolean;
  onCancel: () => void;
  onVerified: () => void;
}

const THUMB = 48;

/** 点击「获取验证码」后弹出的滑块人机验证。 */
export default function HumanVerification({ open, onCancel, onVerified }: Props) {
  const [phase, setPhase] = useState<'idle' | 'success' | 'error'>('idle');
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragState = useRef({ startX: 0, startLeft: 0 });
  const timerRef = useRef<number | null>(null);
  const verifiedRef = useRef(false);

  const maxX = () => Math.max(0, (trackRef.current?.clientWidth ?? 0) - THUMB);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) return;
    setPhase('idle');
    setDragX(0);
    setDragging(false);
    verifiedRef.current = false;
    return clearTimer;
  }, [open]);

  useEffect(() => clearTimer, []);

  const complete = useCallback(() => {
    if (verifiedRef.current) return;
    verifiedRef.current = true;
    setPhase('success');
    timerRef.current = window.setTimeout(() => {
      verifiedRef.current = false;
      onVerified();
    }, 500);
  }, [onVerified]);

  const finishDrag = useCallback(() => {
    if (!dragging) return;
    setDragging(false);
    if (dragX >= maxX() - 4) {
      complete();
    } else {
      setPhase('error');
      setDragX(0);
      timerRef.current = window.setTimeout(() => setPhase('idle'), 800);
    }
  }, [complete, dragging, dragX]);

  if (!open) return null;

  return (
    <div className="hv-overlay">
      <div className="hv-modal" role="dialog" aria-modal="true" aria-labelledby="hv-title">
        <Button className="hv-close" htmlType="button" theme="borderless" type="tertiary" aria-label="关闭" onClick={onCancel}>
          ×
        </Button>
        <h2 id="hv-title" className="hv-title">
          安全验证
        </h2>
        <p className="hv-desc">请在下方完成滑块验证</p>

        <div className={`hv-track ${phase}`} ref={trackRef}>
          <div className="hv-track-fill" style={{ width: dragX + THUMB / 2 }} />
          <span className="hv-track-text">向右拖动滑块完成验证</span>
          <div
            className="hv-thumb"
            role="slider"
            tabIndex={0}
            aria-label="按住滑块拖动验证"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((dragX / Math.max(1, maxX())) * 100)}
            style={{ transform: `translateX(${dragX}px)` }}
            onPointerDown={(e) => {
              if (phase === 'success') return;
              e.currentTarget.setPointerCapture(e.pointerId);
              dragState.current = { startX: e.clientX, startLeft: dragX };
              setDragging(true);
            }}
            onPointerMove={(e) => {
              if (!dragging) return;
              const next = Math.min(
                maxX(),
                Math.max(0, dragState.current.startLeft + e.clientX - dragState.current.startX),
              );
              setDragX(next);
            }}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight') return;
              e.preventDefault();
              const next = Math.min(maxX(), dragX + 20);
              setDragX(next);
              if (next >= maxX() - 4) complete();
            }}
          >
            {phase === 'success' ? '✓' : '→'}
          </div>
        </div>

        <div className="hv-status" aria-live="polite">
          {phase === 'success'
            ? '验证通过'
            : phase === 'error'
              ? '验证失败，请重试'
              : '拖动到最右侧即可通过'}
        </div>

        <div className="hv-actions">
          <Button className="hv-cancel" htmlType="button" theme="borderless" type="tertiary" onClick={onCancel}>
            取消
          </Button>
        </div>
      </div>
    </div>
  );
}
