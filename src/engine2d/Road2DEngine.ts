import {
  CAR_COLORS,
  DEDICATION,
  LOVE_NOTES,
  ROMANTIC_BILLBOARD_LINES,
  STAGES,
  UNDERGLOW_PRESETS,
} from '../data/gameData';
import type {
  CameraMode,
  InputState,
  LoveNote,
  QualityLevel,
  StageDefinition,
  VehicleTelemetry,
  WeatherEffect,
  ZoneTheme,
} from '../types/game';

interface SegmentSprite {
  type:
    | 'building'
    | 'lamp'
    | 'palm'
    | 'cherry'
    | 'pine'
    | 'fountain'
    | 'cafe'
    | 'beach_umbrella'
    | 'lantern_post'
    | 'rock'
    | 'cloud_bank'
    | 'rose_bush'
    | 'marble_pillar'
    | 'person'
    | 'billboard'
    | 'bridge_tower'
    | 'boat';
  offset: number;
  scale: number;
  color: string;
  text?: string;
  phase: number;
}

interface TrafficCar {
  z: number;
  offset: number;
  speed: number;
  color: string;
}

interface HeartItem {
  z: number;
  offset: number;
  collected: boolean;
  noteIdx: number;
}

interface RoadSegment {
  index: number;
  p1: { worldX: number; worldY: number; worldZ: number; sx: number; sy: number; sw: number };
  p2: { worldX: number; worldY: number; worldZ: number; sx: number; sy: number; sw: number };
  curve: number;
  sprites: SegmentSprite[];
  overheadType: 'none' | 'tunnel' | 'cafe_lights' | 'festival_banner' | 'rose_arch' | 'paradise_arch';
  dark: boolean;
}

interface Particle2D {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  isHeart: boolean;
}

interface AmbientWeatherItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
}

export interface Stage2DHUDState {
  stage: StageDefinition;
  objectiveTitle: string;
  progressText: string;
  progressRatio: number;
  timerRemainingSec: number | null;
}

export class Road2DEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  private width = 800;
  private height = 450;
  private dpr = 1;

  private readonly segLen = 100;
  private readonly baseRoadWidth = 420;
  private roadWidth = 420;
  private readonly cameraDepth = 0.84;
  private segments: RoadSegment[] = [];
  private trackLength = 0;

  private currentStage: StageDefinition = STAGES[0];
  private freeRoamMode = false;
  private positionZ = 0;
  private playerX = 0;
  private speed = 0;
  private nosCharge = 100;
  private nosActive = false;
  private steerVisual = 0;
  private drifting = false;

  private hearts: HeartItem[] = [];
  private traffic: TrafficCar[] = [];
  private collectedHearts = 0;
  private speedTargetAchieved = false;
  private timerRemaining: number | null = null;
  private lastGhazalSeg = -99;
  private ghazalIndex = 0;
  private finaleTriggered = false;
  private autopilotParking = false;

  private particles: Particle2D[] = [];
  private weatherItems: AmbientWeatherItem[] = [];
  private stars: Array<{ x: number; y: number; r: number; phase: number }> = [];
  private colorId = 'cherry-red';
  private underglowId = 'pink';
  private cameraMode: CameraMode = 'chase';
  private quality: QualityLevel = 'medium';
  private showcaseAngle = 0;

  public onGhazalBillboard?: (line: string) => void;
  public onLoveNote?: (note: LoveNote) => void;
  public onStageComplete?: (completedStageId: number, nextStageId: number | null) => void;
  public onEnterFinale?: () => void;
  public onTimerExpired?: (stageTitle: string) => void;
  public onHeartCollectSound?: (count: number) => void;
  public onBumpSound?: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.initStars();
    this.initWeatherPool();
    this.loadStage(1, false);
  }

  private initStars(): void {
    this.stars = [];
    for (let i = 0; i < 70; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random() * 0.44,
        r: 0.7 + Math.random() * 1.7,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private initWeatherPool(): void {
    this.weatherItems = [];
    for (let i = 0; i < 42; i++) {
      this.weatherItems.push({
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.08,
        vy: 0.08 + Math.random() * 0.14,
        size: 3 + Math.random() * 5,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  public setCarStyle(colorId: string, underglowId: string): void {
    this.colorId = colorId;
    this.underglowId = underglowId;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public cycleCamera(): CameraMode {
    this.cameraMode = this.cameraMode === 'chase' ? 'cockpit' : 'chase';
    return this.cameraMode;
  }

  public setQuality(q: QualityLevel): void {
    this.quality = q;
    this.resize();
  }

  public addShowcaseDrag(dx: number): void {
    this.showcaseAngle += dx * 0.01;
  }

  public resize(): void {
    const rawDpr = window.devicePixelRatio || 1;
    this.dpr = this.quality === 'low' ? 1 : this.quality === 'medium' ? Math.min(1.5, rawDpr) : Math.min(2, rawDpr);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  public loadStage(stageId: number, freeRoam = false): StageDefinition {
    const st = STAGES.find((s) => s.id === stageId) || STAGES[0];
    this.currentStage = st;
    this.roadWidth = this.baseRoadWidth * (st.roadWidthFactor ?? 1);
    this.freeRoamMode = freeRoam;
    this.positionZ = 0;
    this.playerX = 0;
    this.speed = 0;
    this.nosCharge = 100;
    this.nosActive = false;
    this.collectedHearts = 0;
    this.speedTargetAchieved = false;
    this.timerRemaining = freeRoam ? null : st.timeLimitSec ?? null;
    this.lastGhazalSeg = -99;
    this.finaleTriggered = false;
    this.autopilotParking = false;
    this.particles = [];

    this.buildSingleRoad(st);
    return st;
  }

  private buildSingleRoad(st: StageDefinition): void {
    this.segments = [];
    const totalSegs = Math.max(85, Math.round((st.lengthMeters * 10) / this.segLen));
    this.trackLength = totalSegs * this.segLen;

    let yAccum = 0;
    const outfitPalette = ['#ff4d8d', '#c77dff', '#ffd166', '#90e0ef', '#ffffff', '#ff85b3'];
    const buildingPalette =
      st.theme === 'rain_city' ? ['#0d2642', '#0a3357', '#112a4a', '#081c33'] : ['#23113b', '#1b1438', '#2d123e', '#171936'];

    for (let i = 0; i < totalSegs; i++) {
      const t = i / totalSegs;
      let curve = 0;
      let slope = 0;

      if (st.theme === 'tunnel') {
        curve = Math.sin(t * Math.PI * 2) * 0.45;
        slope = -Math.sin(t * Math.PI) * 14;
      } else if (st.theme === 'bridge' || st.theme === 'flower_bridge') {
        curve = Math.sin(t * Math.PI * 2) * 0.45;
        slope = Math.cos(t * Math.PI) * 32;
      } else if (st.theme === 'mountain' || st.theme === 'clouds') {
        curve = Math.sin(t * Math.PI * 5.5) * 1.65;
        slope = Math.sin(t * Math.PI * 3) * 38 + 14;
      } else if (st.theme === 'coast' || st.theme === 'palms_dusk' || st.theme === 'sunset') {
        curve = Math.sin(t * Math.PI * 3.5) * 1.15;
        slope = Math.sin(t * Math.PI * 2) * 12;
      } else {
        curve = Math.sin(t * Math.PI * 3) * 0.85;
        slope = Math.sin(t * Math.PI * 4) * 6;
      }

      const prevY = yAccum;
      yAccum += slope;

      const sprites: SegmentSprite[] = [];

      // Roadside Arabic Ghazal Billboards every 6 segments
      if (i > 4 && i % 6 === 0) {
        const line = ROMANTIC_BILLBOARD_LINES[(this.ghazalIndex + Math.floor(i / 6)) % ROMANTIC_BILLBOARD_LINES.length];
        const side = Math.floor(i / 6) % 2 === 0 ? -1.48 : 1.48;
        sprites.push({
          type: 'billboard',
          offset: side,
          scale: 1,
          color: st.accentColor,
          text: line,
          phase: i,
        });
      }

      if (i % 2 === 0) {
        this.populateZoneSideSprites(st.theme, i, sprites, buildingPalette);
      }

      if (i % 4 === 1 && st.theme !== 'tunnel' && st.theme !== 'mountain' && st.theme !== 'clouds') {
        sprites.push({ type: 'lamp', offset: -1.16, scale: 1, color: st.accentColor, phase: i });
        sprites.push({ type: 'lamp', offset: 1.16, scale: 1, color: st.accentColor, phase: i });
      }

      if (i > 3 && i % 3 === 0 && st.theme !== 'tunnel') {
        const personSide = i % 2 === 0 ? -1.28 : 1.28;
        sprites.push({
          type: 'person',
          offset: personSide,
          scale: 1,
          color: outfitPalette[i % outfitPalette.length],
          phase: i * 0.9,
        });
        if (['paradise', 'lanterns', 'cafes', 'park', 'coast'].includes(st.theme)) {
          sprites.push({
            type: 'person',
            offset: -personSide * 1.08,
            scale: 0.95,
            color: outfitPalette[(i + 2) % outfitPalette.length],
            phase: i * 1.3,
          });
        }
      }

      let overheadType: RoadSegment['overheadType'] = 'none';
      if (st.theme === 'tunnel' && i % 2 === 0) overheadType = 'tunnel';
      else if (st.theme === 'cafes' && i % 4 === 0) overheadType = 'cafe_lights';
      else if (st.theme === 'lanterns' && i % 4 === 0) overheadType = 'festival_banner';
      else if ((st.theme === 'rose_valley' || st.theme === 'flower_bridge') && i % 5 === 0) overheadType = 'rose_arch';
      else if (st.theme === 'paradise' && i % 4 === 0) overheadType = 'paradise_arch';

      this.segments.push({
        index: i,
        p1: { worldX: 0, worldY: prevY, worldZ: i * this.segLen, sx: 0, sy: 0, sw: 0 },
        p2: { worldX: 0, worldY: yAccum, worldZ: (i + 1) * this.segLen, sx: 0, sy: 0, sw: 0 },
        curve,
        sprites,
        overheadType,
        dark: Math.floor(i / 2) % 2 === 1,
      });
    }

    this.hearts = [];
    const heartCount = st.targetHearts ? st.targetHearts + 3 : 7;
    const lanes = [-0.58, 0, 0.58];
    for (let h = 0; h < heartCount; h++) {
      const z = ((h + 1) / (heartCount + 1)) * (this.trackLength - 700) + 450;
      this.hearts.push({
        z,
        offset: lanes[h % lanes.length],
        collected: false,
        noteIdx: (st.id - 1 + h) % LOVE_NOTES.length,
      });
    }

    this.traffic = [];
    const tCount = Math.round(st.trafficDensity * 14);
    const tColors = ['#4cc9f0', '#c77dff', '#ff85b3', '#adb5bd', '#ffd166'];
    for (let c = 0; c < tCount; c++) {
      this.traffic.push({
        z: 900 + (c / Math.max(1, tCount)) * (this.trackLength - 1300),
        offset: c % 2 === 0 ? -0.52 : 0.52,
        speed: 220 + (c % 3) * 55,
        color: tColors[c % tColors.length],
      });
    }
  }

  private populateZoneSideSprites(
    theme: ZoneTheme,
    i: number,
    sprites: SegmentSprite[],
    buildingPalette: string[]
  ): void {
    switch (theme) {
      case 'city':
      case 'rain_city':
        sprites.push({
          type: 'building',
          offset: -1.95 - (i % 3) * 0.25,
          scale: 1 + (i % 4) * 0.28,
          color: buildingPalette[i % buildingPalette.length],
          phase: i,
        });
        sprites.push({
          type: 'building',
          offset: 1.95 + ((i + 1) % 3) * 0.25,
          scale: 1 + ((i + 2) % 4) * 0.25,
          color: buildingPalette[(i + 1) % buildingPalette.length],
          phase: i,
        });
        break;
      case 'park':
        sprites.push({ type: 'cherry', offset: -1.55, scale: 1.15, color: '#ff85b3', phase: i });
        sprites.push({ type: 'cherry', offset: 1.55, scale: 1.15, color: '#ff4d8d', phase: i });
        if (i % 10 === 4) {
          sprites.push({ type: 'fountain', offset: -1.85, scale: 1.1, color: '#90e0ef', phase: i });
        }
        break;
      case 'cafes':
        sprites.push({ type: 'cafe', offset: -1.55, scale: 1.05, color: '#ff4d8d', phase: i });
        sprites.push({ type: 'cafe', offset: 1.55, scale: 1.05, color: '#ffb703', phase: i });
        break;
      case 'bridge':
        if (i % 8 === 0) {
          sprites.push({ type: 'bridge_tower', offset: -1.14, scale: 1, color: '#72efdd', phase: i });
          sprites.push({ type: 'bridge_tower', offset: 1.14, scale: 1, color: '#72efdd', phase: i });
        }
        if (i % 10 === 2) {
          sprites.push({ type: 'boat', offset: 2.35, scale: 1, color: '#4cc9f0', phase: i });
        }
        break;
      case 'coast':
        sprites.push({ type: 'beach_umbrella', offset: -1.55, scale: 1.05, color: i % 4 === 0 ? '#ff4d8d' : '#ffd166', phase: i });
        if (i % 6 === 2) {
          sprites.push({ type: 'boat', offset: 2.25, scale: 1, color: '#ffffff', phase: i });
        }
        break;
      case 'palms_dusk':
        sprites.push({ type: 'palm', offset: -1.5, scale: 1.15, color: '#1b4332', phase: i });
        sprites.push({ type: 'palm', offset: 1.5, scale: 1.15, color: '#240b36', phase: i });
        break;
      case 'lanterns':
        sprites.push({ type: 'lantern_post', offset: -1.48, scale: 1.1, color: '#ffb703', phase: i });
        sprites.push({ type: 'lantern_post', offset: 1.48, scale: 1.1, color: '#fb8500', phase: i });
        break;
      case 'mountain':
        sprites.push({ type: 'rock', offset: -1.85, scale: 1.1 + (i % 3) * 0.35, color: '#2b2d3b', phase: i });
        sprites.push({ type: 'pine', offset: 1.55, scale: 1.1, color: '#143b2e', phase: i });
        break;
      case 'clouds':
        sprites.push({ type: 'cloud_bank', offset: -1.65, scale: 1.25, color: '#d8f3ff', phase: i });
        sprites.push({ type: 'cloud_bank', offset: 1.65, scale: 1.25, color: '#e0fbfc', phase: i });
        break;
      case 'sunset':
        sprites.push({ type: 'palm', offset: -1.52, scale: 1.05, color: '#3b0a22', phase: i });
        if (i % 6 === 0) {
          sprites.push({ type: 'boat', offset: 2.25, scale: 1, color: '#ffd166', phase: i });
        }
        break;
      case 'rose_valley':
        sprites.push({ type: 'rose_bush', offset: -1.48, scale: 1.1, color: '#ff2e88', phase: i });
        sprites.push({ type: 'rose_bush', offset: 1.48, scale: 1.1, color: '#ff5c8a', phase: i });
        break;
      case 'flower_bridge':
        sprites.push({ type: 'marble_pillar', offset: -1.25, scale: 1, color: '#ff85b3', phase: i });
        sprites.push({ type: 'marble_pillar', offset: 1.25, scale: 1, color: '#ff85b3', phase: i });
        break;
      case 'paradise':
        sprites.push({ type: 'marble_pillar', offset: -1.28, scale: 1.1, color: '#ffd166', phase: i });
        sprites.push({ type: 'marble_pillar', offset: 1.28, scale: 1.1, color: '#ffd166', phase: i });
        sprites.push({ type: 'cherry', offset: -1.78, scale: 1.2, color: '#ff85b3', phase: i });
        sprites.push({ type: 'lantern_post', offset: 1.72, scale: 1.1, color: '#ffd166', phase: i });
        break;
    }
  }

  public startFinaleAutopilot(): void {
    this.autopilotParking = true;
    this.finaleTriggered = true;
  }

  public updateDriving(dt: number, time: number, input: InputState): {
    telemetry: VehicleTelemetry;
    hud: Stage2DHUDState;
    deltaKm: number;
  } {
    const cDt = Math.min(0.05, dt);

    if (this.autopilotParking) {
      this.speed = Math.max(0, this.speed - 380 * cDt);
      this.playerX += (0 - this.playerX) * Math.min(1, cDt * 4);
      this.positionZ = Math.min(this.trackLength - this.segLen * 3, this.positionZ + this.speed * cDt);
      this.nosActive = false;
      this.drifting = false;
      this.steerVisual = 0;

      if (Math.random() < 0.16) {
        this.spawnBurst(this.width * (0.2 + Math.random() * 0.6), this.height * (0.18 + Math.random() * 0.25), '#ff4d8d', 8);
      }
    } else {
      const wantNos = input.nos && this.nosCharge > 2 && input.throttle > 0.1;
      if (wantNos) {
        this.nosActive = true;
        this.nosCharge = Math.max(0, this.nosCharge - 25 * cDt);
      } else {
        this.nosActive = false;
        this.nosCharge = Math.min(100, this.nosCharge + (5 + (this.speed / 800) * 5) * cDt);
      }

      const maxSpeed = this.nosActive ? 980 : 740;
      const accel = this.nosActive ? 540 : 340;

      if (input.throttle > 0.05) {
        this.speed += input.throttle * accel * (1 - (this.speed / maxSpeed) * 0.58) * cDt;
      } else if (input.brake > 0.05) {
        this.speed = Math.max(0, this.speed - input.brake * 560 * cDt);
      } else {
        this.speed = Math.max(0, this.speed - 160 * cDt);
      }

      const segIdx = Math.floor(this.positionZ / this.segLen) % this.segments.length;
      const currSeg = this.segments[segIdx];
      const speedNorm = Math.min(1, this.speed / 620);

      const centrifugal = (currSeg?.curve || 0) * speedNorm * 0.34;
      this.playerX += (input.steer * 1.48 * Math.max(0.25, speedNorm) - centrifugal) * cDt;
      this.playerX = Math.max(-1.02, Math.min(1.02, this.playerX));

      if (Math.abs(this.playerX) > 0.88 && this.speed > 320) {
        this.speed = Math.max(300, this.speed - 110 * cDt);
      }

      this.steerVisual += (input.steer - this.steerVisual) * Math.min(1, cDt * 10);
      this.drifting =
        (this.speed > 380 && Math.abs(input.steer) > 0.65) ||
        (this.speed > 340 && input.brake > 0.5);

      this.positionZ += this.speed * cDt;

      for (const tc of this.traffic) {
        tc.z += tc.speed * cDt;
        if (tc.z > this.trackLength - 240) tc.z = 360;
        if (Math.abs(tc.z - (this.positionZ + 120)) < 75 && Math.abs(tc.offset - this.playerX) < 0.25) {
          if (this.speed > tc.speed + 60) {
            this.speed = Math.max(160, this.speed * 0.55);
            this.playerX += this.playerX < tc.offset ? -0.22 : 0.22;
            this.onBumpSound?.();
          }
        }
      }

      if (segIdx !== this.lastGhazalSeg && currSeg) {
        for (const sp of currSeg.sprites) {
          if (sp.type === 'billboard' && sp.text) {
            this.lastGhazalSeg = segIdx;
            this.ghazalIndex = (this.ghazalIndex + 1) % ROMANTIC_BILLBOARD_LINES.length;
            this.onGhazalBillboard?.(sp.text);
          }
        }
      }

      for (const h of this.hearts) {
        if (h.collected) continue;
        if (Math.abs(h.z - (this.positionZ + 120)) < 85 && Math.abs(h.offset - this.playerX) < 0.36) {
          h.collected = true;
          this.collectedHearts++;
          this.nosCharge = Math.min(100, this.nosCharge + 35);
          this.onHeartCollectSound?.(this.collectedHearts);
          this.spawnBurst(this.width * 0.5, this.height * 0.72, '#ff4d8d', 14);
          const note = LOVE_NOTES[h.noteIdx] || LOVE_NOTES[0];
          this.onLoveNote?.(note);
        }
      }

      const speedKmhNow = (this.speed / 980) * 305;
      if (
        this.currentStage.missionType === 'speed_nos' &&
        speedKmhNow >= (this.currentStage.targetSpeedKmh || 160)
      ) {
        this.speedTargetAchieved = true;
      }

      if (!this.freeRoamMode && this.currentStage.missionType === 'timed_run' && this.timerRemaining !== null) {
        this.timerRemaining = Math.max(0, this.timerRemaining - cDt);
        if (this.timerRemaining <= 0) {
          this.onTimerExpired?.(this.currentStage.title);
          this.loadStage(this.currentStage.id, false);
        }
      }

      if (this.drifting && this.quality !== 'low') {
        this.particles.push({
          x: this.width * 0.5 + (Math.random() - 0.5) * 65,
          y: this.height * 0.87,
          vx: (Math.random() - 0.5) * 40,
          vy: -25 - Math.random() * 25,
          life: 0.45,
          maxLife: 0.45,
          size: 8 + Math.random() * 8,
          color: '#d8cce8',
          isHeart: false,
        });
      }
      if (this.nosActive) {
        this.particles.push({
          x: this.width * 0.5 + (Math.random() > 0.5 ? -24 : 24),
          y: this.height * 0.88,
          vx: (Math.random() - 0.5) * 28,
          vy: 50 + Math.random() * 45,
          life: 0.25,
          maxLife: 0.25,
          size: 6 + Math.random() * 5,
          color: '#4cc9f0',
          isHeart: false,
        });
      }

      if (this.positionZ >= this.trackLength - this.segLen * 4) {
        if (this.freeRoamMode) {
          const nextId = (this.currentStage.id % 15) + 1;
          this.loadStage(nextId, true);
        } else {
          this.evaluateStageCompletion();
        }
      }
    }

    this.updateWeather(cDt, this.currentStage.weather);
    this.updateParticles(cDt);

    const speedKmh = (this.speed / 980) * 305;
    let gear = 1;
    if (speedKmh > 215) gear = 6;
    else if (speedKmh > 170) gear = 5;
    else if (speedKmh > 125) gear = 4;
    else if (speedKmh > 80) gear = 3;
    else if (speedKmh > 38) gear = 2;

    const bounds = [0, 0, 42, 84, 130, 175, 220, 310];
    const rpmNormalized = Math.max(
      0.16,
      Math.min(0.98, 0.25 + ((speedKmh - bounds[gear]) / Math.max(15, bounds[gear + 1] - bounds[gear])) * 0.72)
    );

    const metersDone = Math.round((this.positionZ / Math.max(1, this.trackLength)) * this.currentStage.lengthMeters);
    const ratio = Math.min(1, this.positionZ / Math.max(1, this.trackLength - this.segLen * 4));

    let progressText = `${metersDone} / ${this.currentStage.lengthMeters} م`;
    if (this.freeRoamMode) {
      progressText = `قيادة حرة • ${this.currentStage.zoneName}`;
    } else if (this.currentStage.missionType === 'collect_hearts') {
      progressText = `القلوب: ${this.collectedHearts} / ${this.currentStage.targetHearts || 5} • ${metersDone} م`;
    } else if (this.currentStage.missionType === 'speed_nos') {
      progressText = this.speedTargetAchieved
        ? 'تم كسر السرعة المطلوبة ✅ واصلي للنهاية'
        : `الهدف: ${this.currentStage.targetSpeedKmh} كم/س ⚡`;
    } else if (this.currentStage.missionType === 'timed_run' && this.timerRemaining !== null) {
      progressText = `⏱️ ${Math.ceil(this.timerRemaining)} ث • ${metersDone} / ${this.currentStage.lengthMeters} م`;
    }

    return {
      telemetry: {
        speedKmh,
        rpmNormalized,
        gear,
        nosCharge: this.nosCharge,
        nosActive: this.nosActive,
        drifting: this.drifting,
        distanceToCoast: this.currentStage.hasOceanRight || this.currentStage.hasOceanBoth ? 10 : 250,
        distanceMeters: metersDone,
        stageLengthMeters: this.currentStage.lengthMeters,
      },
      hud: {
        stage: this.currentStage,
        objectiveTitle: this.currentStage.objectiveText,
        progressText,
        progressRatio: ratio,
        timerRemainingSec: this.timerRemaining,
      },
      deltaKm: (this.speed * cDt) / 10000,
    };
  }

  private evaluateStageCompletion(): void {
    const st = this.currentStage;
    if (st.missionType === 'finale') {
      if (!this.finaleTriggered) {
        this.startFinaleAutopilot();
        this.onEnterFinale?.();
      }
      return;
    }

    if (st.missionType === 'collect_hearts' && this.collectedHearts < (st.targetHearts || 5)) {
      this.positionZ = 0;
      const missing = (st.targetHearts || 5) - this.collectedHearts;
      this.onGhazalBillboard?.(`تبقى ${missing} قلوب مضيئة — اجمعيها في هذا الشارع ❤️`);
      return;
    }

    if (st.missionType === 'speed_nos' && !this.speedTargetAchieved) {
      this.positionZ = 0;
      this.onGhazalBillboard?.(`اضغطي نيترو ⚡ لتجاوز ${st.targetSpeedKmh} كم/س ❤️`);
      return;
    }

    const nextId = st.id < 15 ? st.id + 1 : null;
    this.onStageComplete?.(st.id, nextId);
    if (nextId) {
      this.loadStage(nextId, false);
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 60 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        life: 0.9 + Math.random() * 0.5,
        maxLife: 1.2,
        size: 10 + Math.random() * 8,
        color,
        isHeart: true,
      });
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.isHeart) p.vy += 95 * dt;
    }
  }

  private updateWeather(dt: number, weather: WeatherEffect): void {
    if (weather === 'none') return;
    for (const item of this.weatherItems) {
      if (weather === 'rain') {
        item.y += 1.45 * dt;
        item.x -= 0.18 * dt;
      } else if (weather === 'lanterns_sky') {
        item.y -= 0.08 * dt;
        item.x += Math.sin(item.phase + item.y * 5) * 0.02 * dt;
      } else if (weather === 'clouds_mist') {
        item.x += 0.04 * dt;
      } else {
        item.y += item.vy * dt;
        item.x += (item.vx + Math.sin(item.phase + item.y * 6) * 0.03) * dt;
      }
      if (item.y > 1.05) {
        item.y = -0.05;
        item.x = Math.random();
      } else if (item.y < -0.05) {
        item.y = 0.6;
        item.x = Math.random();
      }
      if (item.x > 1.1) item.x = -0.1;
      if (item.x < -0.1) item.x = 1.1;
    }
  }

  public renderShowcase(time: number, isGarage: boolean): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
    sky.addColorStop(0, '#050212');
    sky.addColorStop(1, '#310a45');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    this.drawStarsAndMoon(time, h * 0.54, 0, false, 'city');
    this.drawSkyline(h * 0.54, time * 12, '#ff2e88', 'city', time);

    const floor = ctx.createLinearGradient(0, h * 0.54, 0, h);
    floor.addColorStop(0, '#190a2b');
    floor.addColorStop(0.5, '#120a1f');
    floor.addColorStop(1, '#080410');
    ctx.fillStyle = floor;
    ctx.fillRect(0, h * 0.54, w, h * 0.46);

    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,46,136,0.12)' : 'rgba(157,78,221,0.12)';
      const rx = w * (0.2 + i * 0.12) + Math.sin(time + i) * 12;
      ctx.fillRect(rx, h * 0.58 + i * 18, w * 0.14, 6);
    }

    const carX = isGarage ? w * 0.5 : w * (w < 680 ? 0.5 : 0.36);
    const carY = isGarage ? h * 0.6 : h * 0.77;
    const scale = isGarage ? Math.min(w, h) / 360 : Math.min(w, h) / 470;
    const sway = isGarage ? Math.sin(this.showcaseAngle) * 0.12 : Math.sin(time * 0.8) * 0.06;

    this.drawHeroSupercar(carX, carY, Math.max(0.8, Math.min(1.65, scale)), sway, false, false, time, true);
  }

  public renderDrive(time: number): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const st = this.currentStage;

    const horizonY = Math.round(h * (this.cameraMode === 'cockpit' ? 0.45 : 0.48));
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0, st.skyTop);
    skyGrad.addColorStop(1, st.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, horizonY + 4);

    const baseIdx = Math.floor(this.positionZ / this.segLen) % this.segments.length;
    const segCurve = this.segments[baseIdx]?.curve || 0;
    this.drawStarsAndMoon(time, horizonY, -this.playerX * 30 - segCurve * 18, Boolean(st.hasSunsetGlow), st.theme);

    this.drawSkyline(horizonY, this.positionZ * 0.05 + this.playerX * 70, st.accentColor, st.theme, time);

    // Base Ground or Ocean
    if (st.hasOceanBoth) {
      const seaGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      seaGrad.addColorStop(0, '#07224d');
      seaGrad.addColorStop(1, '#030d24');
      ctx.fillStyle = seaGrad;
      ctx.fillRect(0, horizonY, w, h - horizonY);
      this.drawWaterRipples(horizonY, 0, w, time, st.hasSunsetGlow ? '#ffd166' : '#e0aaff');
    } else {
      ctx.fillStyle = st.shoulderColorB;
      ctx.fillRect(0, horizonY, w, h - horizonY);
      if (st.hasOceanRight) {
        const seaGrad = ctx.createLinearGradient(w * 0.5, horizonY, w, h);
        seaGrad.addColorStop(0, st.hasSunsetGlow ? '#4a1b3d' : '#082954');
        seaGrad.addColorStop(1, '#040e24');
        ctx.fillStyle = seaGrad;
        ctx.fillRect(w * 0.5, horizonY, w * 0.5, h - horizonY);
        this.drawWaterRipples(horizonY, w * 0.5, w * 0.5, time, st.hasSunsetGlow ? '#ffbe0b' : '#ffe0f0');
      }
    }

    // Tunnel Enclosed Background Overlay
    if (st.theme === 'tunnel') {
      ctx.fillStyle = 'rgba(18, 0, 10, 0.72)';
      ctx.fillRect(0, 0, w, horizonY);
    }

    const drawCount = this.quality === 'low' ? 62 : 84;
    const baseSeg = this.segments[baseIdx];
    const basePercent = (this.positionZ % this.segLen) / this.segLen;
    const camHeight = this.cameraMode === 'cockpit' ? 350 : 540;
    const camZ = this.positionZ - 180;
    const playerY = baseSeg.p1.worldY + (baseSeg.p2.worldY - baseSeg.p1.worldY) * basePercent;

    let x = 0;
    let dx = -(baseSeg.curve * basePercent);
    let maxY = h;

    const visibleSegments: Array<{ seg: RoadSegment; clipY: number }> = [];

    for (let n = 0; n < drawCount; n++) {
      const idx = baseIdx + n;
      if (idx >= this.segments.length) break;
      const seg = this.segments[idx];

      this.projectPoint(seg.p1, this.playerX * this.roadWidth - x, playerY + camHeight, camZ, horizonY);
      this.projectPoint(seg.p2, this.playerX * this.roadWidth - x - dx, playerY + camHeight, camZ, horizonY);

      x += dx;
      dx += seg.curve;

      if (seg.p1.sy <= seg.p2.sy || seg.p2.sy >= maxY) continue;

      this.drawRoadSegment(seg, st);
      visibleSegments.push({ seg, clipY: maxY });
      maxY = seg.p2.sy;
    }

    for (let i = visibleSegments.length - 1; i >= 0; i--) {
      const { seg } = visibleSegments[i];
      const scale = seg.p1.sw / this.roadWidth;

      if (seg.overheadType !== 'none') {
        this.drawOverheadStructure(seg.overheadType, seg.p1.sx, seg.p1.sy, seg.p1.sw, st.accentColor, time + seg.index * 0.4);
      }

      for (const sp of seg.sprites) {
        const sx = seg.p1.sx + sp.offset * seg.p1.sw;
        this.drawRoadsideSprite(sp, sx, seg.p1.sy, scale, time);
      }

      const segZ0 = seg.p1.worldZ;
      const segZ1 = seg.p2.worldZ;
      for (const hItem of this.hearts) {
        if (!hItem.collected && hItem.z >= segZ0 && hItem.z < segZ1) {
          const hx = seg.p1.sx + hItem.offset * seg.p1.sw;
          const hy = seg.p1.sy - Math.sin(time * 4 + hItem.z) * 14 * scale;
          this.drawHeart2D(hx, hy - 42 * scale, Math.max(0.08, scale * 1.15), '#ff2e88');
        }
      }

      for (const tc of this.traffic) {
        if (tc.z >= segZ0 && tc.z < segZ1) {
          const tx = seg.p1.sx + tc.offset * seg.p1.sw;
          this.drawTrafficCar(tx, seg.p1.sy, Math.max(0.08, scale * 0.95), tc.color);
        }
      }
    }

    this.renderWeatherOverlay(st.weather, time);

    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      if (p.isHeart) {
        this.drawHeart2D(p.x, p.y, p.size / 28, p.color);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    if (this.cameraMode === 'cockpit') {
      this.drawCockpitOverlay(time);
    } else {
      const carScale = Math.max(0.85, Math.min(1.4, w / 460));
      this.drawHeroSupercar(w * 0.5, h * 0.87, carScale, this.steerVisual * 0.14, this.nosActive, this.speed > 100 && this.drifting, time, false);
    }
  }

  private drawWaterRipples(horizonY: number, startX: number, spanW: number, time: number, color: string): void {
    const ctx = this.ctx;
    const h = this.height;
    const center = startX + spanW * 0.5;
    for (let m = 0; m < 10; m++) {
      const my = horizonY + 8 + m * ((h - horizonY) / 11);
      const mw = 24 + m * 8 + Math.sin(time * 2.5 + m) * 7;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.28 - m * 0.022;
      ctx.fillRect(center - mw * 0.5, my, mw, 3);
    }
    ctx.globalAlpha = 1;
  }

  private projectPoint(
    p: { worldX: number; worldY: number; worldZ: number; sx: number; sy: number; sw: number },
    camX: number,
    camY: number,
    camZ: number,
    horizonY: number
  ): void {
    const dz = Math.max(4, p.worldZ - camZ);
    const scale = this.cameraDepth / dz;
    p.sx = this.width * 0.5 + scale * (p.worldX - camX) * this.width * 0.5;
    p.sy = horizonY - scale * (p.worldY - camY) * this.height * 0.5;
    p.sw = scale * this.roadWidth * this.width * 0.5;
  }

  private drawRoadSegment(seg: RoadSegment, st: StageDefinition): void {
    const ctx = this.ctx;
    const x1 = seg.p1.sx;
    const y1 = seg.p1.sy;
    const w1 = seg.p1.sw;
    const x2 = seg.p2.sx;
    const y2 = seg.p2.sy;
    const w2 = seg.p2.sw;

    // Distinct shoulder ground vs ocean bridges!
    if (!st.hasOceanBoth && !st.hasOceanRight) {
      ctx.fillStyle = seg.dark ? st.shoulderColorA : st.shoulderColorB;
      ctx.fillRect(0, y2, this.width, y1 - y2 + 1);
    } else if (st.hasOceanRight) {
      // Left sandy/park shoulder, Right ocean waves
      ctx.fillStyle = seg.dark ? st.shoulderColorA : st.shoulderColorB;
      ctx.fillRect(0, y2, x1, y1 - y2 + 1);
    }

    // Bridge side guardrail & glowing curbs
    const rumble1 = w1 * 1.12;
    const rumble2 = w2 * 1.12;
    ctx.fillStyle = seg.dark ? st.accentColor : '#2c1245';
    this.fillQuad(x1 - rumble1, y1, x1 + rumble1, y1, x2 + rumble2, y2, x2 - rumble2, y2);

    ctx.fillStyle = seg.dark ? st.roadColorA : st.roadColorB;
    this.fillQuad(x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2);

    // Rain/Neon mirror road gleam
    ctx.fillStyle =
      st.theme === 'rain_city'
        ? 'rgba(0, 245, 212, 0.11)'
        : st.hasSunsetGlow
        ? 'rgba(255, 190, 11, 0.09)'
        : 'rgba(255, 46, 136, 0.08)';
    this.fillQuad(x1 - w1 * 0.45, y1, x1 + w1 * 0.45, y1, x2 + w2 * 0.45, y2, x2 - w2 * 0.45, y2);

    if (seg.dark) {
      ctx.fillStyle = st.laneStripeColor || 'rgba(255, 225, 245, 0.6)';
      for (const lx of [-0.34, 0.34]) {
        const lw1 = w1 * 0.025;
        const lw2 = w2 * 0.025;
        this.fillQuad(
          x1 + w1 * lx - lw1, y1, x1 + w1 * lx + lw1, y1,
          x2 + w2 * lx + lw2, y2, x2 + w2 * lx - lw2, y2
        );
      }
    }
  }

  private fillQuad(
    x1: number, y1: number, x2: number, y2: number,
    x3: number, y3: number, x4: number, y4: number
  ): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.lineTo(x4, y4);
    ctx.closePath();
    ctx.fill();
  }

  private drawStarsAndMoon(
    time: number,
    horizonY: number,
    parallaxX: number,
    hasSunset: boolean,
    theme: ZoneTheme
  ): void {
    const ctx = this.ctx;
    const w = this.width;
    if (theme === 'tunnel') return;

    for (const s of this.stars) {
      const tw = 0.5 + 0.5 * Math.sin(time * 2.4 + s.phase);
      ctx.fillStyle = `rgba(255, 235, 248, ${tw * (hasSunset ? 0.35 : 0.9)})`;
      const sx = ((s.x * w + parallaxX * 0.15) % w + w) % w;
      ctx.beginPath();
      ctx.arc(sx, s.y * this.height, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Aurora Borealis Ribbons in Stage 11 (Above Clouds)
    if (theme === 'clouds') {
      const aur = ctx.createLinearGradient(0, horizonY * 0.15, w, horizonY * 0.65);
      aur.addColorStop(0, 'rgba(0, 245, 212, 0.05)');
      aur.addColorStop(0.5, 'rgba(100, 223, 223, 0.28)');
      aur.addColorStop(1, 'rgba(157, 78, 221, 0.22)');
      ctx.fillStyle = aur;
      ctx.beginPath();
      ctx.moveTo(0, horizonY * 0.35);
      ctx.bezierCurveTo(w * 0.3, horizonY * 0.1 + Math.sin(time) * 16, w * 0.7, horizonY * 0.5, w, horizonY * 0.2);
      ctx.lineTo(w, horizonY * 0.55);
      ctx.lineTo(0, horizonY * 0.55);
      ctx.closePath();
      ctx.fill();
    }

    if (hasSunset) {
      const sunX = w * 0.68 + parallaxX * 0.25;
      const sunY = horizonY - 12;
      const halo = ctx.createRadialGradient(sunX, sunY, 14, sunX, sunY, 130);
      halo.addColorStop(0, 'rgba(255, 214, 102, 0.98)');
      halo.addColorStop(0.45, 'rgba(255, 92, 66, 0.5)');
      halo.addColorStop(1, 'rgba(255, 77, 109, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 130, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const moonX = w * 0.76 + parallaxX * 0.2;
      const moonY = horizonY * 0.38;
      const halo = ctx.createRadialGradient(moonX, moonY, 12, moonX, moonY, 85);
      halo.addColorStop(0, 'rgba(255, 240, 250, 0.95)');
      halo.addColorStop(0.35, 'rgba(224, 170, 255, 0.32)');
      halo.addColorStop(1, 'rgba(224, 170, 255, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 85, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff5fc';
      ctx.beginPath();
      ctx.arc(moonX, moonY, 24, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawSkyline(horizonY: number, scrollX: number, accent: string, theme: ZoneTheme, time: number): void {
    const ctx = this.ctx;
    const w = this.width;

    if (theme === 'tunnel' || theme === 'bridge' || theme === 'coast') return;

    if (theme === 'clouds') {
      // Fluffy bright cloud horizon
      ctx.fillStyle = 'rgba(216, 243, 255, 0.25)';
      for (let x = -40; x < w + 80; x += 75) {
        const cy = horizonY - 8 + Math.sin(x * 0.03 + time) * 6;
        ctx.beginPath();
        ctx.arc(x, cy, 42, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (theme === 'mountain' || theme === 'sunset' || theme === 'rose_valley') {
      ctx.fillStyle = theme === 'sunset' ? '#4a122e' : '#130c24';
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      for (let x = 0; x <= w + 60; x += 50) {
        const peak = 26 + Math.abs(Math.sin((x + scrollX * 0.25) * 0.018)) * 75;
        ctx.lineTo(x, horizonY - peak);
      }
      ctx.lineTo(w, horizonY);
      ctx.closePath();
      ctx.fill();
      return;
    }

    if (theme === 'park') {
      // Soft rolling green hill canopy
      ctx.fillStyle = '#092e23';
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      for (let x = 0; x <= w + 50; x += 40) {
        ctx.lineTo(x, horizonY - 18 - Math.sin((x + scrollX * 0.2) * 0.02) * 14);
      }
      ctx.lineTo(w, horizonY);
      ctx.closePath();
      ctx.fill();
      return;
    }

    if (theme === 'lanterns') {
      // Pagoda festival roofs
      const step = 90;
      const offset = ((scrollX * 0.25) % step + step) % step;
      for (let x = -step; x < w + step; x += step) {
        ctx.fillStyle = '#290a0d';
        ctx.beginPath();
        ctx.moveTo(x - offset, horizonY);
        ctx.lineTo(x - offset + 45, horizonY - 52);
        ctx.lineTo(x - offset + 90, horizonY);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }

    // Modern Neon City / Cafés / Paradise skyline
    const step = 44;
    const offset = ((scrollX * 0.3) % step + step) % step;
    for (let x = -step; x < w + step; x += step) {
      const idx = Math.floor((x + scrollX * 0.3) / step);
      const bh = 32 + ((Math.abs(idx * 37) % 7) * 14);
      ctx.fillStyle = theme === 'rain_city' ? '#071a30' : '#0e0720';
      ctx.fillRect(x - offset, horizonY - bh, step - 4, bh);
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.6;
      ctx.fillRect(x - offset, horizonY - bh, step - 4, 2.5);
      ctx.globalAlpha = 1;
    }
  }

  private drawOverheadStructure(
    type: RoadSegment['overheadType'],
    sx: number,
    sy: number,
    sw: number,
    color: string,
    phase: number
  ): void {
    const ctx = this.ctx;
    const radius = sw * 1.18;

    if (type === 'tunnel') {
      // Enclosed dark tunnel wall arch + glowing neon inner ribs + heart apex!
      ctx.strokeStyle = '#240316';
      ctx.lineWidth = Math.max(8, sw * 0.24);
      ctx.beginPath();
      ctx.arc(sx, sy, radius * 1.06, Math.PI, 0);
      ctx.stroke();

      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.65 + 0.35 * Math.sin(phase);
      ctx.lineWidth = Math.max(2, sw * 0.045);
      ctx.beginPath();
      ctx.arc(sx, sy, radius * 0.96, Math.PI, 0);
      ctx.stroke();
      ctx.globalAlpha = 1;

      this.drawHeart2D(sx, sy - radius * 0.88, Math.max(0.08, (sw / this.roadWidth) * 0.9), '#ff2e88');
      return;
    }

    if (type === 'cafe_lights') {
      // Warm golden café string lights draped across the street!
      const h = sw * 0.72;
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.5)';
      ctx.lineWidth = Math.max(1, sw * 0.012);
      ctx.beginPath();
      ctx.moveTo(sx - sw * 1.45, sy - h);
      ctx.quadraticCurveTo(sx, sy - h * 0.68, sx + sw * 1.45, sy - h);
      ctx.stroke();
      for (let b = -3; b <= 3; b++) {
        const bx = sx + b * sw * 0.38;
        const by = sy - h * (0.72 + (Math.abs(b) / 3) * 0.22);
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(bx, by, Math.max(1.5, sw * 0.025), 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (type === 'festival_banner') {
      const h = sw * 0.82;
      ctx.strokeStyle = '#ffb703';
      ctx.lineWidth = Math.max(1.5, sw * 0.015);
      ctx.beginPath();
      ctx.moveTo(sx - sw * 1.4, sy - h);
      ctx.lineTo(sx + sw * 1.4, sy - h);
      ctx.stroke();
      for (let b = -2; b <= 2; b++) {
        ctx.fillStyle = b % 2 === 0 ? '#ff4d8d' : '#ffd166';
        ctx.beginPath();
        ctx.arc(sx + b * sw * 0.45, sy - h + sw * 0.06, Math.max(2, sw * 0.045), 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    // Rose Arch & Paradise Royal Arch
    ctx.strokeStyle = type === 'paradise_arch' ? '#ffd166' : '#ff4d8d';
    ctx.lineWidth = Math.max(2.5, sw * 0.055);
    ctx.beginPath();
    ctx.arc(sx, sy, radius, Math.PI, 0);
    ctx.stroke();
    this.drawHeart2D(sx, sy - radius * 0.95, Math.max(0.1, (sw / this.roadWidth) * 1.15), '#ff2e88');
  }

  private drawRoadsideSprite(
    sp: SegmentSprite,
    sx: number,
    sy: number,
    scale: number,
    time: number
  ): void {
    if (scale < 0.015) return;
    const ctx = this.ctx;
    const s = scale * sp.scale;

    switch (sp.type) {
      case 'building': {
        const bw = 280 * s;
        const bh = 680 * s;
        ctx.fillStyle = sp.color;
        ctx.fillRect(sx - bw * 0.5, sy - bh, bw, bh);
        ctx.fillStyle = '#ff2e88';
        ctx.fillRect(sx - bw * 0.5, sy - bh, bw, Math.max(2, 10 * s));
        if (bw > 18) {
          ctx.fillStyle = 'rgba(255, 224, 242, 0.55)';
          for (let r = 0; r < 6; r++) {
            for (let c = 0; c < 3; c++) {
              if ((r + c + sp.phase) % 2 === 0) {
                ctx.fillRect(sx - bw * 0.36 + c * (bw * 0.28), sy - bh * 0.88 + r * (bh * 0.12), bw * 0.15, bh * 0.06);
              }
            }
          }
        }
        break;
      }

      case 'lamp': {
        const lh = 260 * s;
        ctx.fillStyle = '#31234d';
        ctx.fillRect(sx - 5 * s, sy - lh, Math.max(1.5, 10 * s), lh);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sx, sy - lh, Math.max(2, 16 * s), 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'palm': {
        const th = 310 * s;
        ctx.fillStyle = '#3b242a';
        ctx.fillRect(sx - 8 * s, sy - th, Math.max(2, 16 * s), th);
        ctx.fillStyle = sp.color;
        for (let a = 0; a < 5; a++) {
          const ang = -Math.PI + (a / 4) * Math.PI;
          ctx.beginPath();
          ctx.ellipse(sx + Math.cos(ang) * 48 * s, sy - th + Math.sin(ang) * 20 * s, 58 * s, 14 * s, ang * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'cherry': {
        const th = 220 * s;
        ctx.fillStyle = '#2d1822';
        ctx.fillRect(sx - 9 * s, sy - th, Math.max(2, 18 * s), th);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sx, sy - th, 95 * s, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'pine': {
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.moveTo(sx - 85 * s, sy);
        ctx.lineTo(sx, sy - 300 * s);
        ctx.lineTo(sx + 85 * s, sy);
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'fountain': {
        ctx.fillStyle = '#3b2854';
        ctx.fillRect(sx - 75 * s, sy - 40 * s, 150 * s, 40 * s);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sx, sy - 70 * s + Math.sin(time * 5) * 10 * s, 32 * s, Math.PI, 0);
        ctx.fill();
        break;
      }

      case 'cafe': {
        const cw = 180 * s;
        const ch = 190 * s;
        ctx.fillStyle = '#2d1424';
        ctx.fillRect(sx - cw * 0.5, sy - ch, cw, ch);
        ctx.fillStyle = sp.color;
        ctx.fillRect(sx - cw * 0.55, sy - ch * 0.58, cw * 1.1, 24 * s);
        ctx.fillStyle = '#ffe5b4';
        ctx.fillRect(sx - cw * 0.35, sy - ch * 0.42, cw * 0.7, ch * 0.32);
        break;
      }

      case 'beach_umbrella': {
        const uh = 170 * s;
        ctx.fillStyle = '#e9ecef';
        ctx.fillRect(sx - 5 * s, sy - uh, Math.max(2, 10 * s), uh);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sx, sy - uh + 20 * s, 72 * s, Math.PI, 0);
        ctx.fill();
        break;
      }

      case 'lantern_post': {
        const py = sy - 230 * s + Math.sin(time * 2.5 + sp.phase) * 20 * s;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.ellipse(sx, py, 26 * s, 36 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff3b0';
        ctx.beginPath();
        ctx.arc(sx, py, 10 * s, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'rock': {
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.moveTo(sx - 150 * s, sy);
        ctx.lineTo(sx - 20 * s, sy - 340 * s);
        ctx.lineTo(sx + 150 * s, sy);
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'cloud_bank': {
        ctx.fillStyle = sp.color;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.arc(sx - 45 * s, sy - 28 * s, 58 * s, 0, Math.PI * 2);
        ctx.arc(sx + 25 * s, sy - 42 * s, 72 * s, 0, Math.PI * 2);
        ctx.arc(sx + 80 * s, sy - 24 * s, 50 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }

      case 'rose_bush': {
        ctx.fillStyle = '#0e3622';
        ctx.beginPath();
        ctx.arc(sx, sy - 45 * s, 68 * s, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sx - 25 * s, sy - 65 * s, 14 * s, 0, Math.PI * 2);
        ctx.arc(sx + 20 * s, sy - 75 * s, 16 * s, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'marble_pillar': {
        const ph = 240 * s;
        ctx.fillStyle = '#e5d4f5';
        ctx.fillRect(sx - 18 * s, sy - ph, 36 * s, ph);
        this.drawHeart2D(sx, sy - ph - 24 * s, Math.max(0.08, 0.7 * s), sp.color);
        break;
      }

      case 'bridge_tower': {
        const bh = 620 * s;
        ctx.fillStyle = '#23173d';
        ctx.fillRect(sx - 18 * s, sy - bh, 36 * s, bh);
        ctx.fillStyle = sp.color;
        ctx.fillRect(sx - 20 * s, sy - bh, 40 * s, 26 * s);
        break;
      }

      case 'boat': {
        const by = sy + Math.sin(time * 2 + sp.phase) * 6 * s;
        ctx.fillStyle = '#e9ecef';
        ctx.beginPath();
        ctx.moveTo(sx - 70 * s, by);
        ctx.lineTo(sx + 70 * s, by);
        ctx.lineTo(sx + 50 * s, by + 24 * s);
        ctx.lineTo(sx - 50 * s, by + 24 * s);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = sp.color;
        ctx.fillRect(sx - 28 * s, by - 22 * s, 56 * s, 22 * s);
        break;
      }

      case 'person': {
        const bob = Math.abs(Math.sin(time * 4 + sp.phase)) * 10 * s;
        const ph = 78 * s;
        const pw = 24 * s;
        ctx.fillStyle = sp.color;
        ctx.fillRect(sx - pw * 0.5, sy - ph - bob, pw, ph * 0.72);
        ctx.fillStyle = '#ffd6c2';
        ctx.beginPath();
        ctx.arc(sx, sy - ph * 1.05 - bob, Math.max(2, 13 * s), 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'billboard': {
        const bw = 420 * s;
        const bh = 165 * s;
        const poleH = 210 * s;
        if (bw < 28) return;

        ctx.fillStyle = '#1e1233';
        ctx.fillRect(sx - 8 * s, sy - poleH, Math.max(2, 16 * s), poleH);

        const bx = sx - bw * 0.5;
        const by = sy - poleH - bh;
        ctx.fillStyle = '#180529';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = sp.color;
        ctx.lineWidth = Math.max(1.5, 6 * s);
        ctx.strokeRect(bx, by, bw, bh);

        if (bw > 85 && sp.text) {
          ctx.fillStyle = '#ff85b3';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `800 ${Math.max(9, Math.round(22 * s))}px Cairo, sans-serif`;
          ctx.fillText('SHADIA ❤️ شادية', sx, by + bh * 0.24);

          ctx.fillStyle = '#ffffff';
          ctx.font = `700 ${Math.max(8, Math.round(21 * s))}px Cairo, sans-serif`;
          const words = sp.text.split(' ');
          const mid = Math.ceil(words.length / 2);
          ctx.fillText(words.slice(0, mid).join(' '), sx, by + bh * 0.55);
          if (words.length > mid) {
            ctx.fillText(words.slice(mid).join(' '), sx, by + bh * 0.79);
          }
        }
        break;
      }
    }
  }

  private renderWeatherOverlay(weather: WeatherEffect, time: number): void {
    if (weather === 'none') return;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    if (weather === 'rain') {
      ctx.strokeStyle = 'rgba(144, 224, 239, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (const item of this.weatherItems) {
        const x = item.x * w;
        const y = item.y * h;
        ctx.moveTo(x, y);
        ctx.lineTo(x - 6, y + 22);
      }
      ctx.stroke();
      return;
    }

    if (weather === 'petals') {
      for (const item of this.weatherItems) {
        ctx.fillStyle = item.phase % 2 > 1 ? '#ff4d8d' : '#ffb3d1';
        ctx.beginPath();
        ctx.ellipse(item.x * w, item.y * h, item.size * 0.8, item.size * 0.45, time + item.phase, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (weather === 'lanterns_sky') {
      for (let i = 0; i < 18; i++) {
        const item = this.weatherItems[i];
        const x = item.x * w;
        const y = item.y * h * 0.55;
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.ellipse(x, y, item.size * 1.1, item.size * 1.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (weather === 'clouds_mist') {
      ctx.fillStyle = 'rgba(224, 251, 252, 0.14)';
      for (let i = 0; i < 12; i++) {
        const item = this.weatherItems[i];
        ctx.beginPath();
        ctx.arc(item.x * w, h * 0.5 + item.y * h * 0.25, 36 + item.size * 5, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (weather === 'fireworks' && Math.random() < 0.04) {
      this.spawnBurst(w * (0.2 + Math.random() * 0.6), h * (0.15 + Math.random() * 0.25), '#ffd166', 10);
      return;
    }

    // Fireflies
    for (let i = 0; i < 20; i++) {
      const item = this.weatherItems[i];
      ctx.fillStyle = 'rgba(255, 190, 225, 0.72)';
      ctx.beginPath();
      ctx.arc(item.x * w, item.y * h * 0.8, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawHeart2D(cx: number, cy: number, scale: number, color: string): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 16);
    ctx.bezierCurveTo(-24, 0, -24, -18, -11, -18);
    ctx.bezierCurveTo(-4, -18, 0, -11, 0, -8);
    ctx.bezierCurveTo(0, -11, 4, -18, 11, -18);
    ctx.bezierCurveTo(24, -18, 24, 0, 0, 16);
    ctx.fill();
    ctx.restore();
  }

  private drawTrafficCar(cx: number, cy: number, scale: number, color: string): void {
    const ctx = this.ctx;
    const w = 175 * scale;
    const h = 88 * scale;
    if (w < 8) return;

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(cx - w * 0.55, cy - 6 * scale, w * 1.1, 14 * scale);

    ctx.fillStyle = color;
    ctx.fillRect(cx - w * 0.5, cy - h, w, h * 0.7);
    ctx.fillStyle = '#121526';
    ctx.fillRect(cx - w * 0.36, cy - h * 1.25, w * 0.72, h * 0.42);

    ctx.fillStyle = '#ff1e42';
    ctx.fillRect(cx - w * 0.44, cy - h * 0.72, w * 0.22, h * 0.14);
    ctx.fillRect(cx + w * 0.22, cy - h * 0.72, w * 0.22, h * 0.14);
  }

  private drawHeroSupercar(
    cx: number,
    cy: number,
    scale: number,
    leanRad: number,
    nos: boolean,
    braking: boolean,
    time: number,
    isShowcase: boolean
  ): void {
    const ctx = this.ctx;
    const paint = CAR_COLORS.find((c) => c.id === this.colorId) || CAR_COLORS[0];
    const ug = UNDERGLOW_PRESETS.find((u) => u.id === this.underglowId) || UNDERGLOW_PRESETS[0];

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.rotate(leanRad);

    if (ug.id !== 'off') {
      const glow = ctx.createRadialGradient(0, 6, 10, 0, 6, 130);
      glow.addColorStop(0, `${ug.hex}aa`);
      glow.addColorStop(0.55, `${ug.hex}44`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(0, 8, 128, 32, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 104, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f1015';
    ctx.fillRect(-98, -28, 30, 32);
    ctx.fillRect(68, -28, 30, 32);

    ctx.fillStyle = '#14151c';
    ctx.beginPath();
    ctx.moveTo(-88, 0);
    ctx.lineTo(88, 0);
    ctx.lineTo(76, -24);
    ctx.lineTo(-76, -24);
    ctx.closePath();
    ctx.fill();

    const bodyGrad = ctx.createLinearGradient(0, -76, 0, -10);
    bodyGrad.addColorStop(0, paint.highlightHex);
    bodyGrad.addColorStop(0.45, paint.hex);
    bodyGrad.addColorStop(1, paint.shadeHex);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(-94, -14);
    ctx.lineTo(-82, -52);
    ctx.lineTo(-42, -58);
    ctx.lineTo(42, -58);
    ctx.lineTo(82, -52);
    ctx.lineTo(94, -14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0e1120';
    ctx.beginPath();
    ctx.moveTo(-62, -54);
    ctx.lineTo(-40, -82);
    ctx.lineTo(40, -82);
    ctx.lineTo(62, -54);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = paint.hex;
    ctx.fillRect(-38, -84, 76, 7);

    ctx.fillStyle = '#16171f';
    ctx.fillRect(-46, -74, 8, 20);
    ctx.fillRect(38, -74, 8, 20);
    ctx.fillRect(-92, -80, 184, 10);

    ctx.fillStyle = braking ? '#ff5470' : '#ff1440';
    ctx.fillRect(-84, -44, 168, 8);
    ctx.fillStyle = '#fff0f5';
    ctx.fillRect(-78, -42, 42, 3);
    ctx.fillRect(36, -42, 42, 3);

    for (const ex of [-44, 44]) {
      ctx.fillStyle = '#adb5bd';
      ctx.beginPath();
      ctx.arc(ex, -10, 7, 0, Math.PI * 2);
      ctx.fill();

      if (nos) {
        const fLen = 28 + Math.sin(time * 50) * 10;
        const fGrad = ctx.createRadialGradient(ex, -8, 2, ex, 12, fLen);
        fGrad.addColorStop(0, '#ffffff');
        fGrad.addColorStop(0.35, '#4cc9f0');
        fGrad.addColorStop(1, 'rgba(255,46,136,0)');
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.arc(ex, 8, fLen * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = '#1a0624';
    ctx.fillRect(-44, -29, 88, 19);
    ctx.strokeStyle = '#ff2e88';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-44, -29, 88, 19);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 12px Outfit, sans-serif';
    ctx.fillText(DEDICATION.badgeText, 0, -19);

    if (isShowcase) {
      ctx.fillStyle = 'rgba(255,214,232,0.85)';
      ctx.font = '700 10px Cairo, sans-serif';
      ctx.fillText('QAES ♥ SHADIA • 25/7/2026', 0, 26);
    }

    ctx.restore();
  }

  private drawCockpitOverlay(_time: number): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const paint = CAR_COLORS.find((c) => c.id === this.colorId) || CAR_COLORS[0];

    ctx.fillStyle = paint.hex;
    ctx.beginPath();
    ctx.moveTo(w * 0.25, h * 0.78);
    ctx.lineTo(w * 0.36, h * 0.68);
    ctx.lineTo(w * 0.64, h * 0.68);
    ctx.lineTo(w * 0.75, h * 0.78);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0e0a1a';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * 0.08, 0);
    ctx.lineTo(w * 0.03, h * 0.76);
    ctx.lineTo(0, h * 0.76);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w, 0);
    ctx.lineTo(w * 0.92, 0);
    ctx.lineTo(w * 0.97, h * 0.76);
    ctx.lineTo(w, h * 0.76);
    ctx.closePath();
    ctx.fill();

    const dashGrad = ctx.createLinearGradient(0, h * 0.73, 0, h);
    dashGrad.addColorStop(0, '#181326');
    dashGrad.addColorStop(1, '#090612');
    ctx.fillStyle = dashGrad;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.78);
    ctx.quadraticCurveTo(w * 0.5, h * 0.69, w, h * 0.78);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#ff2e88';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.79);
    ctx.quadraticCurveTo(w * 0.5, h * 0.7, w, h * 0.79);
    ctx.stroke();

    ctx.fillStyle = '#1d0a2e';
    ctx.fillRect(w * 0.5 - 78, h * 0.76, 156, 30);
    ctx.strokeStyle = '#ff4d8d';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(w * 0.5 - 78, h * 0.76, 156, 30);
    ctx.fillStyle = '#ffe0ef';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 13px Cairo, Outfit, sans-serif';
    ctx.fillText('SHADIA ❤️ شادية', w * 0.5, h * 0.76 + 15);

    const wheelX = w * 0.5;
    const wheelY = h * 0.92;
    const r = Math.min(w, h) * 0.14;
    ctx.save();
    ctx.translate(wheelX, wheelY);
    ctx.rotate(this.steerVisual * 0.95);
    ctx.strokeStyle = '#1b1a24';
    ctx.lineWidth = Math.max(10, r * 0.18);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ff2e88';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.95, -Math.PI * 0.65, -Math.PI * 0.35);
    ctx.stroke();
    ctx.fillStyle = '#151320';
    ctx.fillRect(-r * 0.9, -6, r * 1.8, 12);
    ctx.fillRect(-8, 0, 16, r * 0.9);
    ctx.restore();
  }
}
