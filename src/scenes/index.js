import { implosion, tower, earthquake } from './structures.js';
import { dominoes, galton, jenga, bowling, market } from './stacks.js';
import { rube } from './machine.js';
import { avalanche, water, campfire, cloth } from './nature.js';
export const scenes = [implosion, tower, water, campfire, dominoes, avalanche, rube, market, bowling, galton, cloth, earthquake, jenga];
export const byId = (id) => scenes.find((s) => s.id === id);
