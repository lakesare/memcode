import React from 'react';

const rays = 'M28.6 18.7L35.6 20.0L28.6 21.3ZM28.5 22.0L31.5 24.8L27.4 24.5ZM27.0 25.1L31.0 31.0L25.1 27.0ZM24.5 27.4L24.8 31.5L22.0 28.5ZM21.3 28.6L20.0 35.6L18.7 28.6ZM18.0 28.5L15.2 31.5L15.5 27.4ZM14.9 27.0L9.0 31.0L13.0 25.1ZM12.6 24.5L8.5 24.8L11.5 22.0ZM11.4 21.3L4.4 20.0L11.4 18.7ZM11.5 18.0L8.5 15.2L12.6 15.5ZM13.0 14.9L9.0 9.0L14.9 13.0ZM15.5 12.6L15.2 8.5L18.0 11.5ZM18.7 11.4L20.0 4.4L21.3 11.4ZM22.0 11.5L24.8 8.5L24.5 12.6ZM25.1 13.0L31.0 9.0L27.0 14.9ZM27.4 15.5L31.5 15.2L28.5 18.0Z';

const Logo: React.FC = () => (
  <svg className="logo" viewBox="0 0 40 40" aria-hidden="true">
    <clipPath id="logo-night"><path d="M3.2 3.2V36.8H36.8Z"/></clipPath>
    <rect x="3.2" y="3.2" width="33.6" height="33.6" fill="#ebe5d9"/>
    <g fill="#b5532f">
      <circle cx="20" cy="20" r="7.2"/>
      <path d={rays}/>
    </g>
    <g clipPath="url(#logo-night)" fill="#d9ae55">
      <rect x="3.2" y="3.2" width="33.6" height="33.6" fill="#172452"/>
      <circle cx="20" cy="20" r="7.2"/>
      <path d={rays}/>
    </g>
    <rect x="3.2" y="3.2" width="33.6" height="33.6" fill="none" stroke="var(--engraving)" strokeWidth="0.75"/>
    <rect x="0.75" y="0.75" width="38.5" height="38.5" fill="none" stroke="var(--engraving)" strokeWidth="1.5"/>
  </svg>
);

export default Logo;
