import type { MaskShape } from '../types/studio';

interface MaskIconProps {
  shape: MaskShape;
  sides?: number;
  cornerRadius?: number;
  className?: string;
}

export function MaskIcon({
  shape,
  sides = 5,
  cornerRadius = 18,
  className = 'w-5 h-5',
}: MaskIconProps) {
  const renderShape = () => {
    switch (shape) {
      case 'circle':
        return <circle cx="12" cy="12" r="8.5" />;
      case 'rect': {
        const rx = Math.max(0.5, Math.min(8, (cornerRadius / 50) * 8));
        return <rect x="3.5" y="3.5" width="17" height="17" rx={rx} />;
      }
      case 'diamond':
        return <polygon points="12,3 21,12 12,21 3,12" />;
      case 'hexagon':
        return <polygon points="12,3 19.8,7.5 19.8,16.5 12,21 4.2,16.5 4.2,7.5" />;
      case 'octagon':
        return (
          <polygon points="8.5,3.5 15.5,3.5 20.5,8.5 20.5,15.5 15.5,20.5 8.5,20.5 3.5,15.5 3.5,8.5" />
        );
      case 'star':
        return (
          <polygon points="12,2.8 14.8,8.5 21,9.4 16.5,13.8 17.6,20 12,17.1 6.4,20 7.5,13.8 3,9.4 9.2,8.5" />
        );
      case 'custom': {
        const n = Math.max(3, Math.min(12, sides));
        const pts: string[] = [];
        for (let i = 0; i < n; i++) {
          const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
          const x = 12 + 8.5 * Math.cos(angle);
          const y = 12 + 8.5 * Math.sin(angle);
          pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
        }
        return <polygon points={pts.join(' ')} />;
      }
    }
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {renderShape()}
    </svg>
  );
}
