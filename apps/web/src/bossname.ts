// Words about a boss, with the name it goes by in the chosen look (D-158). Apart from its table (boss.tsx), because "How to
// play" needs the words, and must not load the table for them (D-107).
import { bossById } from '@wizard/game-engine';
import type { BossId } from '@wizard/game-engine';
import { activeLook, inCostume } from './art/theme.ts';

export const aboutBoss = (id: BossId | undefined, text: string): string => (id ? text.replaceAll(bossById(id).name, inCostume(bossById(id), activeLook()).name) : text);
