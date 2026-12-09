import React from 'react';

interface WhiteVoidLogoProps {
  size?: number;
}

export const WhiteVoidLogo: React.FC<WhiteVoidLogoProps> = ({ size = 30 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    style={{ display: 'block', flexShrink: 0 }}
    aria-label="Logo WhiteVoid"
  >
    <rect x="3" y="3" width="58" height="58" rx="14" fill="#ffffff" stroke="#111111" strokeWidth="3.2" />
    <path
      d="M30 37.5C24.5 28 14.5 29 14.5 37.5C14.5 46 24.5 47 30 37.5C35.5 28 45.5 29 45.5 37.5C45.5 46 35.5 47 30 37.5Z"
      stroke="#111111"
      strokeWidth="3.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M37 31.1L47 21.1" stroke="#111111" strokeWidth="3.8" strokeLinecap="round" />
    <path
      d="M50 18.1L48.2 24.1L44 19.9L50 18.1Z"
      fill="#111111"
      stroke="#111111"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
  </svg>
);
