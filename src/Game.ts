import { AudioEngine } from './core/AudioEngine';
import { InputManager } from './core/InputManager';
import { SaveManager } from './core/SaveManager';
import { DEDICATION, STAGES } from './data/gameData';
import { Road2DEngine } from './engine2d/Road2DEngine';
import type { GameScreen, SaveData } from './types/game';
import { UIManager } from './ui/UIManager';

export class Game {
  private engine: Road2DEngine;
  private saveManager = new SaveManager();
  private input = new InputManager();
  private audio = new AudioEngine();
  private ui!: UIManager;

  private screen: GameScreen = 'loading';
  private paused = false;
  private lastTime = performance.now();
  private elapsed = 0;
  private accumulator = 0;
  private distanceSaveAcc = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.engine = new Road2DEngine(canvas);

    this.ui = new UIManager(uiRoot, {
      onStartJourney: (stageId, freeRoam) => this.startDrive(stageId, freeRoam),
      onOpenGarage: () => this.openGarage(),
      onOpenSettings: () => this.openSettings(),
      onOpenStages: () => this.openStages(),
      onBackToTitle: () => this.returnToTitle(),
      onSelectColor: (id) => {
        this.saveManager.setCarColor(id);
        this.engine.setCarStyle(id, this.saveManager.getData().selectedUnderglowId);
        this.audio.playUiClick();
      },
      onSelectUnderglow: (id) => {
        this.saveManager.setUnderglow(id);
        this.engine.setCarStyle(this.saveManager.getData().selectedColorId, id);
        this.audio.playUiClick();
      },
      onGarageDrag: (dx) => this.engine.addShowcaseDrag(dx),
      onUpdateSettings: (patch) => this.applySettingsPatch(patch),
      onRequestTiltPermission: () => this.input.enableTilt(),
      onCalibrateTilt: () => this.input.calibrateTilt(),
      onResetProgress: () => {
        this.saveManager.resetProgress();
        this.audio.playUiClick();
      },
      onTouchControl: (c, p) => this.input.setTouchControl(c, p),
      onCycleCamera: () => {
        const mode = this.engine.cycleCamera();
        this.audio.playUiClick();
        return mode;
      },
      onToggleMute: () => {
        const s = this.saveManager.getData().settings;
        this.applySettingsPatch({ muted: !s.muted });
        this.ui.updateMuteIcon(!s.muted);
      },
      onTogglePause: () => this.togglePause(),
      onResumeGame: () => this.resumeGame(),
      onReplayFinale: () => this.triggerFinale(),
      onEnterFreeRoamAfterFinale: () => this.startDrive(1, true),
      onUnlockAudio: () => this.audio.unlockAndStart(),
    });

    this.input.onCameraToggle = () => {
      if (this.screen === 'playing' && !this.paused) {
        this.ui.updateCameraLabel(this.engine.cycleCamera());
      }
    };
    this.input.onPauseToggle = () => {
      if (this.screen === 'playing' || this.screen === 'paused') {
        this.togglePause();
      }
    };
  }

  public async init(): Promise<void> {
    const save = this.saveManager.getData();

    this.ui.renderLoading(30, 'تجهيز محرك الـ 2D السريع للموبايل...');
    this.engine.setCarStyle(save.selectedColorId, save.selectedUnderglowId);
    this.engine.setQuality(save.settings.quality);
    this.engine.resize();
    this.bindEngineEvents();

    this.ui.renderLoading(75, 'تحميل الـ 15 مرحلة ولوحات الغزل...');
    this.audio.applySettings(save.settings);
    this.input.setConfig(
      save.settings.controlMode,
      save.settings.steeringSensitivity,
      save.settings.tiltSensitivity
    );

    window.addEventListener('resize', () => this.engine.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.input.clearTouch();
      } else {
        this.lastTime = performance.now();
      }
    });

    this.ui.renderLoading(100, 'جاهز — من قيس إلى شادية ❤️');
    await new Promise((r) => setTimeout(r, 220));

    this.returnToTitle();
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  private bindEngineEvents(): void {
    this.engine.onGhazalBillboard = (line) => {
      if (this.screen === 'playing' && !this.paused) {
        this.ui.showGhazalTicker(line);
      }
    };

    this.engine.onLoveNote = (note) => {
      this.saveManager.unlockNote(note.id);
      this.ui.showBanner(`💌 رسالة حب #${note.id} — ${note.title}`, note.messageAr, note.zoneName, 5500);
    };

    this.engine.onHeartCollectSound = (count) => {
      this.audio.playHeartCollect(count);
    };

    this.engine.onBumpSound = () => {
      this.audio.playCheckpoint();
    };

    this.engine.onTimerExpired = (title) => {
      this.ui.showBanner('⏱️ انتهى الوقت!', `أعيدي المحاولة في ${title} ❤️`, undefined, 3800);
    };

    this.engine.onStageComplete = (completedId, nextId) => {
      this.audio.playStageComplete();
      if (nextId) {
        this.saveManager.unlockStage(nextId);
        const nextSt = STAGES.find((s) => s.id === nextId);
        if (nextSt) {
          this.ui.showBanner(
            `✨ أحسنتِ! انتهت المرحلة ${completedId}`,
            `${nextSt.title} — ${nextSt.objectiveText}`,
            `📍 ${nextSt.zoneName}`,
            6000
          );
        }
      }
    };

    this.engine.onEnterFinale = () => {
      this.saveManager.markCompletedJourney();
      this.triggerFinale();
    };
  }

  private applySettingsPatch(patch: Partial<SaveData['settings']>): void {
    const data = this.saveManager.getData();
    Object.assign(data.settings, patch);
    this.saveManager.save();

    if (patch.quality) {
      this.engine.setQuality(patch.quality);
    }
    this.audio.applySettings(data.settings);
    this.input.setConfig(
      data.settings.controlMode,
      data.settings.steeringSensitivity,
      data.settings.tiltSensitivity
    );
  }

  private returnToTitle(): void {
    this.screen = 'title';
    this.paused = false;
    this.audio.setMusicMode('menu');
    this.audio.updateTelemetry(null, false);
    this.ui.showTitle(this.saveManager.getData());
  }

  private openGarage(): void {
    this.screen = 'garage';
    this.paused = false;
    this.audio.playUiClick();
    this.ui.showGarage(this.saveManager.getData());
  }

  private openSettings(): void {
    this.screen = 'settings';
    this.audio.playUiClick();
    this.ui.showSettings(this.saveManager.getData(), false);
  }

  private openStages(): void {
    this.screen = 'stages';
    this.audio.playUiClick();
    this.ui.showStagesAndNotes(this.saveManager.getData());
  }

  private startDrive(stageId = 1, freeRoam = false): void {
    const save = this.saveManager.getData();
    const st = this.engine.loadStage(stageId, freeRoam);
    this.engine.setCameraMode('chase');
    this.screen = 'playing';
    this.paused = false;
    this.audio.playUiClick();
    this.audio.setMusicMode(st.hasOceanRight || st.hasOceanBoth ? 'ocean' : 'drive');
    this.ui.showHUD(save, this.engine.getCameraMode());

    if (freeRoam) {
      this.ui.showBanner(
        '✨ القيادة الحرة',
        'استمتعي بالطريق عبر جميع المناطق والناس ولوحات الغزل بلا حدود ❤️',
        undefined,
        5500
      );
    } else if (st.openingQuote) {
      this.ui.showBanner(st.title, st.openingQuote, DEDICATION.stage1QuoteEn, 6500);
    } else {
      this.ui.showBanner(`${st.title} (${st.id}/15)`, st.objectiveText, `📍 ${st.zoneName}`, 5500);
    }
  }

  private togglePause(): void {
    if (this.screen === 'playing') {
      this.paused = true;
      this.screen = 'paused';
      this.input.clearTouch();
      this.audio.updateTelemetry(null, false);
      this.ui.showPauseMenu(this.saveManager.getData());
    } else if (this.screen === 'paused') {
      this.resumeGame();
    }
  }

  private resumeGame(): void {
    this.paused = false;
    this.screen = 'playing';
    this.ui.showHUD(this.saveManager.getData(), this.engine.getCameraMode());
  }

  private triggerFinale(): void {
    this.screen = 'finale';
    this.paused = false;
    this.input.clearTouch();
    this.audio.setMusicMode('finale');
    this.audio.playStageComplete();
    this.engine.loadStage(15, false);
    this.engine.startFinaleAutopilot();
    this.ui.showFinale();
  }

  private loop(now: number): void {
    requestAnimationFrame((t) => this.loop(t));
    if (document.hidden) return;

    const rawDt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;

    const save = this.saveManager.getData();
    if (save.settings.batterySaver) {
      this.accumulator += rawDt;
      if (this.accumulator < 1 / 31) return;
    }
    const dt = save.settings.batterySaver ? Math.min(0.05, this.accumulator) : rawDt;
    this.accumulator = 0;

    if (this.paused) return;
    this.elapsed += dt;

    if (this.screen === 'playing') {
      const inputState = this.input.update(dt);
      const { telemetry, hud, deltaKm } = this.engine.updateDriving(dt, this.elapsed, inputState);

      this.audio.setMusicMode(hud.stage.hasOceanRight || hud.stage.hasOceanBoth ? 'ocean' : 'drive');
      this.audio.updateTelemetry(telemetry, true);
      this.ui.updateHUD(telemetry, hud);

      this.distanceSaveAcc += deltaKm;
      if (this.distanceSaveAcc > 0.25) {
        this.saveManager.addDistance(this.distanceSaveAcc);
        this.saveManager.save();
        this.distanceSaveAcc = 0;
      }

      this.engine.renderDrive(this.elapsed);
    } else if (this.screen === 'finale') {
      this.engine.updateDriving(dt, this.elapsed, { throttle: 0, brake: 0, steer: 0, nos: false });
      this.audio.updateTelemetry(null, false);
      this.engine.renderDrive(this.elapsed);
    } else {
      this.audio.updateTelemetry(null, false);
      this.engine.renderShowcase(this.elapsed, this.screen === 'garage');
    }
  }
}
