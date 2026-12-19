import type { ReactNode } from 'react';
import { Popover, Slider } from '@douyinfe/semi-ui';

export const MAX_VOLUME_GAIN = 2;

function clampGain(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_VOLUME_GAIN, Math.max(0, value));
}

export function gainPercent(value: number): number {
  return Math.round(clampGain(value) * 100);
}

interface VolumePopoverProps {
  /** 无障碍名称（弹层不显示标题文字）。 */
  title: string;
  /** 0–2 的增益：0 = 静音，100% = 原始电平，200% = +6dB。 */
  value: number;
  onChange: (value: number) => void;
  /** 触发方式，默认 hover。 */
  trigger?: 'click' | 'hover';
  children: ReactNode;
}

/**
 * 音量弹层：只保留一根竖直滑块，不显示标题 / 百分比。
 * 0 = 听不到，100% = 原始电平，200% = +6dB。
 */
export default function VolumePopover({
  title,
  value,
  onChange,
  trigger = 'hover',
  children,
}: VolumePopoverProps) {
  const percent = gainPercent(value);

  return (
    <Popover
      trigger={trigger}
      position="top"
      showArrow={false}
      style={{ padding: 0, background: 'transparent', boxShadow: 'none', border: 'none' }}
      content={
        <div className="vol-pop">
          <Slider
            className="vol-slider"
            vertical
            verticalReverse
            value={percent}
            min={0}
            max={200}
            step={5}
            aria-label={title}
            tipFormatter={(v) => `${v}%`}
            onChange={(v) => onChange(clampGain(Number(v) / 100))}
          />
        </div>
      }
    >
      {children}
    </Popover>
  );
}
