import React from 'react';
import Svg, { Path } from 'react-native-svg';

// Simple carrot: tapered orange root with three lime leaves.
export function CarrotIcon({ size = 24 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      {/* leaves */}
      <Path d="M15.2 8.6c-.4-2.6.4-4.9 2.4-6.4.5 2.5-.2 4.7-2.4 6.4z" fill="#8BC34A" />
      <Path d="M15.6 8.9c1.6-2.1 3.9-3 6.4-2.5-1.4 2.1-3.7 3-6.4 2.5z" fill="#B8F23A" />
      <Path d="M15 8.8c-1.5-1.6-3.5-2.2-5.6-1.6 1.3 1.7 3.3 2.3 5.6 1.6z" fill="#7CB342" />
      {/* root */}
      <Path
        d="M16.1 9.9c-1.3-1.3-3.3-1.4-4.6-.2L3.3 19.3c-.9 1 .4 2.3 1.4 1.4l9.6-8.2c1.3-1.1 1.2-3.3-.2-4.6z"
        fill="#F28C28"
      />
      {/* ridges */}
      <Path d="M9.2 12.9l1.6 1.4M7 15.5l1.3 1.1M11.6 10.5l1.4 1.3" stroke="#C96A12" strokeWidth={0.9} strokeLinecap="round" />
    </Svg>
  );
}
