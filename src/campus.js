import { NB, SB } from './layout.js';
import { Kit } from './kit.js';
import * as A from './campus_main.js';
import * as B from './campus_blocks.js';
import * as S from './campus_south.js';
import * as C from './campus_site.js';
import * as E from './campus_east.js';
export function buildCampus(trees = []) { const K = new Kit(); A.adminBlock(K); A.sideBlock(K, NB, -1, false); A.sideBlock(K, SB, 1, true); A.clc(K); A.amphitheatre(K); B.rbBlock(K); B.vbBlock(K); B.akBlock(K); B.auditoriums(K); B.hostels(K); B.tallBlock(K); S.artsFront(K); E.appliedSciences(K); E.houses(K); E.collegeGround(K); S.workshops(K); S.canteenAndRoadside(K); C.gate(K); C.roads(K); C.site(K); C.vehicles(K); C.planting(K, trees); return K; }
