export type QualityLevel = 'low' | 'medium' | 'high';
export type ControlMode = 'touch' | 'tilt' | 'auto';
export type CameraMode = 'chase' | 'cockpit';
export type GameScreen = 'loading' | 'title' | 'garage' | 'settings' | 'stages' | 'playing' | 'paused' | 'finale';

export type StageMissionType =
  | 'distance'
  | 'collect_hearts'
  | 'speed_nos'
  | 'timed_run'
  | 'finale';

export type ZoneTheme =
  | 'city'
  | 'rain_city'
  | 'tunnel'
  | 'park'
  | 'cafes'
  | 'bridge'
  | 'coast'
  | 'palms_dusk'
  | 'lanterns'
  | 'mountain'
  | 'clouds'
  | 'sunset'
  | 'rose_valley'
  | 'flower_bridge'
  | 'paradise';

export type WeatherEffect =
  | 'none'
  | 'rain'
  | 'petals'
  | 'fireflies'
  | 'lanterns_sky'
  | 'clouds_mist'
  | 'snow_stars'
  | 'fireworks';

export interface CarColorPreset {
  id: string;
  arabicName: string;
  hex: string;
  shadeHex: string;
  highlightHex: string;
}

export interface UnderglowPreset {
  id: string;
  arabicName: string;
  hex: string;
}

export interface LoveNote {
  id: number;
  title: string;
  messageAr: string;
  stageId: number;
  zoneName: string;
}

export interface StageDefinition {
  id: number; // 1..15
  title: string;
  zoneName: string;
  theme: ZoneTheme;
  missionType: StageMissionType;
  objectiveText: string;
  openingQuote?: string;
  lengthMeters: number;
  targetHearts?: number;
  timeLimitSec?: number;
  targetSpeedKmh?: number;
  trafficDensity: number; // 0 .. 1
  skyTop: string;
  skyBottom: string;
  roadColorA: string;
  roadColorB: string;
  shoulderColorA: string;
  shoulderColorB: string;
  accentColor: string;
  roadWidthFactor?: number;
  laneStripeColor?: string;
  weather: WeatherEffect;
  hasOceanRight?: boolean;
  hasOceanBoth?: boolean;
  hasTunnelArches?: boolean;
  hasSunsetGlow?: boolean;
}

export interface GameSettings {
  quality: QualityLevel;
  controlMode: ControlMode;
  steeringSensitivity: number;
  tiltSensitivity: number;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  showTouchControls: boolean;
  batterySaver: boolean;
}

export interface SaveData {
  version: number;
  unlockedStage: number; // 1..15
  completedJourney: boolean;
  unlockedNotes: number[];
  selectedColorId: string;
  selectedUnderglowId: string;
  totalDistanceKm: number;
  settings: GameSettings;
}

export interface InputState {
  throttle: number;
  brake: number;
  steer: number; // -1 left, +1 right
  nos: boolean;
}

export interface VehicleTelemetry {
  speedKmh: number;
  rpmNormalized: number;
  gear: number;
  nosCharge: number;
  nosActive: boolean;
  drifting: boolean;
  distanceToCoast: number;
  distanceMeters: number;
  stageLengthMeters: number;
}
