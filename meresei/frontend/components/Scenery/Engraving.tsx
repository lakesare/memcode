import React from 'react';

interface EngravingProps {
  src: string;
  className: string;
  style?: React.CSSProperties;
}

const Engraving: React.FC<EngravingProps> = ({ src, className, style }) => (
  <div className={`engraving ${className}`} style={{ ...style, maskImage: `url(${src})`, WebkitMaskImage: `url(${src})` }}/>
);

export default Engraving;
