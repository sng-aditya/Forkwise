import React from 'react';
import type { PieceTheme } from '../types/chess';

interface PieceProps {
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  color: 'w' | 'b';
  theme?: PieceTheme;
  className?: string;
  disableShadow?: boolean;
}

export const PIECE_THEMES: Record<PieceTheme, { name: string; desc: string }> = {
  cburnett: { name: 'CBurnett', desc: 'Classic open-source SVG set' },
  merida: { name: 'Merida', desc: 'Tournament favorite SVG set' },
  alpha: { name: 'Alpha', desc: 'Clean modern SVG set' },
  guardians: { name: 'Guardians vs Wraiths', desc: 'Illustrated fantasy set' },
  neo: { name: 'Neo Modern', desc: 'Crisp tournament silhouettes' },
  classic: { name: 'Classic Wood', desc: 'Traditional Staunton ivory & ebony' },
  crystal: { name: 'Crystal Glass', desc: 'Translucent glowing pieces' },
  minimal: { name: 'Nordic Minimal', desc: 'Clean geometric flat style' },
};

export const ChessPiece: React.FC<PieceProps> = ({
  type,
  color,
  theme = 'cburnett',
  className = 'w-full h-full',
  disableShadow = false,
}) => {
  if (theme === 'cburnett' || theme === 'merida' || theme === 'alpha') {
    return (
      <img
        src={`/pieces/${theme}/${color}${type.toUpperCase()}.svg`}
        alt={`${color === 'w' ? 'White' : 'Black'} ${type}`}
        width={45}
        height={45}
        decoding="async"
        loading="lazy"
        draggable={false}
        className={`${className} object-contain select-none pointer-events-none`}
        style={disableShadow ? undefined : { filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.28))' }}
      />
    );
  }
  if (theme === 'guardians') {
    return (
      <img
        src={`/pieces/guardians/${color}${type}.png`}
        alt={`${color === 'w' ? 'White' : 'Black'} ${type}`}
        width={45}
        height={45}
        decoding="async"
        loading="lazy"
        draggable={false}
        className={`${className} object-contain select-none pointer-events-none`}
        style={disableShadow ? undefined : { filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.42))' }}
      />
    );
  }
  const isWhite = color === 'w';
  const uid = `${theme}-${color}-${type}`;

  // Theme palette configuration
  let gradTop = '#ffffff';
  let gradBottom = '#e2e8f0';
  let stroke = '#1e293b';
  let innerStroke = '#334155';
  let fillOpacity = 1;
  let shadow = 'drop-shadow(0 2px 3px rgba(0,0,0,0.38))';

  if (theme === 'neo') {
    gradTop = isWhite ? '#ffffff' : '#3b4252';
    gradBottom = isWhite ? '#dbeafe' : '#181c24';
    stroke = isWhite ? '#1e293b' : '#090b10';
    innerStroke = isWhite ? '#475569' : '#cbd5e1';
  } else if (theme === 'classic') {
    gradTop = isWhite ? '#fffbeb' : '#4a3525';
    gradBottom = isWhite ? '#fde68a' : '#231710';
    stroke = isWhite ? '#451a03' : '#120a05';
    innerStroke = isWhite ? '#78350f' : '#d97706';
  } else if (theme === 'crystal') {
    gradTop = isWhite ? '#e0f2fe' : '#312e81';
    gradBottom = isWhite ? '#7dd3fc' : '#0f172a';
    stroke = isWhite ? '#0284c7' : '#818cf8';
    innerStroke = isWhite ? '#ffffff' : '#c7d2fe';
    fillOpacity = 0.86;
    shadow = isWhite
      ? 'drop-shadow(0 0 5px rgba(56,189,248,0.55))'
      : 'drop-shadow(0 0 6px rgba(129,140,248,0.55))';
  } else if (theme === 'minimal') {
    gradTop = isWhite ? '#fffdf2' : '#26352c';
    gradBottom = isWhite ? '#fffdf2' : '#26352c';
    stroke = isWhite ? '#253126' : '#101a13';
    innerStroke = isWhite ? '#627166' : '#c3d1c4';
    shadow = 'drop-shadow(0 1px 2px rgba(0,0,0,0.3))';
  }

  const fill = `url(#grad-${uid})`;
  const strokeWidth = theme === 'minimal' ? 2.2 : 1.55;

  const renderDefs = () => (
    <defs>
      <linearGradient id={`grad-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor={gradTop} stopOpacity={fillOpacity} />
        <stop offset="100%" stopColor={gradBottom} stopOpacity={fillOpacity} />
      </linearGradient>
    </defs>
  );

  // Minimalist geometric variants for 'minimal' theme
  if (theme === 'minimal') {
    return (
      <svg viewBox="0 0 45 45" className={className} style={{ filter: shadow }}>
        {renderDefs()}
        {type === 'p' && (
          <g fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round">
            <circle cx="22.5" cy="14" r="5" />
            <path d="M13 38h19l-4-16H17l-4 16z" />
          </g>
        )}
        {type === 'r' && (
          <g fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round">
            <path d="M12 10h4v4h4v-4h5v4h4v-4h4v8l-3 3v12l2 5H13l2-5V21l-3-3v-8z" />
          </g>
        )}
        {type === 'n' && (
          <g fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round">
            <path d="M14 38h19V22c0-7-5-13-13-13l-2 4-7 7 3 4 6-3c0 5-6 9-6 17z" />
            <circle cx="19" cy="17" r="1.2" fill={stroke} stroke="none" />
          </g>
        )}
        {type === 'b' && (
          <g fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round">
            <circle cx="22.5" cy="8.5" r="2.5" />
            <path d="M22.5 11c-6 5-7 13-3 19h7c4-6 3-14-4-19z" />
            <path d="M13 38h19l-2-5H15l-2 5z" />
          </g>
        )}
        {type === 'q' && (
          <g fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round">
            <circle cx="10" cy="13" r="2" />
            <circle cx="16.5" cy="10" r="2" />
            <circle cx="22.5" cy="8.5" r="2.2" />
            <circle cx="28.5" cy="10" r="2" />
            <circle cx="35" cy="13" r="2" />
            <path d="M13 38h19l3-21-7 8-5.5-11-5.5 11-7-8 3 21z" />
          </g>
        )}
        {type === 'k' && (
          <g fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round">
            <path d="M22.5 7v8M18.5 11h8" strokeLinecap="round" />
            <path d="M13 38h19l2-14c0-5-5-8-11.5-8S11 19 11 24l2 14z" />
          </g>
        )}
      </svg>
    );
  }

  switch (type) {
    case 'p':
      return (
        <svg viewBox="0 0 45 45" className={className} style={{ filter: shadow }}>
          {renderDefs()}
          <path
            d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
          <path
            d="M14.5 36.5h16"
            stroke={innerStroke}
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.55"
          />
        </svg>
      );

    case 'r':
      return (
        <svg viewBox="0 0 45 45" className={className} style={{ filter: shadow }}>
          {renderDefs()}
          <g fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
            <path d="M34 14l-3 3H14l-3-3" />
            <path d="M31 17v12.5H14V17" />
            <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
            <path d="M11 14h23" fill="none" />
          </g>
          <path
            d="M14 17h17M14 29.5h17M12 36h21"
            stroke={innerStroke}
            strokeWidth="1.1"
            opacity="0.5"
            fill="none"
          />
        </svg>
      );

    case 'n':
      return (
        <svg viewBox="0 0 45 45" className={className} style={{ filter: shadow }}>
          {renderDefs()}
          <g fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
            <path d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18" />
            <path d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10" />
            <circle cx="15" cy="15.5" r="1.2" fill={innerStroke} stroke="none" />
            <path d="M 9.5 25.5 A 0.5 0.5 0 1 1 8.5,25.5 A 0.5 0.5 0 1 1 9.5 25.5 z" fill={innerStroke} stroke="none" />
          </g>
        </svg>
      );

    case 'b':
      return (
        <svg viewBox="0 0 45 45" className={className} style={{ filter: shadow }}>
          {renderDefs()}
          <g fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
            <circle cx="22.5" cy="8" r="2.5" />
          </g>
          <path
            d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5"
            stroke={innerStroke}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'q':
      return (
        <svg viewBox="0 0 45 45" className={className} style={{ filter: shadow }}>
          {renderDefs()}
          <g fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
            <circle cx="6" cy="12" r="2.5" />
            <circle cx="14" cy="9" r="2.5" />
            <circle cx="22.5" cy="8" r="2.5" />
            <circle cx="31" cy="9" r="2.5" />
            <circle cx="39" cy="12" r="2.5" />
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
            <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke={innerStroke} strokeWidth="1.2" opacity="0.65" />
          </g>
        </svg>
      );

    case 'k':
      return (
        <svg viewBox="0 0 45 45" className={className} style={{ filter: shadow }}>
          {renderDefs()}
          <g fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
            <path d="M22.5 11.63V6M20 8h5" />
            <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
            <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
            <path
              d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0"
              fill="none"
              stroke={innerStroke}
              strokeWidth="1.2"
              opacity="0.65"
            />
          </g>
        </svg>
      );
  }
};
