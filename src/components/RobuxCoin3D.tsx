import { motion } from 'motion/react';
import { StarPayIcon } from './BrandLogo';

export function RobuxCoin3D({
  size = 56,
  className = '',
  animate = true,
}: {
  size?: number;
  className?: string;
  animate?: boolean;
}) {
  return (
    <motion.div
      whileHover={{ scale: 1.08, rotateY: 22 }}
      transition={{ duration: 0.2 }}
      style={{ width: size, height: size }}
      className={`relative select-none inline-flex items-center justify-center ${
        animate ? 'animate-coin-float' : ''
      } ${className}`}
    >
      <div
        className="w-full h-full rounded-2xl bg-gradient-to-br from-teal-400/35 via-[#2E7472]/50 to-slate-900 p-[3px] shadow-lg shadow-teal-500/30 coin-sheen flex items-center justify-center border border-teal-400/35"
        style={{ transform: 'perspective(400px) rotateX(8deg)' }}
      >
        <div className="w-full h-full rounded-[13px] bg-[#070B0E] flex items-center justify-center">
          <StarPayIcon className="w-[78%] h-[78%]" />
        </div>
      </div>
    </motion.div>
  );
}
