import type { ControlMode, InputState } from '../types/game';

export class InputManager {
  private keys = new Set<string>();
  private touchState = {
    left: false,
    right: false,
    throttle: false,
    brake: false,
    nos: false,
  };

  private tiltEnabled = false;
  private tiltAvailable = false;
  private tiltRawBeta = 0;
  private tiltRawGamma = 0;
  private tiltNeutral = 0;
  private tiltSteer = 0;
  private tiltListenerAttached = false;

  private steeringSensitivity = 1.0;
  private tiltSensitivity = 1.1;
  private controlMode: ControlMode = 'auto';

  private currentSteer = 0;
  private currentThrottle = 0;
  private currentBrake = 0;

  public onCameraToggle?: () => void;
  public onPauseToggle?: () => void;
  public onResetCar?: () => void;

  constructor() {
    this.tiltAvailable = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
    this.bindKeyboard();
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        // Avoid scrolling on desktop
        if (document.activeElement?.tagName !== 'INPUT') {
          e.preventDefault();
        }
      }
      if (!e.repeat) {
        if (e.code === 'KeyC') this.onCameraToggle?.();
        if (e.code === 'Escape' || e.code === 'KeyP') this.onPauseToggle?.();
        if (e.code === 'KeyR') this.onResetCar?.();
      }
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.clearTouch();
    });
  }

  public clearTouch(): void {
    this.touchState.left = false;
    this.touchState.right = false;
    this.touchState.throttle = false;
    this.touchState.brake = false;
    this.touchState.nos = false;
  }

  public setTouchControl(control: keyof typeof this.touchState, pressed: boolean): void {
    this.touchState[control] = pressed;
  }

  public setConfig(mode: ControlMode, steeringSensitivity: number, tiltSensitivity: number): void {
    this.controlMode = mode;
    this.steeringSensitivity = steeringSensitivity;
    this.tiltSensitivity = tiltSensitivity;
    if (mode === 'tilt' && !this.tiltListenerAttached) {
      void this.enableTilt();
    } else if (mode === 'touch') {
      this.tiltEnabled = false;
    }
  }

  public isTiltSupported(): boolean {
    return this.tiltAvailable;
  }

  public isTiltActive(): boolean {
    return this.tiltEnabled && this.controlMode === 'tilt';
  }

  public async enableTilt(): Promise<{ ok: boolean; reason?: string }> {
    if (!this.tiltAvailable) {
      return { ok: false, reason: 'Gyroscope sensor not supported on this device/browser.' };
    }

    try {
      const DevOrient = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof DevOrient?.requestPermission === 'function') {
        const result = await DevOrient.requestPermission();
        if (result !== 'granted') {
          return { ok: false, reason: 'Motion sensor permission was denied.' };
        }
      }

      if (!this.tiltListenerAttached) {
        window.addEventListener('deviceorientation', this.handleOrientation, true);
        this.tiltListenerAttached = true;
      }
      this.tiltEnabled = true;
      this.calibrateTilt();
      return { ok: true };
    } catch {
      return { ok: false, reason: 'Could not activate device motion sensors.' };
    }
  }

  public calibrateTilt(): void {
    this.tiltNeutral = this.getOrientedTiltAngle();
  }

  private getOrientedTiltAngle(): number {
    const angle =
      (window.screen?.orientation?.angle ??
        (window as unknown as { orientation?: number }).orientation ??
        0) || 0;

    // Landscape vs Portrait handling
    if (angle === 90) {
      return this.tiltRawBeta;
    }
    if (angle === -90 || angle === 270) {
      return -this.tiltRawBeta;
    }
    return this.tiltRawGamma;
  }

  private handleOrientation = (e: DeviceOrientationEvent): void => {
    if (e.beta == null || e.gamma == null) return;
    this.tiltRawBeta = e.beta;
    this.tiltRawGamma = e.gamma;

    const raw = this.getOrientedTiltAngle() - this.tiltNeutral;
    const deadzone = 3.5;
    if (Math.abs(raw) < deadzone) {
      this.tiltSteer = 0;
      return;
    }
    const adjusted = raw > 0 ? raw - deadzone : raw + deadzone;
    const maxAngle = 28 / Math.max(0.5, this.tiltSensitivity);
    this.tiltSteer = Math.max(-1, Math.min(1, adjusted / maxAngle));
  };

  public update(dt: number): InputState {
    // Digital steering: -1 = Left, +1 = Right
    let rawSteer = 0;
    const keyLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const keyRight = this.keys.has('KeyD') || this.keys.has('ArrowRight');

    if (keyLeft || this.touchState.left) rawSteer -= 1;
    if (keyRight || this.touchState.right) rawSteer += 1;

    if (this.controlMode === 'tilt' && this.tiltEnabled && rawSteer === 0) {
      rawSteer = this.tiltSteer;
    }

    const targetSteer = Math.max(-1, Math.min(1, rawSteer * this.steeringSensitivity));
    const steerRate = rawSteer !== 0 ? 7.5 : 10.0;
    this.currentSteer += (targetSteer - this.currentSteer) * Math.min(1, dt * steerRate);
    if (Math.abs(this.currentSteer) < 0.005 && rawSteer === 0) {
      this.currentSteer = 0;
    }

    const wantThrottle =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchState.throttle ? 1 : 0;
    const wantBrake =
      this.keys.has('KeyS') ||
      this.keys.has('ArrowDown') ||
      this.keys.has('Space') ||
      this.touchState.brake
        ? 1
        : 0;

    this.currentThrottle += (wantThrottle - this.currentThrottle) * Math.min(1, dt * 10);
    this.currentBrake += (wantBrake - this.currentBrake) * Math.min(1, dt * 14);

    const nos =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchState.nos;

    return {
      throttle: this.currentThrottle,
      brake: this.currentBrake,
      steer: this.currentSteer,
      nos,
    };
  }
}
