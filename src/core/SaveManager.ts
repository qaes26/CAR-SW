import { DEFAULT_SAVE_DATA } from '../data/gameData';
import type { SaveData } from '../types/game';

const STORAGE_KEY = 'shadia_love_drive_2d_v1';

export class SaveManager {
  private data: SaveData;

  constructor() {
    this.data = this.load();
  }

  public load(): SaveData {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return structuredClone(DEFAULT_SAVE_DATA);
      }
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      return {
        ...structuredClone(DEFAULT_SAVE_DATA),
        ...parsed,
        settings: {
          ...DEFAULT_SAVE_DATA.settings,
          ...(parsed.settings || {}),
        },
      };
    } catch {
      return structuredClone(DEFAULT_SAVE_DATA);
    }
  }

  public save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota errors
    }
  }

  public getData(): SaveData {
    return this.data;
  }

  public unlockStage(stageId: number): void {
    if (stageId > this.data.unlockedStage) {
      this.data.unlockedStage = Math.min(15, stageId);
      this.save();
    }
  }

  public markCompletedJourney(): void {
    this.data.completedJourney = true;
    this.data.unlockedStage = 15;
    this.save();
  }

  public unlockNote(noteId: number): boolean {
    if (!this.data.unlockedNotes.includes(noteId)) {
      this.data.unlockedNotes.push(noteId);
      this.save();
      return true;
    }
    return false;
  }

  public setCarColor(colorId: string): void {
    this.data.selectedColorId = colorId;
    this.save();
  }

  public setUnderglow(underglowId: string): void {
    this.data.selectedUnderglowId = underglowId;
    this.save();
  }

  public addDistance(km: number): void {
    if (km > 0 && Number.isFinite(km)) {
      this.data.totalDistanceKm += km;
    }
  }

  public resetProgress(): void {
    const keepSettings = { ...this.data.settings };
    this.data = structuredClone(DEFAULT_SAVE_DATA);
    this.data.settings = keepSettings;
    this.save();
  }
}
