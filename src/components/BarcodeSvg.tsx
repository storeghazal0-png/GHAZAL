'use client';

import React from 'react';
import { encodeCode128B } from '@/lib/barcode';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  barHeight?: number;
  widthPercent?: number;
  quietZoneModules?: number;
  className?: string;
  showText?: boolean;
  textSize?: number;
  textWeight?: number;
}

export function BarcodeSvg({
  value,
  height = 54,
  barHeight = 44,
  widthPercent = 92,
  quietZoneModules = 12,
  className = '',
  showText = true,
  textSize = 18,
  textWeight = 700,
}: BarcodeSvgProps) {
  if (!value) return null;

  const actualBarHeight = Math.max(20, Math.min(140, Math.round(barHeight || height)));
  const { bars, totalWidth, validText } = encodeCode128B(value, quietZoneModules);

  return (
    <div
      className={`w-full flex flex-col items-center justify-center bg-white py-1 ${className}`}
      style={{ breakInside: 'avoid' }}
    >
      <svg
        viewBox={`0 0 ${totalWidth} ${actualBarHeight}`}
        style={{
          width: `${Math.max(40, Math.min(100, widthPercent))}%`,
          height: `${actualBarHeight}px`,
          display: 'block',
          background: '#FFFFFF',
        }}
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
      >
        <rect width={totalWidth} height={actualBarHeight} fill="#FFFFFF" />
        {bars.map((bar, idx) => (
          <rect
            key={idx}
            x={bar.x}
            y={0}
            width={bar.width}
            height={actualBarHeight}
            fill="#000000"
          />
        ))}
      </svg>
      {showText && (
        <div
          dir="ltr"
          style={{
            marginTop: '3px',
            fontSize: `${textSize}px`,
            fontWeight: textWeight,
            lineHeight: 1.15,
            fontFamily: 'monospace',
            letterSpacing: '1.5px',
            color: '#000000',
            textAlign: 'center',
            width: '100%',
            wordBreak: 'break-all',
          }}
        >
          {validText}
        </div>
      )}
    </div>
  );
}
