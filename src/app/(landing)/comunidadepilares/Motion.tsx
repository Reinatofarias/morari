'use client';

import type { ReactNode } from 'react';
import { MotionConfig, motion, useScroll, useSpring, useTransform } from 'framer-motion';

// Animações de rolagem da LP Comunidade Pilares. Moderadas e de uma vez só (once),
// desligadas para quem pede menos movimento no sistema (reducedMotion="user").

const EASE = [0.22, 1, 0.36, 1] as const;

export function MotionRoot({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

// Barra dourada fina no topo que acompanha a leitura.
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.3 });
  return (
    <motion.div
      aria-hidden
      style={{ scaleX }}
      className="fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-gradient-to-r from-[#8E6F2E] via-[#C9A84C] to-[#F1DC9A]"
    />
  );
}

type Tag = 'div' | 'section' | 'ul' | 'ol' | 'li' | 'p' | 'h2';

export function Reveal({
  children,
  as = 'div',
  delay = 0,
  y = 28,
  className,
}: {
  children: ReactNode;
  as?: Tag;
  delay?: number;
  y?: number;
  className?: string;
}) {
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.8, ease: EASE, delay }}
    >
      {children}
    </Comp>
  );
}

const listVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.05 } },
};
const itemVariants = {
  hidden: { opacity: 0, y: 22 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE } },
};

export function Stagger({ children, as = 'div', className }: { children: ReactNode; as?: Tag; className?: string }) {
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      variants={listVariants}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: '-60px' }}
    >
      {children}
    </Comp>
  );
}

export function StaggerItem({ children, as = 'div', className }: { children: ReactNode; as?: Tag; className?: string }) {
  const Comp = motion[as];
  return (
    <Comp className={className} variants={itemVariants}>
      {children}
    </Comp>
  );
}

// Entrada do painel-capa: sobe e cresce levemente ao carregar,
// depois se afasta devagar enquanto a página rola (parallax suave).
export function HeroArt({ children }: { children: ReactNode }) {
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 700], [0, 60]);
  const scale = useTransform(scrollY, [0, 700], [1, 0.96]);
  return (
    <motion.div style={{ y, scale }}>
      <motion.div
        initial={{ opacity: 0, y: 40, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 1.1, ease: EASE, delay: 0.25 }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}
