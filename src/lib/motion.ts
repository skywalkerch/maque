import type { Transition, Variants } from "motion/react";

export const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const EASE_IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];
export const EASE_SMOOTH: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const DURATION = {
  micro: 0.12,
  fast: 0.16,
  base: 0.2,
  slow: 0.28,
};

export const TWEEN_FAST: Transition = {
  duration: DURATION.fast,
  ease: EASE_OUT,
};

export const TWEEN_BASE: Transition = {
  duration: DURATION.base,
  ease: EASE_OUT,
};

export const TWEEN_EXIT: Transition = {
  duration: DURATION.micro,
  ease: EASE_IN_OUT,
};

export const SPRING_SOFT: Transition = {
  type: "spring",
  stiffness: 380,
  damping: 34,
  mass: 0.8,
};

export const SPRING_SNAPPY: Transition = {
  type: "spring",
  stiffness: 430,
  damping: 34,
  mass: 0.7,
};

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0, transition: TWEEN_BASE },
  exit: { opacity: 0, y: -3, transition: TWEEN_EXIT },
};

export const fadeVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: TWEEN_FAST },
  exit: { opacity: 0, transition: TWEEN_EXIT },
};

export const overlayVariants: Variants = {
  initial: { opacity: 0, y: 10, scale: 0.985 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: SPRING_SOFT,
  },
  exit: {
    opacity: 0,
    y: 4,
    scale: 0.992,
    transition: TWEEN_EXIT,
  },
};

export const popoverVariants: Variants = {
  initial: { opacity: 0, y: 6, scale: 0.97 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: TWEEN_FAST,
  },
  exit: {
    opacity: 0,
    y: 4,
    scale: 0.98,
    transition: TWEEN_EXIT,
  },
};

export const menuVariants: Variants = {
  initial: { opacity: 0, y: 4, scale: 0.985 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: TWEEN_FAST,
  },
  exit: {
    opacity: 0,
    y: 3,
    scale: 0.99,
    transition: TWEEN_EXIT,
  },
};

export const collapseVariants: Variants = {
  initial: { opacity: 0, y: -6, scale: 0.985 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: TWEEN_FAST,
  },
  exit: {
    opacity: 0,
    y: -4,
    scale: 0.99,
    transition: TWEEN_EXIT,
  },
};

export const dockVariants: Variants = {
  initial: { opacity: 0, x: 42, scale: 0.985 },
  animate: {
    opacity: 1,
    x: 0,
    scale: 1,
    transition: SPRING_SOFT,
  },
  exit: {
    opacity: 0,
    x: 34,
    scale: 0.992,
    transition: TWEEN_EXIT,
  },
};

export const drawerHandleVariants: Variants = {
  initial: { opacity: 0, x: 24 },
  animate: {
    opacity: 1,
    x: 0,
    transition: SPRING_SOFT,
  },
  exit: {
    opacity: 0,
    x: 24,
    transition: TWEEN_EXIT,
  },
};

export const toastVariants: Variants = {
  initial: { opacity: 0, y: 14, scale: 0.96 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: SPRING_SNAPPY,
  },
  exit: {
    opacity: 0,
    y: 8,
    scale: 0.97,
    transition: TWEEN_EXIT,
  },
};

export const listItemVariants: Variants = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0, transition: TWEEN_FAST },
  exit: { opacity: 0, y: 2, transition: TWEEN_EXIT },
};

export const revealVariants: Variants = {
  initial: { opacity: 0, y: 5 },
  animate: { opacity: 1, y: 0, transition: TWEEN_BASE },
};

export const panelSlideVariants: Variants = {
  initial: { opacity: 0, x: 10 },
  animate: { opacity: 1, x: 0, transition: TWEEN_BASE },
  exit: { opacity: 0, x: -6, transition: TWEEN_EXIT },
};
