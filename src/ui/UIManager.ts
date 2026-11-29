import {
  CAR_COLORS,
  DEDICATION,
  LOVE_NOTES,
  STAGES,
  UNDERGLOW_PRESETS,
} from '../data/gameData';
import type { Stage2DHUDState } from '../engine2d/Road2DEngine';
import type {
  CameraMode,
  ControlMode,
  GameScreen,
  QualityLevel,
  SaveData,
  VehicleTelemetry,
} from '../types/game';

export interface UIActions {
  onStartJourney: (stageId?: number, freeRoam?: boolean) => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
  onOpenStages: () => void;
  onBackToTitle: () => void;
  onSelectColor: (colorId: string) => void;
  onSelectUnderglow: (ugId: string) => void;
  onGarageDrag: (dx: number) => void;
  onUpdateSettings: (patch: Partial<SaveData['settings']>) => void;
  onRequestTiltPermission: () => Promise<{ ok: boolean; reason?: string }>;
  onCalibrateTilt: () => void;
  onResetProgress: () => void;
  onTouchControl: (control: 'left' | 'right' | 'throttle' | 'brake' | 'nos', pressed: boolean) => void;
  onCycleCamera: () => CameraMode;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onResumeGame: () => void;
  onReplayFinale: () => void;
  onEnterFreeRoamAfterFinale: () => void;
  onUnlockAudio: () => void;
}

export class UIManager {
  private root: HTMLElement;
  private actions: UIActions;
  private currentScreen: GameScreen = 'loading';

  private speedEl: HTMLElement | null = null;
  private gearEl: HTMLElement | null = null;
  private rpmBarEl: HTMLElement | null = null;
  private nosBarEl: HTMLElement | null = null;
  private stageLabelEl: HTMLElement | null = null;
  private objTextEl: HTMLElement | null = null;
  private metaTextEl: HTMLElement | null = null;
  private routeBarEl: HTMLElement | null = null;
  private camBtnEl: HTMLElement | null = null;
  private muteBtnEl: HTMLElement | null = null;

  private bannerTimer: number | null = null;
  private ghazalTimer: number | null = null;
  private tiltStatusEl: HTMLElement | null = null;
  private previewAllStages = false;

  constructor(root: HTMLElement, actions: UIActions) {
    this.root = root;
    this.actions = actions;
    this.renderLoading(0, 'جاري تحضير الطريق الرومانسي...');
  }

  private cameraLabelAr(mode: CameraMode): string {
    return mode === 'cockpit' ? 'من الداخل' : 'خلف السيارة';
  }

  public renderLoading(percent: number, statusText: string): void {
    this.currentScreen = 'loading';
    if (!this.root.querySelector('.loading-screen')) {
      this.root.innerHTML = `
        <div class="loading-screen interactive">
          <div class="loading-heart">❤️</div>
          <h1 class="loading-title">${DEDICATION.gameTitle}</h1>
          <div style="font-size:1.05rem;color:#ffb3d1;font-weight:700;margin-bottom:10px;">${DEDICATION.gameSubtitleAr}</div>
          <div class="dedication-pill">${DEDICATION.fromTo} • ${DEDICATION.dateText}</div>
          <div class="loading-bar-wrap"><div class="loading-bar-fill" id="load-fill"></div></div>
          <div id="load-status" style="color:#d5bdd1;font-size:0.9rem;">${statusText}</div>
          <div style="margin-top:20px;font-size:0.82rem;color:rgba(255,214,232,0.75);">${DEDICATION.madeWithLove}</div>
        </div>
      `;
    }
    const fill = document.getElementById('load-fill');
    const st = document.getElementById('load-status');
    if (fill) fill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
    if (st) st.textContent = statusText;
  }

  private createFloatingHeartsHTML(count = 10): string {
    let html = '<div class="hearts-backdrop">';
    for (let i = 0; i < count; i++) {
      const left = ((i * 9.3 + 4) % 94).toFixed(1);
      const dur = (7 + (i % 4) * 2.0).toFixed(1);
      const delay = ((i * 0.85) % 6).toFixed(1);
      const size = 12 + (i % 4) * 5;
      html += `<span class="floating-heart" style="left:${left}%;font-size:${size}px;animation-duration:${dur}s;animation-delay:-${delay}s;">♥</span>`;
    }
    html += '</div>';
    return html;
  }

  public showTitle(save: SaveData): void {
    this.currentScreen = 'title';
    const hasProgress = save.unlockedStage > 1 || save.completedJourney;
    this.root.innerHTML = `
      ${this.createFloatingHeartsHTML(10)}
      <div class="title-overlay interactive">
        <div class="title-header">
          <div class="brand-hero">
            <div class="brand-eyebrow">لعبة قيادة 2D رومانسية مخصصة للموبايل</div>
            <h1 class="brand-title">${DEDICATION.gameTitle} ❤️</h1>
            <p class="brand-sub">${DEDICATION.stage1Quote}</p>
          </div>
          <div class="dedication-pill">${DEDICATION.fromTo} • ${DEDICATION.dateText}</div>
        </div>

        <div class="title-menu-stack">
          <button class="btn-primary" id="btn-start">
            <span>🚗</span>
            <span>${hasProgress ? `متابعة الرحلة (المرحلة ${save.unlockedStage} / 15)` : 'ابدأ الرحلة ❤️'}</span>
          </button>
          <div class="title-row-mini">
            <button class="btn-glass" id="btn-garage">🎨 الكراج</button>
            <button class="btn-glass" id="btn-settings">⚙️ الإعدادات</button>
          </div>
          <button class="btn-glass" id="btn-stages">
            🛣️ المراحل الـ 15 والقيادة الحرة • 💌 (${save.unlockedNotes.length}/${LOVE_NOTES.length})
          </button>
        </div>

        <div class="title-footer">
          <span>${DEDICATION.madeWithLove}</span>
          <span>طريق واحد سلس • 15 مرحلة • خفيف وسريع على الهاتف ⚡</span>
        </div>
      </div>
    `;

    const bindUnlock = (el: HTMLElement | null, cb: () => void): void => {
      el?.addEventListener('click', () => {
        this.actions.onUnlockAudio();
        cb();
      });
    };

    bindUnlock(document.getElementById('btn-start'), () =>
      this.actions.onStartJourney(save.unlockedStage, false)
    );
    bindUnlock(document.getElementById('btn-garage'), () => this.actions.onOpenGarage());
    bindUnlock(document.getElementById('btn-settings'), () => this.actions.onOpenSettings());
    bindUnlock(document.getElementById('btn-stages'), () => this.actions.onOpenStages());
  }

  public showGarage(save: SaveData): void {
    this.currentScreen = 'garage';
    this.root.innerHTML = `
      <div class="panel-screen garage-overlay">
        <div class="panel-topbar interactive">
          <div>
            <h2 class="panel-title">🎨 كراج السيارة الفاخرة</h2>
            <div style="font-size:0.8rem;color:#ffd6e8;">اختاري لون السيارة والإضاءة التحتية • SHADIA ❤️</div>
          </div>
          <button class="btn-glass" id="btn-garage-back">← القائمة</button>
        </div>

        <div id="garage-drag-zone" class="interactive" style="flex:1;cursor:grab;"></div>

        <div class="garage-controls-dock interactive">
          <div>
            <div style="font-size:0.78rem;color:#ff85b3;font-weight:700;margin-bottom:6px;">لون طلاء السيارة</div>
            <div class="swatch-row">
              ${CAR_COLORS.map(
                (c) => `
                <button class="swatch-btn ${c.id === save.selectedColorId ? 'active' : ''}" data-color="${c.id}">
                  <span class="swatch-dot" style="background:${c.hex};"></span>
                  <span>${c.arabicName}</span>
                </button>`
              ).join('')}
            </div>
          </div>

          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
            <div>
              <div style="font-size:0.78rem;color:#ff85b3;font-weight:700;margin-bottom:6px;">الإضاءة التحتية (نيون)</div>
              <div class="swatch-row">
                ${UNDERGLOW_PRESETS.map(
                  (u) => `
                  <button class="swatch-btn ${u.id === save.selectedUnderglowId ? 'active' : ''}" data-ug="${u.id}">
                    <span class="swatch-dot" style="background:${u.id === 'off' ? '#222' : u.hex};"></span>
                    <span>${u.arabicName}</span>
                  </button>`
                ).join('')}
              </div>
            </div>
            <button class="btn-primary" id="btn-garage-drive">انطلق الآن ❤️</button>
          </div>
        </div>
      </div>
    `;

    const dragZone = document.getElementById('garage-drag-zone');
    let dragging = false;
    let lx = 0;
    dragZone?.addEventListener('pointerdown', (e) => {
      dragging = true;
      lx = e.clientX;
    });
    window.addEventListener(
      'pointermove',
      (e) => {
        if (!dragging || this.currentScreen !== 'garage') return;
        this.actions.onGarageDrag(e.clientX - lx);
        lx = e.clientX;
      },
      { passive: true }
    );
    window.addEventListener('pointerup', () => {
      dragging = false;
    });

    document.getElementById('btn-garage-back')?.addEventListener('click', () => this.actions.onBackToTitle());
    document.getElementById('btn-garage-drive')?.addEventListener('click', () => {
      this.actions.onUnlockAudio();
      this.actions.onStartJourney(save.unlockedStage, false);
    });

    this.root.querySelectorAll('[data-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.color!;
        this.actions.onSelectColor(id);
        this.root.querySelectorAll('[data-color]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    this.root.querySelectorAll('[data-ug]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.ug!;
        this.actions.onSelectUnderglow(id);
        this.root.querySelectorAll('[data-ug]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });
  }

  public showSettings(save: SaveData, fromPause = false): void {
    this.currentScreen = 'settings';
    const s = save.settings;
    const qualityLabels: Record<QualityLevel, string> = {
      low: 'خفيف جداً',
      medium: 'متوازن',
      high: 'فائق',
    };
    const modeLabels: Record<ControlMode, string> = {
      auto: 'تلقائي',
      touch: 'أزرار لمس',
      tilt: 'إمالة الهاتف',
    };

    this.root.innerHTML = `
      <div class="panel-screen modal-panel interactive">
        <div class="panel-topbar">
          <h2 class="panel-title">⚙️ الإعدادات وأداء الهاتف</h2>
          <button class="btn-glass" id="btn-settings-back">${fromPause ? '← رجوع' : '← القائمة'}</button>
        </div>

        <div class="settings-grid">
          <div class="card-glass">
            <h3>الرسومات والبطارية</h3>
            <div class="setting-row">
              <span>جودة العرض</span>
              <div class="pill-group">
                ${(['low', 'medium', 'high'] as QualityLevel[])
                  .map(
                    (q) =>
                      `<button class="pill-choice ${s.quality === q ? 'active' : ''}" data-quality="${q}">${qualityLabels[q]}</button>`
                  )
                  .join('')}
              </div>
            </div>
            <div class="setting-row">
              <span>وضع توفير البطارية (30 FPS)</span>
              <button class="pill-choice ${s.batterySaver ? 'active' : ''}" id="btn-battery">${s.batterySaver ? 'مفعّل' : 'متوقف'}</button>
            </div>
          </div>

          <div class="card-glass">
            <h3>التحكم بالموبايل</h3>
            <div class="setting-row">
              <span>طريقة التوجيه</span>
              <div class="pill-group">
                ${(['auto', 'touch', 'tilt'] as ControlMode[])
                  .map(
                    (m) =>
                      `<button class="pill-choice ${s.controlMode === m ? 'active' : ''}" data-mode="${m}">${modeLabels[m]}</button>`
                  )
                  .join('')}
              </div>
            </div>
            <div class="setting-row">
              <span>حساس إمالة الهاتف</span>
              <div class="pill-group">
                <button class="pill-choice" id="btn-enable-tilt">تفعيل الإمالة</button>
                <button class="pill-choice" id="btn-cal-tilt">معايرة</button>
              </div>
            </div>
            <div id="tilt-status" style="font-size:0.78rem;color:#ffd6e8;"></div>
            <div class="setting-row">
              <span>حساسية الانعطاف (${s.steeringSensitivity.toFixed(1)})</span>
              <input type="range" id="rng-steer" min="0.5" max="1.8" step="0.1" value="${s.steeringSensitivity}" />
            </div>
            <div class="setting-row">
              <span>إظهار أزرار اللمس</span>
              <button class="pill-choice ${s.showTouchControls ? 'active' : ''}" id="btn-show-touch">${s.showTouchControls ? 'ظاهرة' : 'مخفية'}</button>
            </div>
          </div>

          <div class="card-glass">
            <h3>الموسيقى والأصوات</h3>
            <div class="setting-row">
              <span>كتم الصوت</span>
              <button class="pill-choice ${s.muted ? 'active' : ''}" id="btn-mute-set">${s.muted ? 'مكتوم 🔇' : 'يعمل 🔊'}</button>
            </div>
            <div class="setting-row">
              <span>الصوت العام</span>
              <input type="range" id="rng-master" min="0" max="1" step="0.05" value="${s.masterVolume}" />
            </div>
            <div class="setting-row">
              <span>الموسيقى الرومانسية</span>
              <input type="range" id="rng-music" min="0" max="1" step="0.05" value="${s.musicVolume}" />
            </div>
            <div class="setting-row">
              <span>المحرك والمؤثرات</span>
              <input type="range" id="rng-sfx" min="0" max="1" step="0.05" value="${s.sfxVolume}" />
            </div>
          </div>

          <div class="card-glass">
            <h3>تقدم الرحلة</h3>
            <div class="setting-row">
              <span>المسافة المقطوعة</span>
              <strong>${save.totalDistanceKm.toFixed(2)} كم</strong>
            </div>
            <div class="setting-row">
              <span>المرحلة المفتوحة</span>
              <strong>المرحلة ${save.unlockedStage} / 15</strong>
            </div>
            <button class="btn-glass" id="btn-reset-save" style="border-color:rgba(255,30,66,0.5);">🗑️ إعادة ضبط التقدم</button>
          </div>
        </div>
      </div>
    `;

    this.tiltStatusEl = document.getElementById('tilt-status');

    document.getElementById('btn-settings-back')?.addEventListener('click', () => {
      if (fromPause) this.actions.onTogglePause();
      else this.actions.onBackToTitle();
    });

    this.root.querySelectorAll('[data-quality]').forEach((b) => {
      b.addEventListener('click', () => {
        const q = (b as HTMLElement).dataset.quality as QualityLevel;
        this.actions.onUpdateSettings({ quality: q });
        this.showSettings(save, fromPause);
      });
    });

    this.root.querySelectorAll('[data-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        const m = (b as HTMLElement).dataset.mode as ControlMode;
        this.actions.onUpdateSettings({ controlMode: m });
        this.showSettings(save, fromPause);
      });
    });

    document.getElementById('btn-battery')?.addEventListener('click', () => {
      this.actions.onUpdateSettings({ batterySaver: !save.settings.batterySaver });
      this.showSettings(save, fromPause);
    });
    document.getElementById('btn-show-touch')?.addEventListener('click', () => {
      this.actions.onUpdateSettings({ showTouchControls: !save.settings.showTouchControls });
      this.showSettings(save, fromPause);
    });
    document.getElementById('btn-mute-set')?.addEventListener('click', () => {
      this.actions.onUpdateSettings({ muted: !save.settings.muted });
      this.showSettings(save, fromPause);
    });

    document.getElementById('btn-enable-tilt')?.addEventListener('click', async () => {
      const res = await this.actions.onRequestTiltPermission();
      if (this.tiltStatusEl) {
        this.tiltStatusEl.textContent = res.ok
          ? '✅ تم تفعيل الإمالة ومعايرتها بنجاح!'
          : `ℹ️ ${res.reason || 'الحساس غير مدعوم'}`;
      }
      if (res.ok) this.actions.onUpdateSettings({ controlMode: 'tilt' });
    });

    document.getElementById('btn-cal-tilt')?.addEventListener('click', () => {
      this.actions.onCalibrateTilt();
      if (this.tiltStatusEl) this.tiltStatusEl.textContent = '✅ تمت معايرة زاوية الهاتف!';
    });

    (document.getElementById('rng-steer') as HTMLInputElement)?.addEventListener('input', (e) => {
      this.actions.onUpdateSettings({ steeringSensitivity: parseFloat((e.target as HTMLInputElement).value) });
    });
    (document.getElementById('rng-master') as HTMLInputElement)?.addEventListener('input', (e) => {
      this.actions.onUpdateSettings({ masterVolume: parseFloat((e.target as HTMLInputElement).value) });
    });
    (document.getElementById('rng-music') as HTMLInputElement)?.addEventListener('input', (e) => {
      this.actions.onUpdateSettings({ musicVolume: parseFloat((e.target as HTMLInputElement).value) });
    });
    (document.getElementById('rng-sfx') as HTMLInputElement)?.addEventListener('input', (e) => {
      this.actions.onUpdateSettings({ sfxVolume: parseFloat((e.target as HTMLInputElement).value) });
    });

    document.getElementById('btn-reset-save')?.addEventListener('click', () => {
      this.actions.onResetProgress();
      this.showSettings(save, fromPause);
    });
  }

  public showStagesAndNotes(save: SaveData): void {
    this.currentScreen = 'stages';
    this.root.innerHTML = `
      <div class="panel-screen modal-panel interactive">
        <div class="panel-topbar">
          <h2 class="panel-title">🛣️ الـ 15 مرحلة على الطريق الرومانسي</h2>
          <button class="btn-glass" id="btn-stages-back">← القائمة</button>
        </div>

        <div style="max-width:1020px;width:100%;margin:10px auto;">
          <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
            <button class="btn-primary" id="btn-free-roam" style="flex:1;min-width:240px;">
              ✨ القيادة الحرة (استمتعي بالطريق عبر جميع المناطق والناس واللوحات)
            </button>
            <button class="btn-glass" id="btn-toggle-preview" style="border-color:rgba(255,209,102,0.5);">
              ${this.previewAllStages ? '🔒 العودة للقفل الطبيعي' : '🔓 فتح جميع المراحل للتجربة الفورية'}
            </button>
          </div>

          <div class="stage-list">
            ${STAGES.map((st) => {
              const unlocked = this.previewAllStages || st.id <= save.unlockedStage;
              return `
                <div class="stage-card ${unlocked ? 'unlocked' : 'locked'}" style="border-color:${unlocked ? st.accentColor : 'rgba(255,255,255,0.14)'};">
                  <div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                      <span style="font-size:0.75rem;color:${st.accentColor};font-weight:800;">📍 ${st.zoneName}</span>
                      <span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:linear-gradient(180deg,${st.skyBottom},${st.accentColor});"></span>
                    </div>
                    <h3 style="margin:3px 0 6px;font-size:1rem;">${st.title}</h3>
                    <p style="margin:0;font-size:0.84rem;color:#d5bdd1;">${st.objectiveText}</p>
                  </div>
                  <button class="btn-glass play-stage-btn" data-stage="${st.id}" ${unlocked ? '' : 'disabled'}>
                    ${unlocked ? '▶ ابدأ المرحلة' : '🔒 مقفلة'}
                  </button>
                </div>
              `;
            }).join('')}
          </div>

          <h3 style="margin:20px 0 10px;color:#ff85b3;">💌 رسائل الحب المجموعة (${save.unlockedNotes.length} / ${LOVE_NOTES.length})</h3>
          <div class="stage-list">
            ${LOVE_NOTES.map((n) => {
              const has = save.unlockedNotes.includes(n.id);
              return `
                <div class="card-glass" style="opacity:${has ? 1 : 0.45};">
                  <div style="font-size:0.76rem;color:#ff85b3;font-weight:700;">#${n.id} • ${n.zoneName}</div>
                  <div style="font-weight:700;">${has ? n.title : 'رسالة حب مقفلة ❤️'}</div>
                  <div style="font-size:0.86rem;color:#ffd6e8;">${has ? n.messageAr : 'اجمعي القلوب المضيئة في المراحل لفتحها.'}</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-stages-back')?.addEventListener('click', () => this.actions.onBackToTitle());
    document.getElementById('btn-toggle-preview')?.addEventListener('click', () => {
      this.previewAllStages = !this.previewAllStages;
      this.showStagesAndNotes(save);
    });
    document.getElementById('btn-free-roam')?.addEventListener('click', () => {
      this.actions.onUnlockAudio();
      this.actions.onStartJourney(1, true);
    });
    this.root.querySelectorAll('.play-stage-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number((btn as HTMLElement).dataset.stage);
        this.actions.onUnlockAudio();
        this.actions.onStartJourney(id, false);
      });
    });
  }

  public showHUD(save: SaveData, cameraMode: CameraMode): void {
    this.currentScreen = 'playing';
    const showButtons = save.settings.showTouchControls;
    const hideSteer = save.settings.controlMode === 'tilt';

    this.root.innerHTML = `
      <div class="hud-layer">
        <div class="hud-top">
          <div class="hud-mission" style="max-width:480px;">
            <div class="hud-mission-stage" id="hud-stage">المرحلة 1 / 15</div>
            <div class="hud-mission-obj" id="hud-obj">جاري القيادة...</div>
            <div style="width:100%;height:6px;background:rgba(255,255,255,0.12);border-radius:999px;margin:5px 0;overflow:hidden;direction:ltr;">
              <div id="hud-route-bar" style="width:0%;height:100%;background:linear-gradient(90deg,#9d4edd,#ff2e88,#ffd166);transition:width 0.15s linear;"></div>
            </div>
            <div class="hud-mission-meta">
              <span id="hud-meta">0 م</span>
            </div>
          </div>

          <div class="hud-actions">
            <button class="hud-icon-btn" id="btn-cam">🎥 ${this.cameraLabelAr(cameraMode)}</button>
            <button class="hud-icon-btn" id="btn-mute">${save.settings.muted ? '🔇' : '🔊'}</button>
            <button class="hud-icon-btn" id="btn-full">⛶</button>
            <button class="hud-icon-btn" id="btn-pause">⏸</button>
          </div>
        </div>

        <div id="hud-ghazal-slot"></div>
        <div id="hud-banner-slot"></div>

        <div class="hud-bottom">
          <div class="touch-steer-pad" style="${showButtons && !hideSteer ? '' : 'display:none;'}">
            <button class="steer-btn" id="pad-left" aria-label="يسار">◀</button>
            <button class="steer-btn" id="pad-right" aria-label="يمين">▶</button>
          </div>
          ${
            hideSteer
              ? `<button class="hud-icon-btn interactive" id="btn-hud-cal">📱 الإمالة مفعّلة (معايرة)</button>`
              : '<div></div>'
          }

          <div class="hud-right-cluster">
            <div class="speedo-card">
              <div class="speedo-main">
                <span class="speedo-gear" id="hud-gear">D1</span>
                <span class="speedo-val" id="hud-speed">0</span>
                <span class="speedo-unit">كم/س</span>
              </div>
              <div class="bars-wrap">
                <div class="bar-track"><div class="bar-rpm" id="hud-rpm"></div></div>
                <div class="bar-track"><div class="bar-nos" id="hud-nos"></div></div>
              </div>
            </div>

            <div class="touch-pedals" style="${showButtons ? '' : 'display:none;'}">
              <button class="pedal-btn pedal-nos" id="pad-nos">⚡<br/>نيترو</button>
              <button class="pedal-btn pedal-brake" id="pad-brake">فرامل</button>
              <button class="pedal-btn pedal-gas" id="pad-gas">انطلاق</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.speedEl = document.getElementById('hud-speed');
    this.gearEl = document.getElementById('hud-gear');
    this.rpmBarEl = document.getElementById('hud-rpm');
    this.nosBarEl = document.getElementById('hud-nos');
    this.stageLabelEl = document.getElementById('hud-stage');
    this.objTextEl = document.getElementById('hud-obj');
    this.metaTextEl = document.getElementById('hud-meta');
    this.routeBarEl = document.getElementById('hud-route-bar');
    this.camBtnEl = document.getElementById('btn-cam');
    this.muteBtnEl = document.getElementById('btn-mute');

    this.bindTouchPad('pad-left', 'left');
    this.bindTouchPad('pad-right', 'right');
    this.bindTouchPad('pad-gas', 'throttle');
    this.bindTouchPad('pad-brake', 'brake');
    this.bindTouchPad('pad-nos', 'nos');

    document.getElementById('btn-cam')?.addEventListener('click', () => {
      const m = this.actions.onCycleCamera();
      if (this.camBtnEl) this.camBtnEl.textContent = `🎥 ${this.cameraLabelAr(m)}`;
    });
    document.getElementById('btn-mute')?.addEventListener('click', () => this.actions.onToggleMute());
    document.getElementById('btn-full')?.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        void document.exitFullscreen?.().catch(() => {});
      }
    });
    document.getElementById('btn-pause')?.addEventListener('click', () => this.actions.onTogglePause());
    document.getElementById('btn-hud-cal')?.addEventListener('click', () => this.actions.onCalibrateTilt());
  }

  private bindTouchPad(id: string, control: 'left' | 'right' | 'throttle' | 'brake' | 'nos'): void {
    const el = document.getElementById(id);
    if (!el) return;

    const press = (e: Event): void => {
      e.preventDefault();
      this.actions.onUnlockAudio();
      el.classList.add('pressed');
      this.actions.onTouchControl(control, true);
    };
    const release = (e: Event): void => {
      e.preventDefault();
      el.classList.remove('pressed');
      this.actions.onTouchControl(control, false);
    };

    el.addEventListener('pointerdown', press);
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('pointerleave', release);
  }

  public updateMuteIcon(muted: boolean): void {
    if (this.muteBtnEl) this.muteBtnEl.textContent = muted ? '🔇' : '🔊';
  }

  public updateCameraLabel(mode: CameraMode): void {
    if (this.camBtnEl) this.camBtnEl.textContent = `🎥 ${this.cameraLabelAr(mode)}`;
  }

  public showGhazalTicker(line: string): void {
    const slot = document.getElementById('hud-ghazal-slot');
    if (!slot) return;
    if (this.ghazalTimer !== null) {
      clearTimeout(this.ghazalTimer);
      this.ghazalTimer = null;
    }
    slot.innerHTML = `<div class="ghazal-ticker">💖 لوحة الطريق: ${line}</div>`;
    this.ghazalTimer = window.setTimeout(() => {
      if (slot) slot.innerHTML = '';
    }, 4500);
  }

  public showBanner(title: string, messageAr: string, messageSub?: string, durationMs = 6000): void {
    const slot = document.getElementById('hud-banner-slot');
    if (!slot) return;

    if (this.bannerTimer !== null) {
      clearTimeout(this.bannerTimer);
      this.bannerTimer = null;
    }

    slot.innerHTML = `
      <div class="love-banner" id="active-love-banner">
        <div class="love-banner-title">${title}</div>
        <div class="love-banner-ar">${messageAr}</div>
        ${messageSub ? `<div class="love-banner-en" style="margin-top:4px;font-size:0.84rem;">${messageSub}</div>` : ''}
      </div>
    `;
    document.getElementById('active-love-banner')?.addEventListener('click', () => {
      slot.innerHTML = '';
    });

    this.bannerTimer = window.setTimeout(() => {
      if (slot) slot.innerHTML = '';
    }, durationMs);
  }

  public updateHUD(telemetry: VehicleTelemetry, hud: Stage2DHUDState): void {
    if (this.currentScreen !== 'playing') return;

    if (this.speedEl) this.speedEl.textContent = `${Math.round(telemetry.speedKmh)}`;
    if (this.gearEl) this.gearEl.textContent = `D${telemetry.gear}`;
    if (this.rpmBarEl) this.rpmBarEl.style.width = `${Math.round(telemetry.rpmNormalized * 100)}%`;
    if (this.nosBarEl) this.nosBarEl.style.width = `${Math.round(telemetry.nosCharge)}%`;

    if (this.stageLabelEl) {
      this.stageLabelEl.textContent = `${hud.stage.title} (${hud.stage.id}/15)`;
    }
    if (this.objTextEl) this.objTextEl.textContent = hud.objectiveTitle;
    if (this.metaTextEl) this.metaTextEl.textContent = hud.progressText;
    if (this.routeBarEl) this.routeBarEl.style.width = `${Math.round(hud.progressRatio * 100)}%`;
  }

  public showPauseMenu(save: SaveData): void {
    this.currentScreen = 'paused';
    this.root.innerHTML = `
      <div class="panel-screen modal-panel interactive" style="justify-content:center;align-items:center;gap:14px;">
        <div class="card-glass" style="width:min(360px,90vw);text-align:center;padding:22px;">
          <div style="font-size:2rem;">❤️</div>
          <h2 style="margin:4px 0 12px;">إيقاف الرحلة مؤقتاً</h2>
          <button class="btn-primary" id="btn-pause-resume">▶ متابعة القيادة</button>
          <button class="btn-glass" id="btn-pause-settings">⚙️ الإعدادات</button>
          <button class="btn-glass" id="btn-pause-stages">🛣️ المراحل الـ 15 والقيادة الحرة</button>
          <button class="btn-glass" id="btn-pause-menu">🏠 القائمة الرئيسية</button>
          <div style="margin-top:8px;font-size:0.78rem;color:#ffd6e8;">${DEDICATION.fromTo} • ${DEDICATION.dateText}</div>
        </div>
      </div>
    `;

    document.getElementById('btn-pause-resume')?.addEventListener('click', () => this.actions.onResumeGame());
    document.getElementById('btn-pause-settings')?.addEventListener('click', () => this.showSettings(save, true));
    document.getElementById('btn-pause-stages')?.addEventListener('click', () => this.showStagesAndNotes(save));
    document.getElementById('btn-pause-menu')?.addEventListener('click', () => this.actions.onBackToTitle());
  }

  public showFinale(): void {
    this.currentScreen = 'finale';
    this.root.innerHTML = `
      ${this.createFloatingHeartsHTML(14)}
      <div class="finale-overlay interactive">
        <div class="finale-card">
          <div style="font-size:2.2rem;margin-bottom:8px;">💍❤️✨</div>
          <div class="finale-arabic rtl-arabic" id="finale-ar">${DEDICATION.finaleArabic}</div>
          <div class="finale-english" id="finale-en" style="opacity:0;transition:opacity 1.4s ease;">
            "${DEDICATION.finaleEnglish}"
          </div>
          <div class="dedication-pill" style="margin:6px auto 0;">
            ${DEDICATION.fromTo} • ${DEDICATION.dateText}
          </div>
          <div class="finale-actions">
            <button class="btn-primary" id="btn-finale-roam">🚗 القيادة الحرة على الطريق</button>
            <button class="btn-glass" id="btn-finale-replay">✨ إعادة المشهد الختامي</button>
            <button class="btn-glass" id="btn-finale-menu">🏠 القائمة الرئيسية</button>
          </div>
        </div>
      </div>
    `;

    setTimeout(() => {
      const en = document.getElementById('finale-en');
      if (en) en.style.opacity = '1';
    }, 1800);

    document.getElementById('btn-finale-roam')?.addEventListener('click', () =>
      this.actions.onEnterFreeRoamAfterFinale()
    );
    document.getElementById('btn-finale-replay')?.addEventListener('click', () =>
      this.actions.onReplayFinale()
    );
    document.getElementById('btn-finale-menu')?.addEventListener('click', () =>
      this.actions.onBackToTitle()
    );
  }
}
